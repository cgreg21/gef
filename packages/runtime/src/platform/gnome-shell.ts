import { ResourceScope } from '../resources/resource-scope.js';
import { effect } from '../reactivity/signal.js';

/*
 * GNOME Shell 51 integration helpers.
 *
 * Every helper receives the Shell modules it needs (`Main.layoutManager`, `PopupMenu`, `DND`, ...) from the
 * extension entry point, so the runtime never imports `resource:///org/gnome/shell/...` itself and stays testable
 * outside GNOME Shell. Each helper registers its cleanup in an optional `ResourceScope`.
 */

interface SignalSource {
  connect(signal: string, callback: (...args: unknown[]) => unknown): number;
  disconnect(handlerId: number): void;
}

// ---------------------------------------------------------------------------------------------------------------
// Popup menus
// ---------------------------------------------------------------------------------------------------------------

export interface ShellPopupMenuItem extends SignalSource {
  setSensitive?(sensitive: boolean): void;
  setOrnament?(ornament: unknown): void;
  add_style_class_name?(name: string): void;
  destroy?(): void;
}

export interface ShellPopupSwitchMenuItem extends ShellPopupMenuItem {
  setToggleState(state: boolean): void;
}

export interface ShellPopupMenuSection {
  addMenuItem(item: ShellPopupMenuItem | ShellPopupMenuSection): void;
  removeAll(): void;
}

export interface ShellPopupSubMenuMenuItem extends ShellPopupMenuItem {
  readonly menu: ShellPopupMenuSection;
  readonly icon?: { icon_name: string | null };
}

/** The `resource:///org/gnome/shell/ui/popupMenu.js` exports used by {@link bindShellMenu}. */
export interface ShellPopupMenuNamespace {
  readonly PopupMenuItem: new (text: string) => ShellPopupMenuItem;
  readonly PopupImageMenuItem: new (text: string, icon: string) => ShellPopupMenuItem;
  readonly PopupSwitchMenuItem: new (text: string, active: boolean) => ShellPopupSwitchMenuItem;
  readonly PopupSeparatorMenuItem: new (text?: string) => ShellPopupMenuItem;
  readonly PopupSubMenuMenuItem: new (text: string, wantIcon: boolean) => ShellPopupSubMenuMenuItem;
  readonly Ornament: { readonly NONE: unknown; readonly DOT: unknown; readonly CHECK: unknown };
}

interface ShellMenuEntryBase {
  readonly label: string;
  readonly sensitive?: boolean;
  /** Extra St style class for theming, applied to the native item actor. */
  readonly styleClass?: string;
}

export interface ShellMenuActionEntry extends ShellMenuEntryBase {
  readonly kind: 'item';
  /** Themed icon name; creates a `PopupImageMenuItem`. */
  readonly icon?: string;
  readonly ornament?: 'none' | 'dot' | 'check';
  readonly onActivate?: () => void;
}

export interface ShellMenuSwitchEntry extends ShellMenuEntryBase {
  readonly kind: 'switch';
  readonly active: boolean;
  readonly onToggle?: (active: boolean) => void;
}

export interface ShellMenuSeparatorEntry {
  readonly kind: 'separator';
  readonly label?: string;
}

export interface ShellMenuSubmenuEntry extends ShellMenuEntryBase {
  readonly kind: 'submenu';
  readonly icon?: string;
  readonly items: readonly ShellMenuEntry[];
}

export type ShellMenuEntry = ShellMenuActionEntry | ShellMenuSwitchEntry | ShellMenuSeparatorEntry | ShellMenuSubmenuEntry;

export interface ShellMenuBinding {
  /** Rebuilds the menu immediately, for entries that depend on non-reactive state. */
  refresh(): void;
  dispose(): void;
}

/**
 * Renders a declarative entry list into a GNOME Shell `PopupMenu`, `PopupMenuSection` or submenu.
 *
 * `entries` runs inside a reactive effect: when a signal it reads changes, the menu content is rebuilt with
 * `removeAll()`. Item callbacks run outside the effect. Disposing the binding disconnects every item signal and
 * empties the menu; the menu itself stays owned by its caller.
 */
export function bindShellMenu(
  menu: ShellPopupMenuSection,
  entries: () => readonly ShellMenuEntry[],
  PopupMenu: ShellPopupMenuNamespace,
  scope?: ResourceScope,
): ShellMenuBinding {
  let itemScope = new ResourceScope();
  let disposed = false;

  const ornaments: Record<'none' | 'dot' | 'check', unknown> = {
    none: PopupMenu.Ornament.NONE,
    dot: PopupMenu.Ornament.DOT,
    check: PopupMenu.Ornament.CHECK,
  };

  const listen = (item: ShellPopupMenuItem, signal: string, callback: (...args: unknown[]) => unknown, owner: ResourceScope) => {
    const handlerId = item.connect(signal, callback);
    owner.add(() => item.disconnect(handlerId));
  };

  const applyCommon = (item: ShellPopupMenuItem, entry: ShellMenuEntryBase) => {
    if (entry.sensitive === false) {
      if (!item.setSensitive) throw new Error('This GNOME Shell menu item cannot be made insensitive.');
      item.setSensitive(false);
    }
    if (entry.styleClass) item.add_style_class_name?.(entry.styleClass);
  };

  const build = (target: ShellPopupMenuSection, list: readonly ShellMenuEntry[], owner: ResourceScope, depth: number) => {
    for (const entry of list) {
      switch (entry.kind) {
        case 'item': {
          const item = entry.icon ? new PopupMenu.PopupImageMenuItem(entry.label, entry.icon) : new PopupMenu.PopupMenuItem(entry.label);
          applyCommon(item, entry);
          if (entry.ornament) {
            if (!item.setOrnament) throw new Error('This GNOME Shell menu item cannot show an ornament.');
            item.setOrnament(ornaments[entry.ornament]);
          }
          const onActivate = entry.onActivate;
          if (onActivate) listen(item, 'activate', () => { onActivate(); }, owner);
          target.addMenuItem(item);
          break;
        }
        case 'switch': {
          const item = new PopupMenu.PopupSwitchMenuItem(entry.label, entry.active);
          applyCommon(item, entry);
          const onToggle = entry.onToggle;
          if (onToggle) listen(item, 'toggled', (_item: unknown, state: unknown) => { onToggle(state === true); }, owner);
          target.addMenuItem(item);
          break;
        }
        case 'separator':
          target.addMenuItem(entry.label === undefined ? new PopupMenu.PopupSeparatorMenuItem() : new PopupMenu.PopupSeparatorMenuItem(entry.label));
          break;
        case 'submenu': {
          if (depth > 0) throw new Error('GNOME Shell does not support nested submenus.');
          const item = new PopupMenu.PopupSubMenuMenuItem(entry.label, entry.icon !== undefined);
          applyCommon(item, entry);
          if (entry.icon !== undefined) {
            if (!item.icon) throw new Error('This GNOME Shell submenu item has no icon actor.');
            item.icon.icon_name = entry.icon;
          }
          build(item.menu, entry.items, owner, depth + 1);
          target.addMenuItem(item);
          break;
        }
        default: {
          const unknownEntry: never = entry;
          throw new Error(`Unknown GNOME Shell menu entry kind "${(unknownEntry as { kind: string }).kind}".`);
        }
      }
    }
  };

  const render = (list: readonly ShellMenuEntry[]) => {
    itemScope.dispose();
    menu.removeAll();
    itemScope = new ResourceScope();
    try {
      build(menu, list, itemScope, 0);
    } catch (error) {
      itemScope.dispose();
      menu.removeAll();
      throw error;
    }
  };

  const stop = effect(() => {
    const list = entries();
    if (!disposed) render(list);
  });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stop();
    itemScope.dispose();
    menu.removeAll();
  };
  scope?.add(dispose);
  return {
    refresh: () => { if (!disposed) render(entries()); },
    dispose,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Layout chrome (panels, docks, struts)
// ---------------------------------------------------------------------------------------------------------------

export interface ShellChromeParams {
  /** Reserve screen space so maximised windows do not overlap the actor (a "strut"). */
  readonly affectsStruts?: boolean;
  /** Keep the actor in the input region; defaults to GNOME Shell's own default (true). */
  readonly affectsInputRegion?: boolean;
  /** Hide the actor while a window on its monitor is fullscreen. */
  readonly trackFullscreen?: boolean;
}

export interface ShellLayoutManager extends SignalSource {
  readonly monitors: readonly ShellMonitor[];
  readonly primaryIndex: number;
  addChrome(actor: unknown, params?: Readonly<Record<string, boolean>>): void;
  addTopChrome(actor: unknown, params?: Readonly<Record<string, boolean>>): void;
  removeChrome(actor: unknown): void;
}

export interface ShellMonitor {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ShellChromeOptions extends ShellChromeParams {
  /** `chrome` (default) is below modal dialogs; `top` is above them, like the top bar. */
  readonly layer?: 'chrome' | 'top';
}

/**
 * Adds an actor to the GNOME Shell layout chrome (`Main.layoutManager`) and removes it on dispose.
 * The actor itself stays owned by the caller, which destroys it after the chrome is removed.
 */
export function addShellChrome(
  layoutManager: ShellLayoutManager,
  actor: unknown,
  options: ShellChromeOptions = {},
  scope?: ResourceScope,
): () => void {
  const params: Record<string, boolean> = {};
  if (options.affectsStruts !== undefined) params.affectsStruts = options.affectsStruts;
  if (options.affectsInputRegion !== undefined) params.affectsInputRegion = options.affectsInputRegion;
  if (options.trackFullscreen !== undefined) params.trackFullscreen = options.trackFullscreen;
  if (options.layer === 'top') layoutManager.addTopChrome(actor, params);
  else layoutManager.addChrome(actor, params);
  let attached = true;
  const remove = () => {
    if (!attached) return;
    attached = false;
    layoutManager.removeChrome(actor);
  };
  scope?.add(remove);
  return remove;
}

/**
 * Runs `create` once per monitor with a scope that lives as long as the current monitor layout.
 * When monitors are added, removed or rearranged (`monitors-changed`), every per-monitor scope is disposed
 * and `create` runs again for the new layout, which is how per-screen panels and docks are rebuilt.
 */
export function forEachShellMonitor(
  layoutManager: ShellLayoutManager,
  create: (monitor: ShellMonitor, monitorScope: ResourceScope, isPrimary: boolean) => void,
  scope?: ResourceScope,
): () => void {
  let monitorScopes: ResourceScope[] = [];
  let active = true;
  const teardown = () => {
    const scopes = monitorScopes;
    monitorScopes = [];
    let firstError: unknown;
    for (const monitorScope of scopes.reverse()) {
      try { monitorScope.dispose(); } catch (error) { firstError ??= error; }
    }
    if (firstError !== undefined) throw firstError;
  };
  const build = () => {
    teardown();
    for (const monitor of layoutManager.monitors) {
      const monitorScope = new ResourceScope();
      monitorScopes.push(monitorScope);
      create(monitor, monitorScope, monitor.index === layoutManager.primaryIndex);
    }
  };
  build();
  const handlerId = layoutManager.connect('monitors-changed', () => { if (active) build(); });
  const stop = () => {
    if (!active) return;
    active = false;
    layoutManager.disconnect(handlerId);
    teardown();
  };
  scope?.add(stop);
  return stop;
}

// ---------------------------------------------------------------------------------------------------------------
// Drag and drop (resource:///org/gnome/shell/ui/dnd.js)
// ---------------------------------------------------------------------------------------------------------------

/** GNOME Shell reads drag sources and drop targets through the actor's `_delegate` object. */
export interface ShellDragActor {
  _delegate?: object;
}

export interface ShellDraggable extends SignalSource {
  /** Source actor the draggable is attached to. GNOME Shell 51 starts drags through its own gesture, so there is no public `startDrag`. */
  readonly actor?: unknown;
}

export interface ShellDragMonitor {
  dragMotion?(event: ShellDragMotionEvent): unknown;
  dragDrop?(event: ShellDragDropEvent): unknown;
}

export interface ShellDragMotionEvent {
  readonly x: number;
  readonly y: number;
  readonly dragActor: unknown;
  readonly source: unknown;
  readonly targetActor: unknown;
}

export interface ShellDragDropEvent {
  readonly dropActor: unknown;
  readonly targetActor: unknown;
  readonly clutterEvent: unknown;
}

/** The `dnd.js` exports used by the drag-and-drop helpers. */
export interface ShellDndNamespace {
  makeDraggable(actor: unknown, params?: Readonly<Record<string, unknown>>): ShellDraggable;
  addDragMonitor(monitor: ShellDragMonitor): void;
  removeDragMonitor(monitor: ShellDragMonitor): void;
  readonly DragMotionResult: {
    readonly NO_DROP: unknown;
    readonly COPY_DROP: unknown;
    readonly MOVE_DROP: unknown;
    readonly CONTINUE: unknown;
  };
  readonly DragDropResult?: {
    readonly FAILURE: unknown;
    readonly SUCCESS: unknown;
    readonly CONTINUE: unknown;
  };
}

/**
 * Merges methods into the actor's `_delegate` and restores the previous values on dispose. Several helpers
 * (a draggable icon that is also a drop target, for example) can share the same delegate this way.
 */
export function attachShellDelegate(actor: ShellDragActor, members: Readonly<Record<string, unknown>>, scope?: ResourceScope): () => void {
  const delegate = (actor._delegate ??= {}) as Record<string, unknown>;
  const previous = new Map<string, { readonly present: boolean; readonly value: unknown }>();
  for (const [name, value] of Object.entries(members)) {
    previous.set(name, { present: Object.hasOwn(delegate, name), value: delegate[name] });
    delegate[name] = value;
  }
  let attached = true;
  const detach = () => {
    if (!attached) return;
    attached = false;
    for (const [name, state] of previous) {
      if (delegate[name] !== members[name]) continue;
      if (state.present) delegate[name] = state.value;
      else delete delegate[name];
    }
  };
  scope?.add(detach);
  return detach;
}

export interface ShellDraggableOptions {
  /** Native `makeDraggable` parameters, e.g. `{ restoreOnSuccess: true, manualMode: false, dragActorOpacity: 128 }`. */
  readonly params?: Readonly<Record<string, unknown>>;
  /** Actor shown under the pointer; GNOME Shell clones the source when omitted. */
  readonly getDragActor?: () => unknown;
  /** Actor the drag actor animates back to on cancel. */
  readonly getDragActorSource?: () => unknown;
  readonly onBegin?: (time: number) => void;
  readonly onCancel?: (time: number) => void;
  readonly onEnd?: (time: number, snapback: boolean) => void;
}

/**
 * Makes an St actor draggable with GNOME Shell's native drag-and-drop and owns the signal connections.
 *
 * GNOME Shell keeps the native draggable alive until the actor is destroyed; disposing this helper disconnects
 * the callbacks and removes the delegate members, so destroy the actor (or create it in the same scope) to stop
 * dragging entirely.
 */
export function makeShellDraggable(
  DND: ShellDndNamespace,
  actor: ShellDragActor,
  options: ShellDraggableOptions = {},
  scope?: ResourceScope,
): { readonly draggable: ShellDraggable; dispose(): void } {
  const owner = new ResourceScope();
  const members: Record<string, unknown> = {};
  if (options.getDragActor) members.getDragActor = options.getDragActor;
  if (options.getDragActorSource) members.getDragActorSource = options.getDragActorSource;
  attachShellDelegate(actor, members, owner);
  const draggable = DND.makeDraggable(actor, options.params);
  const listen = (signal: string, callback: (...args: unknown[]) => unknown) => {
    const handlerId = draggable.connect(signal, callback);
    owner.add(() => draggable.disconnect(handlerId));
  };
  const { onBegin, onCancel, onEnd } = options;
  if (onBegin) listen('drag-begin', (_source: unknown, time: unknown) => { onBegin(Number(time)); });
  if (onCancel) listen('drag-cancelled', (_source: unknown, time: unknown) => { onCancel(Number(time)); });
  if (onEnd) listen('drag-end', (_source: unknown, time: unknown, snapback: unknown) => { onEnd(Number(time), snapback === true); });
  const dispose = () => owner.dispose();
  scope?.add(dispose);
  return { draggable, dispose };
}

export type ShellDropOperation = 'none' | 'copy' | 'move' | 'continue';

export interface ShellDropTargetOptions {
  /** Returns the drop operation shown while `source` hovers the target at (x, y) in actor coordinates. */
  readonly handleDragOver?: (source: unknown, dragActor: unknown, x: number, y: number, time: number) => ShellDropOperation;
  /** Returns `true` when the drop was handled. */
  readonly acceptDrop: (source: unknown, dragActor: unknown, x: number, y: number, time: number) => boolean;
}

/** Registers an actor as a GNOME Shell drop target through its `_delegate`. */
export function registerShellDropTarget(
  DND: Pick<ShellDndNamespace, 'DragMotionResult'>,
  actor: ShellDragActor,
  options: ShellDropTargetOptions,
  scope?: ResourceScope,
): () => void {
  const results: Record<ShellDropOperation, unknown> = {
    none: DND.DragMotionResult.NO_DROP,
    copy: DND.DragMotionResult.COPY_DROP,
    move: DND.DragMotionResult.MOVE_DROP,
    continue: DND.DragMotionResult.CONTINUE,
  };
  const { handleDragOver, acceptDrop } = options;
  return attachShellDelegate(actor, {
    handleDragOver: (source: unknown, dragActor: unknown, x: number, y: number, time: number) =>
      results[handleDragOver ? handleDragOver(source, dragActor, x, y, time) : 'move'],
    acceptDrop: (source: unknown, dragActor: unknown, x: number, y: number, time: number) => acceptDrop(source, dragActor, x, y, time),
  }, scope);
}

/** Adds a global drag monitor (used for auto-reveal or scrolling during a drag) and removes it on dispose. */
export function addShellDragMonitor(DND: ShellDndNamespace, monitor: ShellDragMonitor, scope?: ResourceScope): () => void {
  DND.addDragMonitor(monitor);
  let active = true;
  const remove = () => {
    if (!active) return;
    active = false;
    DND.removeDragMonitor(monitor);
  };
  scope?.add(remove);
  return remove;
}

// ---------------------------------------------------------------------------------------------------------------
// Animations
// ---------------------------------------------------------------------------------------------------------------

export interface ClutterEaseActor {
  ease(options: Readonly<Record<string, unknown>>): void;
  remove_transition(name: string): void;
}

export interface ClutterEaseOptions {
  /** Target values, e.g. `{ scale_x: 1.4, scale_y: 1.4, translation_y: -8 }`. */
  readonly properties: Readonly<Record<string, unknown>>;
  readonly duration: number;
  readonly delay?: number;
  /** A `Clutter.AnimationMode` value. */
  readonly mode?: unknown;
  /** Called once when the transition ends; `finished` is false when it was interrupted or cancelled. */
  readonly onStopped?: (finished: boolean) => void;
}

/** Clutter names implicit transitions after the GObject property, with dashes. */
export function clutterTransitionName(property: string): string {
  return property.replace(/_/g, '-');
}

/**
 * Animates several actor properties with GNOME Shell's `actor.ease()` and removes the transitions on cancel.
 * Use it for multi-property effects such as dock magnification; for a single property `animateClutterActor`
 * remains available.
 */
export function easeClutterActor(actor: ClutterEaseActor, options: ClutterEaseOptions, scope?: ResourceScope): () => void {
  const names = Object.keys(options.properties);
  if (names.length === 0) throw new TypeError('easeClutterActor needs at least one property.');
  let active = true;
  const onStopped = options.onStopped;
  actor.ease({
    ...options.properties,
    duration: Math.max(0, options.duration),
    ...(options.delay === undefined ? {} : { delay: Math.max(0, options.delay) }),
    ...(options.mode === undefined ? {} : { mode: options.mode }),
    onStopped: (finished: boolean) => {
      active = false;
      onStopped?.(finished);
    },
  });
  const cancel = () => {
    if (!active) return;
    active = false;
    for (const name of names) actor.remove_transition(clutterTransitionName(name));
  };
  scope?.add(cancel);
  return cancel;
}
