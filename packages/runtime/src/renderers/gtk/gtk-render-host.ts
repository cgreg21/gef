import { configureFlow, flexAttributes, type FlexState, FlexWeights, mountFlex, mountWeightedFlex, wrappingFlex } from '../native-flex.js';
import { syncAppendedChildren, syncIndexedChildren } from '../repeat-children.js';
import { isGtplBinding, type GtplBinding, type GtplRenderHost, type GtplRepeatItem, type GtplRepeatState } from '../../rendering/gtpl-runtime.js';
import { effect } from '../../reactivity/signal.js';
import { ResourceScope } from '../../resources/resource-scope.js';
import { connectGtkCairoDraw, type GtkCairoDrawingArea } from '../../platform/cairo.js';
import { mountDrawing } from '../drawing.js';
import { placesOf, syncPlaces } from './gtk-places.js';
import { classNames, eventSignal, mergeStyleDeclarations, styleDeclarations, styleText } from '../gtpl-bindings.js';

export interface GtkActor {
  append?(child: GtkActor): void;
  insert?(child: GtkActor, position: number): void;
  insert_child_after?(child: GtkActor, sibling: GtkActor | null): void;
  reorder_child_after?(child: GtkActor, sibling: GtkActor | null): void;
  insertChildAfter?(child: GtkActor, sibling: GtkActor | null): void;
  reorderChildAfter?(child: GtkActor, sibling: GtkActor | null): void;
  add?(child: GtkActor): void;
  add_suffix?(child: GtkActor): void;
  pack_start?(child: GtkActor): void;
  packStart?(child: GtkActor): void;
  attach?(child: GtkActor, column: number, row: number, width: number, height: number): void;
  remove_suffix?(child: GtkActor): void;
  remove?(child: GtkActor): void;
  set_child?(child: GtkActor | null): void;
  set_property?(name: string, value: unknown): void;
  get_property?(name: string): unknown;
  get_style_context?(): GtkStyleContext;
  set_range?(lower: number, upper: number): void;
  set_increments?(step: number, page: number): void;
  set_text?(text: string): void;
  setText?(text: string): void;
  connect?(signal: string, callback: (actor: GtkActor, ...args: unknown[]) => unknown): number;
  disconnect?(id: number): void;
  on?(signal: string, callback: (...args: unknown[]) => unknown): void;
  off?(signal: string, callback: (...args: unknown[]) => unknown): void;
  get_layout_manager?(): { get_layout_child(node: GtkActor): GtkActor };
  getLayoutManager?(): { getLayoutChild(node: GtkActor): GtkActor };
  get_parent?(): GtkActor | null;
  getParent?(): GtkActor | null;
  compute_expand?(axis: number): boolean;
  computeExpand?(axis: number): boolean;
  add_css_class?(name: string): void;
  remove_css_class?(name: string): void;
  setChild?(child: GtkActor | null): void;
  addSuffix?(child: GtkActor): void;
  removeSuffix?(child: GtkActor): void;
  addCssClass?(name: string): void;
  removeCssClass?(name: string): void;
}

export type GtkWidgetConstructor = new (properties?: Record<string, unknown>) => GtkActor;

export interface GtkTextBuffer extends GtkActor {
  set_text?(text: string, length?: number): void;
  setText?(text: string, length?: number): void;
  get_bounds?(): unknown[];
  getBounds?(): unknown[];
  get_text?(start: unknown, end: unknown, includeHiddenChars: boolean): string;
  getText?(start: unknown, end: unknown, includeHiddenChars: boolean): string;
}

export interface GtkStringList extends GtkActor {
  get_item?(position: number): { get_string?(): string; getString?(): string } | null;
  getItem?(position: number): { get_string?(): string; getString?(): string } | null;
  get_string?(position: number): string | null;
  getString?(position: number): string | null;
}

export interface GtkStringListNamespace {
  readonly new: (strings: string[]) => GtkStringList;
}

export interface GtkStyleContext {
  add_provider(provider: GtkInlineCssProvider, priority: number): void;
  remove_provider(provider: GtkInlineCssProvider): void;
}

export interface GtkInlineCssProvider {
  load_from_data(data: string): void;
}

export interface GtkNamespace {
  readonly AccessibleRole?: { readonly PRESENTATION: number };
  readonly Orientation?: { readonly HORIZONTAL: number; readonly VERTICAL: number };
  readonly CssProvider?: new () => GtkInlineCssProvider;
  readonly STYLE_PROVIDER_PRIORITY_APPLICATION?: number;
  readonly Overlay?: GtkWidgetConstructor;
  readonly FlowBox?: GtkWidgetConstructor;
  readonly FlowBoxChild?: GtkWidgetConstructor;
  readonly Box: GtkWidgetConstructor;
  readonly Label: GtkWidgetConstructor;
  readonly Button: GtkWidgetConstructor;
  readonly Entry: GtkWidgetConstructor;
  readonly Image: GtkWidgetConstructor;
  readonly ScrolledWindow: GtkWidgetConstructor;
  readonly DrawingArea?: GtkWidgetConstructor;
  readonly Frame?: GtkWidgetConstructor;
  readonly Spinner?: GtkWidgetConstructor;
  readonly HeaderBar?: GtkWidgetConstructor;
  readonly Switch?: GtkWidgetConstructor;
  readonly CheckButton?: GtkWidgetConstructor;
  readonly DropDown?: GtkWidgetConstructor;
  readonly StringList?: GtkStringListNamespace;
  readonly SpinButton?: GtkWidgetConstructor;
  readonly ProgressBar?: GtkWidgetConstructor;
  readonly Separator?: GtkWidgetConstructor;
  readonly ListBox?: GtkWidgetConstructor;
  readonly ListBoxRow?: GtkWidgetConstructor;
  readonly Grid?: GtkWidgetConstructor;
  readonly Stack?: GtkWidgetConstructor;
  readonly Revealer?: GtkWidgetConstructor;
  readonly TextView?: GtkWidgetConstructor;
  readonly PasswordEntry?: GtkWidgetConstructor;
  readonly SearchEntry?: GtkWidgetConstructor;
  readonly Scale?: GtkWidgetConstructor;
  readonly MenuButton?: GtkWidgetConstructor;
  readonly Popover?: GtkWidgetConstructor;
  readonly GridView?: GtkWidgetConstructor;
  readonly SingleSelection?: GtkWidgetConstructor;
  /** Used by `@for (...; virtual)`. */
  readonly ListView?: GtkWidgetConstructor;
  readonly NoSelection?: GtkWidgetConstructor;
  readonly SignalListItemFactory?: GtkWidgetConstructor;
}

export interface AdwNamespace {
  readonly PreferencesPage?: GtkWidgetConstructor;
  readonly PreferencesGroup?: GtkWidgetConstructor;
  readonly ActionRow?: GtkWidgetConstructor;
  readonly SwitchRow?: GtkWidgetConstructor;
  readonly EntryRow?: GtkWidgetConstructor;
  readonly PasswordEntryRow?: GtkWidgetConstructor;
  readonly ExpanderRow?: GtkWidgetConstructor;
  readonly ComboRow?: GtkWidgetConstructor;
  readonly SpinRow?: GtkWidgetConstructor;
  readonly Banner?: GtkWidgetConstructor;
  readonly HeaderBar?: GtkWidgetConstructor;
  readonly ToolbarView?: GtkWidgetConstructor;
  readonly NavigationPage?: GtkWidgetConstructor;
  readonly NavigationSplitView?: GtkWidgetConstructor;
  readonly OverlaySplitView?: GtkWidgetConstructor;
  readonly StatusPage?: GtkWidgetConstructor;
  readonly ToastOverlay?: GtkWidgetConstructor;
  readonly Clamp?: GtkWidgetConstructor;
}

export interface GtkRenderHostOptions {
  readonly components?: Readonly<Record<string, GtkWidgetConstructor>>;
  readonly adw?: AdwNamespace;
  readonly orientation?: unknown;
  readonly spacing?: number;
  readonly api?: 'gjs' | 'node-gtk';
}

function twoWayProperty(event: string): string | undefined {
  return event.endsWith('Change') && event.length > 6 ? event.slice(0, -6) : undefined;
}

function notifySignal(property: string): string {
  return `notify::${property.replace(/([A-Z])/g, '-$1').replace(/_/g, '-').toLowerCase()}`;
}

function propertyName(name: string, api: 'gjs' | 'node-gtk' = 'gjs'): string {
  if (name === 'class' || name === 'className') return api === 'node-gtk' ? 'cssClasses' : 'css_classes';
  const camelCase = name.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  return api === 'node-gtk'
    ? camelCase
    : camelCase.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`).replace(/^_/, '');
}

function floatValue(attribute: string, value: unknown): number {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim() !== ''
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(number)) throw new Error(`GTK ${attribute} must be a finite number.`);
  return number;
}

function booleanValue(attribute: string, value: unknown): boolean {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new Error(`${attribute} must be "true" or "false".`);
}

function integerValue(attribute: string, value: unknown): number {
  const number = floatValue(attribute, value);
  if (!Number.isInteger(number)) throw new Error(`GTK ${attribute} must be an integer.`);
  return number;
}

function normalizeGtkProperty(name: string, property: string, value: unknown): unknown {
  if (['spacing', 'margin-top', 'margin-bottom', 'margin-start', 'margin-end',
    'width-request', 'height-request', 'row-spacing', 'column-spacing'].includes(property)) {
    return isGtplBinding(value)
      ? { kind: 'binding', get: () => integerValue(property, value.get()) } satisfies GtplBinding<unknown>
      : integerValue(property, value);
  }
  if (property === 'xalign' || property === 'yalign' || property === 'fraction'
    || (property === 'value' && ['GtkSpinButton', 'GtkScale'].includes(name))) {
    return isGtplBinding(value)
      ? { kind: 'binding', get: () => floatValue(property, value.get()) } satisfies GtplBinding<unknown>
      : floatValue(property, value);
  }
  if (['active', 'show-text', 'hexpand', 'vexpand', 'visible', 'sensitive',
    'editable', 'wrap', 'use-underline', 'show-peek-icon'].includes(property)) {
    return isGtplBinding(value)
      ? { kind: 'binding', get: () => booleanValue(property, value.get()) } satisfies GtplBinding<unknown>
      : booleanValue(property, value);
  }
  return value;
}

function alignValue(value: unknown): number {
  const alignments: Record<string, number> = { fill: 0, start: 1, end: 2, center: 3 };
  if (typeof value !== 'string' || !(value in alignments)) {
    throw new Error('Flex align must be "fill", "start", "center" or "end".');
  }
  const alignment = alignments[value];
  if (alignment === undefined) throw new Error('Invalid Flex alignment.');
  return alignment;
}

function orientationValue(value: unknown, Gtk: GtkNamespace): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value === 'horizontal') return Gtk.Orientation?.HORIZONTAL ?? 0;
  if (value === 'vertical') return Gtk.Orientation?.VERTICAL ?? 1;
  throw new Error('GTK orientation must be "horizontal" or "vertical".');
}

function layoutAttribute(name: string, attribute: string, value: unknown): [string, unknown] {
  if (name === 'Grid' && attribute === 'columns') {
    const columns = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(columns) || columns < 1) throw new Error('Grid columns must be a positive integer.');
    return [attribute, columns];
  }
  if (name === 'Grid' && attribute === 'gap') {
    const gap = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(gap) || gap < 0) throw new Error('Grid gap must be a non-negative number.');
    return ['column-spacing', gap];
  }
  return [attribute, value];
}

function readProperty(actor: GtkActor, property: string, api: 'gjs' | 'node-gtk'): unknown {
  const target = actor as unknown as Record<string, unknown>;
  const name = propertyName(property, api);
  if (api === 'node-gtk') return target[name];
  if (property in target) return target[property];
  return target[name] ?? actor.get_property?.(name);
}

function setProperty(actor: GtkActor, property: string, value: unknown, api: 'gjs' | 'node-gtk'): void {
  if (api === 'node-gtk') {
    (actor as unknown as Record<string, unknown>)[propertyName(property, api)] = value;
  } else if (actor.set_property) {
    actor.set_property(propertyName(property, api), value);
  } else {
    (actor as unknown as Record<string, unknown>)[propertyName(property, api)] = value;
  }
}

/** Same key and same item value: the bound row can stay as it is. */
function sameRow(previous: GtplRepeatItem<unknown>, next: GtplRepeatItem<unknown>): boolean {
  return Object.is(previous.key, next.key) && Object.is(previous.value, next.value)
    && previous.index === next.index;
}

function connectSignal(
  actor: GtkActor,
  signal: string,
  callback: (actor: GtkActor, ...args: unknown[]) => unknown,
): () => void {
  if (actor.on && actor.off) {
    const handler = (...args: unknown[]) => callback(actor, ...args);
    actor.on(signal, handler);
    return () => actor.off?.(signal, handler);
  }
  if (actor.connect && actor.disconnect) {
    const id = actor.connect(signal, callback);
    return () => actor.disconnect?.(id);
  }
  throw new Error('This GTK widget does not support signal connections.');
}

function addChild(parent: GtkActor, child: GtkActor): void {
  if (typeof parent.set_child === 'function') parent.set_child(child);
  else if (typeof parent.setChild === 'function') parent.setChild(child);
  else if (typeof parent.append === 'function') parent.append(child);
  else if (typeof parent.pack_start === 'function') parent.pack_start(child);
  else if (typeof parent.packStart === 'function') parent.packStart(child);
  else if (typeof parent.add_suffix === 'function') parent.add_suffix(child);
  else if (typeof parent.addSuffix === 'function') parent.addSuffix(child);
  else if (typeof parent.add === 'function') parent.add(child);
  else throw new Error('This GTK widget cannot contain child widgets.');
}

function removeChild(parent: GtkActor, child: GtkActor): void {
  if (typeof parent.remove_suffix === 'function') parent.remove_suffix(child);
  else if (typeof parent.removeSuffix === 'function') parent.removeSuffix(child);
  else if (typeof parent.remove === 'function') parent.remove(child);
  else if (typeof parent.set_child === 'function') parent.set_child(null);
  else if (typeof parent.setChild === 'function') parent.setChild(null);
  else throw new Error('This GTK container cannot remove its child widget.');
}

function syncRepeatChildren(box: GtkActor, current: GtkActor[], next: GtkActor[]): GtkActor[] {
  const insert = box.insert_child_after ?? box.insertChildAfter;
  const reorder = box.reorder_child_after ?? box.reorderChildAfter;
  const canRemove = [box.remove_suffix, box.removeSuffix, box.remove, box.set_child, box.setChild]
    .some((method) => typeof method === 'function');
  const remove = canRemove ? (child: GtkActor) => removeChild(box, child) : undefined;
  const removalError = 'This GTK container cannot remove its child widget.';
  if (!insert || !reorder) {
    const canAdd = !!(box.set_child || box.setChild || box.append || box.pack_start || box.packStart
      || box.add_suffix || box.addSuffix || box.add);
    syncAppendedChildren(current, next, {
      append: canAdd ? (child) => addChild(box, child) : undefined, remove, removalError,
      appendError: 'This GTK widget cannot contain child widgets.',
    });
    return next;
  }
  syncIndexedChildren(current, next, {
    insert: (child, previous) => insert.call(box, child, previous),
    move: (child, previous) => reorder.call(box, child, previous),
    remove, removalError,
  });
  return next;
}

function makeBox(Gtk: GtkNamespace, options: GtkRenderHostOptions): GtkActor {
  const properties: Record<string, unknown> = {};
  if (options.orientation !== undefined) properties.orientation = options.orientation;
  if (options.spacing !== undefined) properties.spacing = options.spacing;
  return new Gtk.Box(properties);
}

/** The rows of a `@for (...; virtual)`; `show` gives them to a list or grid view, with its highlighted row. */
interface VirtualRows {
  show(view: GtkActor, selected: unknown, scope: ResourceScope): void;
}

/** Creates a GTK4/libadwaita host. Gtk and Adw namespaces are supplied by the preferences process. */
export function createGtkRenderHost(
  Gtk: GtkNamespace,
  options: GtkRenderHostOptions = {},
): GtplRenderHost<GtkActor> {
  const constructors: Readonly<Record<string, GtkWidgetConstructor>> = {
    GtkBox: Gtk.Box,
    Flex: Gtk.Box,
    ...(Gtk.Grid ? { Grid: Gtk.Grid } : {}),
    HeaderBar: options.adw?.HeaderBar ?? Gtk.HeaderBar ?? Gtk.Box,
    Sidebar: Gtk.Box,
    GtkLabel: Gtk.Label,
    GtkButton: Gtk.Button,
    GtkEntry: Gtk.Entry,
    GtkImage: Gtk.Image,
    GtkScrolledWindow: Gtk.ScrolledWindow,
    ...(Gtk.DrawingArea ? { GtkDrawingArea: Gtk.DrawingArea } : {}),
    ...(Gtk.Frame ? { GtkFrame: Gtk.Frame } : {}),
    ...(Gtk.Spinner ? { GtkSpinner: Gtk.Spinner } : {}),
    ...(Gtk.Switch ? { GtkSwitch: Gtk.Switch } : {}),
    ...(Gtk.CheckButton ? { GtkCheckButton: Gtk.CheckButton } : {}),
    ...(Gtk.DropDown ? { GtkDropDown: Gtk.DropDown } : {}),
    ...(Gtk.SpinButton ? { GtkSpinButton: Gtk.SpinButton } : {}),
    ...(Gtk.ProgressBar ? { GtkProgressBar: Gtk.ProgressBar } : {}),
    ...(Gtk.Separator ? { GtkSeparator: Gtk.Separator } : {}),
    ...(Gtk.ListBox ? { GtkListBox: Gtk.ListBox } : {}),
    ...(Gtk.ListBoxRow ? { GtkListBoxRow: Gtk.ListBoxRow } : {}),
    ...(Gtk.Grid ? { GtkGrid: Gtk.Grid } : {}),
    ...(Gtk.Stack ? { GtkStack: Gtk.Stack } : {}),
    ...(Gtk.Revealer ? { GtkRevealer: Gtk.Revealer } : {}),
    ...(Gtk.TextView ? { GtkTextView: Gtk.TextView } : {}),
    ...(Gtk.PasswordEntry ? { GtkPasswordEntry: Gtk.PasswordEntry } : {}),
    ...(Gtk.SearchEntry ? { GtkSearchEntry: Gtk.SearchEntry } : {}),
    ...(Gtk.Scale ? { GtkScale: Gtk.Scale } : {}),
    ...(Gtk.MenuButton ? { GtkMenuButton: Gtk.MenuButton } : {}),
    ...(Gtk.Popover ? { GtkPopover: Gtk.Popover } : {}),
    ...(Gtk.ListView ? { GtkListView: Gtk.ListView } : {}),
    ...(Gtk.GridView ? { GtkGridView: Gtk.GridView } : {}),
    ...(options.adw?.PreferencesPage ? { AdwPreferencesPage: options.adw.PreferencesPage } : {}),
    ...(options.adw?.PreferencesGroup ? { AdwPreferencesGroup: options.adw.PreferencesGroup } : {}),
    ...(options.adw?.ActionRow ? { AdwActionRow: options.adw.ActionRow } : {}),
    ...(options.adw?.SwitchRow ? { AdwSwitchRow: options.adw.SwitchRow } : {}),
    ...(options.adw?.EntryRow ? { AdwEntryRow: options.adw.EntryRow } : {}),
    ...(options.adw?.PasswordEntryRow ? { AdwPasswordEntryRow: options.adw.PasswordEntryRow } : {}),
    ...(options.adw?.ExpanderRow ? { AdwExpanderRow: options.adw.ExpanderRow } : {}),
    ...(options.adw?.ComboRow ? { AdwComboRow: options.adw.ComboRow } : {}),
    ...(options.adw?.SpinRow ? { AdwSpinRow: options.adw.SpinRow } : {}),
    ...(options.adw?.Banner ? { AdwBanner: options.adw.Banner } : {}),
    ...(options.adw?.HeaderBar ? { AdwHeaderBar: options.adw.HeaderBar } : {}),
    ...(options.adw?.ToolbarView ? { AdwToolbarView: options.adw.ToolbarView } : {}),
    ...(options.adw?.NavigationPage ? { AdwNavigationPage: options.adw.NavigationPage } : {}),
    ...(options.adw?.NavigationSplitView ? { AdwNavigationSplitView: options.adw.NavigationSplitView } : {}),
    ...(options.adw?.OverlaySplitView ? { AdwOverlaySplitView: options.adw.OverlaySplitView } : {}),
    ...(options.adw?.StatusPage ? { AdwStatusPage: options.adw.StatusPage } : {}),
    ...(options.adw?.ToastOverlay ? { AdwToastOverlay: options.adw.ToastOverlay } : {}),
    ...(options.adw?.Clamp ? { AdwClamp: options.adw.Clamp } : {}),
    ...options.components,
  };
  const resources = new WeakMap<GtkActor, ResourceScope>();
  const children = new WeakMap<GtkActor, GtkActor[]>();
  const disposed = new WeakSet<GtkActor>();
  const fragments = new WeakSet<GtkActor>();
  /** Boxes made by `@for`: a Flex that holds one forwards its axis and gap to it (see `repeat`). */
  const repeats = new WeakSet<GtkActor>();
  const growth = new FlexWeights<GtkActor>();
  /** The boxes of fragments and blocks (`@if`, `@switch`, `@for`): they stand for their children. */
  const structural = new WeakSet<GtkActor>();
  /** Structural boxes whose children were handed to the container around them, with what tells it of a change. */
  const opened = new WeakMap<GtkActor, () => void>();
  /** The rows of each `@for (...; virtual)`, for the GtkListView or GtkGridView that shows them itself. */
  const virtualRows = new WeakMap<GtkActor, VirtualRows>();
  /** The `slot` of a child: its place in its container. */
  const slots = new WeakMap<GtkActor, string>();

  /** The widgets a node stands for: itself, or the content of a structural box, which gives them up. */
  const widgetsOf = (node: GtkActor, changed: () => void): GtkActor[] => {
    if (!structural.has(node)) return [node];
    const content = children.get(node) ?? [];
    if (!opened.has(node)) {
      for (const child of content) removeChild(node, child);
      opened.set(node, changed);
    }
    return content.flatMap((child) => widgetsOf(child, changed));
  };

  /** Puts the widgets of `child` directly in a container, and keeps them in sync when its blocks change. */
  const fill = (child: GtkActor, sync: (current: GtkActor[], next: GtkActor[]) => void): void => {
    let shown: GtkActor[] = [];
    const update = (): void => {
      const next = widgetsOf(child, update);
      sync(shown, next);
      shown = next;
    };
    update();
  };

  /** Replaces the content of a block; the caller destroys what left it. */
  const replaceContent = (box: GtkActor, current: GtkActor[], next: GtkActor[]): GtkActor[] => {
    const changed = opened.get(box);
    if (!changed) return syncRepeatChildren(box, current, next);
    children.set(box, next);
    changed();
    return next;
  };

  const own = (actor: GtkActor, scope: ResourceScope): void => {
    resources.set(actor, scope);
    // GTK4 widgets do not expose GTK3's destroy signal; explicit view disposal owns cleanup.
  };

  const disposeWidget = (actor: GtkActor, detach = true): void => {
    if (disposed.has(actor)) return;
    disposed.add(actor);
    for (const child of children.get(actor) ?? []) disposeWidget(child, false);
    resources.get(actor)?.dispose();
    const parent = detach ? (actor.get_parent ?? actor.getParent)?.call(actor) : null;
    if (parent) removeChild(parent, actor);
    children.delete(actor);
    resources.delete(actor);
  };

  const makeDynamicBox = (update: (box: GtkActor, scope: ResourceScope) => void): GtkActor => {
    const box = makeBox(Gtk, options);
    structural.add(box);
    const scope = new ResourceScope();
    own(box, scope);
    try {
      update(box, scope);
      return box;
    } catch (error) {
      disposeWidget(box);
      throw error;
    }
  };

  return {
    setProperty: (actor, property, value) => setProperty(actor, property, value, options.api ?? 'gjs'),
    setHostAttributes(actor, attributes) {
      if ('grow' in attributes) growth.set(actor, attributes.grow);
      if ('slot' in attributes) slots.set(actor, String(attributes.slot));
      const scope = resources.get(actor);
      if (!scope) throw new Error('Component host attributes require a single managed native root widget.');
      const classes = classNames(attributes.class ?? attributes.className);
      const classBindings: Array<{ name?: string; binding: GtplBinding<unknown> }> = [];
      for (const [name, value] of Object.entries(attributes)) {
        if (name === 'classBinding') {
          if (isGtplBinding(value)) classBindings.push({ binding: value });
          else classes.push(...classNames(value));
        } else if (name.startsWith('class.')) {
          if (isGtplBinding(value)) classBindings.push({ name: name.slice(6), binding: value });
          else if (value) classes.push(name.slice(6));
        }
      }
      let activeClasses = new Set<string>();
      let nextClasses = new Set<string>();
      const syncClasses = (): void => {
        nextClasses.clear();
        for (const name of classes) nextClasses.add(name);
        for (const item of classBindings) {
          const value = item.binding.get();
          for (const name of (item.name ? (value ? [item.name] : []) : classNames(value))) nextClasses.add(name);
        }
        for (const name of activeClasses) if (!nextClasses.has(name)) (actor.remove_css_class ?? actor.removeCssClass)?.call(actor, name);
        for (const name of nextClasses) if (!activeClasses.has(name)) (actor.add_css_class ?? actor.addCssClass)?.call(actor, name);
        const previousClasses = activeClasses;
        activeClasses = nextClasses;
        nextClasses = previousClasses;
      };
      if (classBindings.length > 0) scope.add(effect(syncClasses));
      else syncClasses();

      const styleValue = attributes.style;
      const styleBindingValue = attributes.styleBinding;
      const styleBindings: Array<{ name: string; unit?: string | undefined; binding: GtplBinding<unknown> }> = [];
      for (const [attribute, value] of Object.entries(attributes)) {
        if (!attribute.startsWith('style.')) continue;
        const parts = attribute.slice(6).split('.');
        const unit = parts.length > 1 ? parts.pop() : undefined;
        const name = (parts[0] ?? '').replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
        if (!name) throw new Error('GTPL style binding requires a CSS property name.');
        if (isGtplBinding(value)) styleBindings.push({ name, unit, binding: value });
        else if (value !== null && value !== undefined) styleBindings.push({ name, unit, binding: { kind: 'binding', get: () => value } });
      }
      if (styleValue !== undefined || styleBindingValue !== undefined || styleBindings.length > 0) {
        const context = actor.get_style_context?.();
        if (!Gtk.CssProvider || !context) throw new Error('GTK component host styles require Gtk.CssProvider and Gtk.Widget.get_style_context().');
        const provider = new Gtk.CssProvider();
        context.add_provider(provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION ?? 600);
        scope.add(() => context.remove_provider(provider));
        let previousCss: string | undefined;
        const syncStyle = (): void => {
          const declarations = styleDeclarations(isGtplBinding(styleValue) ? styleValue.get() : styleValue);
          mergeStyleDeclarations(declarations, isGtplBinding(styleBindingValue) ? styleBindingValue.get() : styleBindingValue);
          for (const item of styleBindings) {
            const value = item.binding.get();
            if (value === null || value === undefined) declarations.delete(item.name);
            else declarations.set(item.name, `${value}${item.unit ?? ''}`);
          }
          const css = styleText(declarations);
          if (/[{}]/.test(css)) throw new Error('GTPL style must contain CSS declarations only (without braces).');
          if (css === previousCss) return;
          provider.load_from_data(css ? `* { ${css} }` : '* {}');
          previousCss = css;
        };
        const hasReactiveStyle = [styleValue, styleBindingValue, ...styleBindings.map((item) => item.binding)]
          .some(isGtplBinding);
        if (hasReactiveStyle) scope.add(effect(syncStyle));
        else syncStyle();
      }
    },
    listen: (actor, event, handler) => connectSignal(actor, event, (_source, ...args) => handler(...args)),
    onDestroy: (actor, callback) => {
      // A component may use a fragment as its lifecycle root. Keep that root intact.
      fragments.delete(actor);
      const scope = resources.get(actor);
      if (!scope) throw new Error('Cannot attach lifecycle cleanup to an unmanaged GTK widget.');
      scope.add(callback);
    },
    element(name, attributes, child) {
      const wrap = name === 'Flex' && wrappingFlex(attributes);
      const fragmentNodes = (name === 'Grid' || name === 'Flex') && child && fragments.has(child) ? children.get(child) : undefined;
      const items = name === 'Grid' || name === 'Flex' ? fragmentNodes ?? (child ? [child] : []) : undefined;
      const weighted = name === 'Flex' && items && growth.uses(items, attributes, wrap);
      if (weighted && (!Gtk.Grid || !Gtk.Overlay)) throw new Error('Weighted Flex requires Gtk.Grid and Gtk.Overlay.');
      if (wrap && (!Gtk.FlowBox || !Gtk.FlowBoxChild)) throw new Error('Wrapping Flex requires Gtk.FlowBox and Gtk.FlowBoxChild.');
      const Constructor = weighted ? Gtk.Grid : wrap ? Gtk.FlowBox : constructors[name];
      if (!Constructor) throw new Error(`Unknown GTK component "${name}". Register a Gtk or Adw widget constructor.`);
      const properties: Record<string, unknown> = {};
      const events: Array<[string, (...args: unknown[]) => unknown]> = [];
      const bindings: Array<[string, GtplBinding<unknown>]> = [];
      const classes: string[] = [];
      const classBindings: Array<{ name?: string; unit?: string | undefined; binding: GtplBinding<unknown> }> = [];
      const styleBindings: Array<{ name: string; unit?: string | undefined; binding: GtplBinding<unknown> }> = [];
      let styleValue: unknown;
      let styleBindingValue: unknown;
      let gridColumns = 2;
      const isSelect = name === 'GtkDropDown' && Object.prototype.hasOwnProperty.call(attributes, 'options');
      const isTextArea = name === 'GtkTextView' && Object.prototype.hasOwnProperty.call(attributes, 'text');
      const isPasswordInput = name === 'GtkPasswordEntry' && Object.prototype.hasOwnProperty.call(attributes, 'text');
      const isDrawing = name === 'GtkDrawingArea';
      const isVirtualView = name === 'GtkListView' || name === 'GtkGridView';
      const isSlider = name === 'GtkScale' && Object.prototype.hasOwnProperty.call(attributes, 'value');
      const sliderValue = isSlider ? attributes.value : undefined;
      const sliderChange = isSlider ? attributes.valueChange : undefined;
      const selectOptions = isSelect ? attributes.options : undefined;
      const passwordValue = isPasswordInput ? attributes.text : undefined;
      const passwordChange = isPasswordInput ? attributes.textChange : undefined;
      const textValue = isTextArea ? attributes.text : undefined;
      const textChange = isTextArea ? attributes.textChange : undefined;
      const selectValue = isSelect ? attributes.value : undefined;
      const selectChange = isSelect ? attributes.valueChange : undefined;
      for (const [attribute, value] of Object.entries(attributes)) {
        if (attribute === 'grow' || attribute === 'slot') continue;
        if (isDrawing && attribute === 'draw') continue;
        if (attribute === 'autofocus' || attribute === 'scrollIntoView') throw new Error(`"${attribute}" is a binding of the GNOME Shell; GTK focuses the default widget of a window and scrolls its lists itself.`);
        if (attribute.startsWith('state.')) throw new Error(`"${attribute}" is a theme state of the GNOME Shell; GTK widgets set theirs themselves.`);
        if (isVirtualView && attribute === 'selected') continue;
        if (name === 'Flex' && attribute === 'wrap') continue;
        if (name === 'Flex' && flexAttributes.has(attribute)) continue;
        if (isSelect && ['options', 'value', 'valueChange'].includes(attribute)) continue;
        if (isTextArea && ['text', 'textChange'].includes(attribute)) continue;
        if (isPasswordInput && ['text', 'textChange'].includes(attribute)) continue;
        if (isSlider && ['value', 'valueChange'].includes(attribute)) continue;
        if (attribute === 'style') { styleValue = value; continue; }
        if (attribute === 'styleBinding') { styleBindingValue = value; continue; }
        if (attribute === 'classBinding') {
          classBindings.push({ binding: value as GtplBinding<unknown> });
          continue;
        }
        if (attribute === 'class' || attribute === 'className') {
          if (isGtplBinding(value)) classBindings.push({ binding: value });
          else classes.push(...classNames(value));
          continue;
        }
        if (attribute.startsWith('class.')) {
          if (isGtplBinding(value)) classBindings.push({ name: attribute.slice(6), binding: value });
          else if (value) classes.push(attribute.slice(6));
          continue;
        }
        if (attribute.startsWith('style.')) {
          const parts = attribute.slice(6).split('.');
          const unit = parts.length > 1 ? parts.pop() : undefined;
          const name = (parts[0] ?? '').replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
          if (!name) throw new Error('GTPL style binding requires a CSS property name.');
          if (isGtplBinding(value)) styleBindings.push({ name, unit, binding: value });
          else if (value !== null && value !== undefined) styleBindings.push({ name, unit, binding: { kind: 'binding', get: () => value } });
          continue;
        }
        if (name === 'Flex' && attribute === 'align') {
          for (const property of ['halign', 'valign']) {
            if (isGtplBinding(value)) bindings.push([property, {
              kind: 'binding', get: () => alignValue(value.get()),
            } satisfies GtplBinding<unknown>]);
            else properties[property] = alignValue(value);
          }
          continue;
        }
        if (attribute === 'expand') {
          for (const property of ['hexpand', 'vexpand']) {
            if (isGtplBinding(value)) bindings.push([property, {
              kind: 'binding', get: () => booleanValue('expand', value.get()),
            } satisfies GtplBinding<unknown>]);
            else properties[property] = booleanValue('expand', value);
          }
          continue;
        }
        const [property, normalized] = layoutAttribute(name, attribute, value);
        if (property === 'orientation') {
          if (isGtplBinding(normalized)) {
            bindings.push([property, { kind: 'binding', get: () => orientationValue(normalized.get(), Gtk) } satisfies GtplBinding<unknown>]);
          } else properties[propertyName(property, options.api)] = orientationValue(normalized, Gtk);
          continue;
        }
        if (name === 'Grid' && attribute === 'columns') { gridColumns = normalized as number; continue; }
        if (name === 'Grid' && attribute === 'gap') { properties[propertyName('row-spacing', options.api)] = normalized; properties[propertyName('column-spacing', options.api)] = normalized; continue; }
        const typedValue = normalizeGtkProperty(name, property, normalized);
        if (isGtplBinding(typedValue)) bindings.push([property, typedValue]);
        else if (typeof typedValue === 'function') events.push([attribute, typedValue as (...args: unknown[]) => unknown]);
        else properties[propertyName(property, options.api)] = typedValue;
      }

      if (name === 'Flex') properties.orientation ??= 0;
      if (wrap) {
        properties[propertyName('selection-mode', options.api)] = 0;
        properties[propertyName('activate-on-single-click', options.api)] = false;
        properties[propertyName('min-children-per-line', options.api)] = 1;
      }
      if (name === 'HeaderBar' && Constructor === Gtk.Box) properties.orientation ??= 0;
      if (name === 'Sidebar') properties.orientation ??= 1;
      const actor = new Constructor(properties);
      const scope = new ResourceScope();
      if (isSlider) {
        actor.set_range?.(0, 1);
        actor.set_increments?.(0.01, 0.1);
        let updating = false;
        const syncValue = (): void => {
          const rawValue = isGtplBinding(sliderValue) ? sliderValue.get() : sliderValue;
          const value = floatValue('value', rawValue);
          updating = true;
          try { setProperty(actor, 'value', Math.min(1, Math.max(0, value)), options.api ?? 'gjs'); }
          finally { updating = false; }
        };
        if (isGtplBinding(sliderValue)) scope.add(effect(syncValue));
        else syncValue();
        if (typeof sliderChange === 'function') scope.add(connectSignal(actor, 'value-changed', () => {
          if (!updating) sliderChange(readProperty(actor, 'value', options.api ?? 'gjs'));
        }));
      }
      if (isPasswordInput) {
        let updating = false;
        const readText = (): string => {
          const value = readProperty(actor, 'text', options.api ?? 'gjs');
          return typeof value === 'string' ? value : '';
        };
        const syncText = (): void => {
          const value = isGtplBinding(passwordValue) ? passwordValue.get() : passwordValue ?? '';
          if (typeof value !== 'string') throw new Error('GtkPasswordEntry text must be a string.');
          updating = true;
          try {
            if (actor.set_text) actor.set_text(value);
            else if (actor.setText) actor.setText(value);
            else setProperty(actor, 'text', value, options.api ?? 'gjs');
          } finally { updating = false; }
        };
        if (isGtplBinding(passwordValue)) scope.add(effect(syncText));
        else syncText();
        if (typeof passwordChange === 'function') {
          scope.add(connectSignal(actor, 'changed', () => {
            if (!updating) passwordChange(readText());
          }));
        }
      }
      if (isTextArea) {
        const buffer = readProperty(actor, 'buffer', options.api ?? 'gjs') as GtkTextBuffer | undefined;
        if (!buffer) throw new Error('GtkTextView requires its native Gtk.TextBuffer.');
        let updating = false;
        const readText = (): string => {
          const value = readProperty(buffer, 'text', options.api ?? 'gjs');
          if (typeof value === 'string') return value;
          const bounds = buffer.get_bounds?.() ?? buffer.getBounds?.();
          if (Array.isArray(bounds) && bounds.length >= 2) {
            return buffer.get_text?.(bounds[0], bounds[1], true)
              ?? buffer.getText?.(bounds[0], bounds[1], true)
              ?? '';
          }
          return '';
        };
        const syncText = (): void => {
          const value = isGtplBinding(textValue) ? textValue.get() : textValue ?? '';
          if (typeof value !== 'string') throw new Error('GtkTextView text must be a string.');
          // A native edit can synchronously update the binding during "changed".
          // Replacing identical text here invalidates GTK's in-progress iterators.
          if (value === readText()) return;
          updating = true;
          try {
            if (buffer.set_text) buffer.set_text(value, -1);
            else if (buffer.setText) buffer.setText(value, -1);
            else setProperty(buffer, 'text', value, options.api ?? 'gjs');
          } finally {
            updating = false;
          }
        };
        if (isGtplBinding(textValue)) scope.add(effect(syncText));
        else syncText();
        if (typeof textChange === 'function') {
          scope.add(connectSignal(buffer, 'changed', () => {
            if (!updating) textChange(readText());
          }));
        }
      }
      if (isSelect) {
        if (!Gtk.StringList) throw new Error('GtkDropDown requires Gtk.StringList to provide a native options model.');
        const readOptions = (): string[] => {
          const value = isGtplBinding(selectOptions) ? selectOptions.get() : selectOptions;
          if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
            throw new Error('GtkDropDown options must be an array of strings.');
          }
          return value as string[];
        };
        let model = Gtk.StringList.new(readOptions());
        const syncSelection = (): void => {
          const value = isGtplBinding(selectValue) ? selectValue.get() : selectValue;
          const index = readOptions().indexOf(typeof value === 'string' ? value : '');
          setProperty(actor, 'selected', index < 0 ? 0xffffffff : index, options.api ?? 'gjs');
        };
        const setModel = (next: string[]): void => {
          model = Gtk.StringList!.new(next);
          setProperty(actor, 'model', model, options.api ?? 'gjs');
          syncSelection();
        };
        const selectedValue = (): string => {
          const selected = Number(readProperty(actor, 'selected', options.api ?? 'gjs'));
          if (!Number.isInteger(selected) || selected < 0 || selected >= readOptions().length) return '';
          const item = model.get_item?.(selected) ?? model.getItem?.(selected);
          return item?.get_string?.() ?? item?.getString?.() ?? model.get_string?.(selected) ?? model.getString?.(selected) ?? '';
        };
        setProperty(actor, 'model', model, options.api ?? 'gjs');
        if (isGtplBinding(selectOptions)) scope.add(effect(() => setModel(readOptions())));
        if (isGtplBinding(selectValue)) scope.add(effect(syncSelection));
        syncSelection();
        if (typeof selectChange === 'function') scope.add(connectSignal(actor, notifySignal('selected'), () => selectChange(selectedValue())));
      }
      own(actor, scope);
      try {
        if ('grow' in attributes) growth.set(actor, attributes.grow);
        if ('slot' in attributes) slots.set(actor, String(attributes.slot));
        if (styleValue !== undefined || styleBindingValue !== undefined || styleBindings.length) {
          const context = actor.get_style_context?.();
          if (!Gtk.CssProvider || !context) throw new Error('GTK style attributes require Gtk.CssProvider and Gtk.Widget.get_style_context().');
          const provider = new Gtk.CssProvider();
          let previousCss: string | undefined;
          const syncStyle = (): void => {
            const declarations = styleDeclarations(isGtplBinding(styleValue) ? styleValue.get() : styleValue);
            const boundStyles = isGtplBinding(styleBindingValue) ? styleBindingValue.get() : styleBindingValue;
            mergeStyleDeclarations(declarations, boundStyles);
            for (const item of styleBindings) {
              const value = item.binding.get();
              if (value === null || value === undefined) declarations.delete(item.name);
              else declarations.set(item.name, `${value}${item.unit ?? ''}`);
            }
            const css = styleText(declarations);
            if (/[{}]/.test(css)) throw new Error('GTPL style must contain CSS declarations only (without braces).');
            if (css === previousCss) return;
            provider.load_from_data(css ? `* { ${css} }` : '* {}');
            previousCss = css;
          };
          context.add_provider(provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION ?? 600);
          scope.add(() => context.remove_provider(provider));
        const hasReactiveStyle = Object.entries(attributes).some(([name, value]) =>
          (name === 'style' || name === 'styleBinding' || name.startsWith('style.')) && isGtplBinding(value));
        if (hasReactiveStyle) scope.add(effect(syncStyle));
        else syncStyle();
        }
        let activeClasses = new Set<string>();
      let nextClasses = new Set<string>();
        const syncClasses = (): void => {
          nextClasses.clear();
        for (const name of classes) nextClasses.add(name);
          for (const item of classBindings) {
            const value = item.binding.get();
            if (item.name ? Boolean(value) : true) {
              for (const name of (item.name ? [item.name] : classNames(value))) nextClasses.add(name);
            }
          }
          for (const name of activeClasses) if (!nextClasses.has(name)) (actor.remove_css_class ?? actor.removeCssClass)?.call(actor, name);
          for (const name of nextClasses) if (!activeClasses.has(name)) (actor.add_css_class ?? actor.addCssClass)?.call(actor, name);
          const previousClasses = activeClasses;
          activeClasses = nextClasses;
          nextClasses = previousClasses;
        };
        if (classBindings.length > 0) scope.add(effect(syncClasses));
        syncClasses();
        // Events report the user and the widget, not the value a binding of this element writes.
        let writing = 0;
        for (const [signal, handler] of events) {
          const property = twoWayProperty(signal);
          scope.add(connectSignal(actor, property ? notifySignal(property) : eventSignal(signal), (_source, ...args) =>
            writing > 0 ? undefined : property ? handler(readProperty(actor, property, options.api ?? 'gjs')) : handler(args.length <= 1 ? args[0] : args)));
        }
        for (const [property, binding] of bindings) {
          let previous: unknown;
          let initialized = false;
          scope.add(effect(() => {
            const value = binding.get();
            if (initialized && Object.is(value, previous)) return;
            initialized = true;
            previous = value;
            writing++;
            try { setProperty(actor, property, value, options.api ?? 'gjs'); }
            finally { writing--; }
          }));
        }
        if (isDrawing && 'draw' in attributes) mountDrawing(attributes.draw, scope, (draw) =>
          connectGtkCairoDraw(actor as unknown as GtkCairoDrawingArea, (context, width, height) => draw(context, width, height, actor), scope));
        const places = child && !items ? placesOf(actor) : undefined;
        if (items) {
          const nodes = items;
          if (child && fragmentNodes) {
            for (const node of nodes) removeChild(child, node);
            children.set(child, []);
            disposeWidget(child);
          }
          children.set(actor, nodes);
          if (wrap) {
            const api = options.api ?? 'gjs';
            // Gtk.FlowBox otherwise caps long lines at seven children.
            setProperty(actor, 'max-children-per-line', Math.max(1, nodes.length), api);
            for (const node of nodes) {
              const cell = new Gtk.FlowBoxChild!({ focusable: false, child: node });
              const sync = (): void => setProperty(cell, 'visible', readProperty(node, 'visible', api) !== false, api);
              scope.add(connectSignal(node, 'notify::visible', sync));
              sync();
              if (actor.append) actor.append(cell);
              else actor.insert!(cell, -1);
            }
            configureFlow(attributes, scope, (axis, gap, equal) => {
              setProperty(actor, 'orientation', axis, api);
              setProperty(actor, 'row-spacing', gap, api);
              setProperty(actor, 'column-spacing', gap, api);
              setProperty(actor, 'homogeneous', equal, api);
            });
          } else if (name === 'Flex') {
            const api = options.api ?? 'gjs';
            const expansion = ['hexpand', 'vexpand'] as const;
            const set = (node: GtkActor, key: string, value: unknown): void => setProperty(node, key, value, api);
            const state: FlexState<GtkActor> = {
              visible: node => readProperty(node, 'visible', api) !== false,
              expands: (node, axis) => (node.compute_expand ?? node.computeExpand)?.call(node, axis)
                ?? Boolean(readProperty(node, expansion[axis], api)),
              watch(node, update) {
                for (const prop of ['visible', ...expansion]) scope.add(connectSignal(node, `notify::${prop}`, update));
              },
              orientation: axis => set(actor, 'orientation', axis),
              inheritExpand(axis, expand) {
                if (!('expand' in attributes || expansion[axis] in attributes)) set(actor, expansion[axis], expand);
              },
            };
            if (weighted) {
              mountWeightedFlex(attributes, nodes, growth, scope, {
                ...state,
                attach(node, index) {
                  const slot = new Gtk.Overlay!({ child: node });
                  actor.attach!(slot, index, 0, 1, 1);
                  const meta = actor.get_layout_manager?.().get_layout_child(slot) ?? actor.getLayoutManager?.().getLayoutChild(slot);
                  if (!meta) throw new Error('Weighted Flex requires Gtk.GridLayoutChild.');
                  return cell => {
                    set(meta, 'column', cell.column); set(meta, 'row', cell.row);
                    set(meta, 'column-span', cell.columns); set(meta, 'row-span', cell.rows);
                    set(slot, 'margin-start', cell.left); set(slot, 'margin-top', cell.top);
                    set(slot, 'hexpand', cell.xExpand); set(slot, 'vexpand', cell.yExpand);
                    set(slot, 'visible', cell.visible);
                  };
                },
              });
            } else {
              // The `@for` boxes of a Flex take its axis and gap, alone or beside other children, so their rows follow
              // the Flex (a column of rows is not a row of rows, which would be as wide as all the rows together).
              const repeated = nodes.filter(node => repeats.has(node));
              mountFlex(attributes, nodes, scope, {
                ...state,
                orientation: axis => {
                  state.orientation(axis);
                  for (const box of repeated) set(box, 'orientation', axis);
                },
                append: node => addChild(actor, node),
                separator: () => new Gtk.Box({ visible: false, [propertyName('can-target', api)]: false,
                  ...(Gtk.AccessibleRole ? { [propertyName('accessible-role', api)]: Gtk.AccessibleRole.PRESENTATION } : {}) }),
                place(node, axis, size, expand, visible) {
                  set(node, 'width-request', axis === 0 ? size : 0);
                  set(node, 'height-request', axis === 1 ? size : 0);
                  set(node, 'hexpand', axis === 0 && expand);
                  set(node, 'vexpand', axis === 1 && expand);
                  set(node, 'visible', visible);
                },
                spacing: size => {
                  set(actor, 'spacing', size);
                  for (const box of repeated) set(box, 'spacing', size);
                },
                homogeneous: enabled => set(actor, 'homogeneous', enabled),
              });
            }
          } else {
            if (!actor.attach) throw new Error('This GTK Grid widget does not support child placement.');
            nodes.forEach((node, index) => actor.attach!(node, index % gridColumns, Math.floor(index / gridColumns), 1, 1));
          }
        } else if (isVirtualView) {
          const rows = child && virtualRows.get(child);
          if (!rows) throw new Error(`${name} shows the rows of one "@for (...; virtual)" and nothing else.`);
          rows.show(actor, attributes.selected, scope);
          children.set(actor, [child]);
        } else if (child && (name === 'GtkBox' || name === 'Sidebar')) {
          // The box lays out the content of its blocks itself, with its own orientation and spacing.
          fill(child, (current, next) => { syncRepeatChildren(actor, current, next); });
          children.set(actor, [child]);
        } else if (child && places) {
          fill(child, (current, next) => syncPlaces(actor, places, (node) => slots.get(node) ?? '', current, next));
          children.set(actor, [child]);
        } else if (child) {
          addChild(actor, child);
          children.set(actor, [child]);
        } else {
          children.set(actor, []);
        }
        return actor;
      } catch (error) {
        disposeWidget(actor);
        throw error;
      }
    },
    text(value) {
      let text = isGtplBinding(value) ? value.get() : value;
      const actor = new Gtk.Label({ label: text });
      const scope = new ResourceScope();
      own(actor, scope);
      // Labels are not user-editable: skip the native call (and the relayout) for equal text.
      if (isGtplBinding(value)) {
        scope.add(effect(() => {
          const next = value.get();
          if (next === text) return;
          text = next;
          setProperty(actor, 'label', next, options.api ?? 'gjs');
        }));
      }
      children.set(actor, []);
      return actor;
    },
    fragment(nodes) {
      const box = makeBox(Gtk, options);
      const added: GtkActor[] = [];
      own(box, new ResourceScope());
      try {
        for (const node of nodes) { addChild(box, node); added.push(node); }
        children.set(box, added);
        fragments.add(box);
        structural.add(box);
        return box;
      } catch (error) {
        children.set(box, added);
        disposeWidget(box);
        throw error;
      }
    },
    repeat(state: GtplBinding<GtplRepeatState<GtkActor>>) {
      const box = makeBox(Gtk, options);
      repeats.add(box);
      structural.add(box);
      const scope = new ResourceScope();
      own(box, scope);
      let previousItems: GtplRepeatItem<GtkActor>[] = [];
      let previousEmpty: GtkActor | undefined;
      let mountedChildren: GtkActor[] = [];
      try {
        scope.add(effect(() => {
          const nextState = state.get();

          const created: GtkActor[] = [];
          try {
            const oldByKey = new Map(previousItems.map((item) => [item.key, item]));
            const nextItems = nextState.items.map((item) => {
              const previous = oldByKey.get(item.key);
              if (previous) {
                oldByKey.delete(item.key);
                previous.update?.(item.value, item.index, nextState.items.length);
                if (!previous.node) throw new Error('A retained GTPL @for item has no rendered node.');
                return { ...item, node: previous.node, ...(previous.update ? { update: previous.update } : {}) };
              }
              const node = item.node ?? item.render?.();
              if (!node) throw new Error('A new GTPL @for item has no render function.');
              created.push(node);
              return { ...item, node };
            });

            const nextChildren = nextItems.length
              ? nextItems.map((item) => item.node!)
              : nextState.empty ? [nextState.empty] : [];
            const unchanged = previousItems.length === nextItems.length
              && previousItems.every((item, index) => item.node === nextItems[index]?.node);
            if (!unchanged || previousEmpty !== nextState.empty) {
              mountedChildren = replaceContent(box, mountedChildren, nextChildren);
              for (const previous of oldByKey.values()) if (previous.node) disposeWidget(previous.node);
              if (previousEmpty && previousEmpty !== nextState.empty) disposeWidget(previousEmpty);
            }

            children.set(box, nextChildren);
            previousItems = nextItems;
            previousEmpty = nextState.empty;
          } catch (error) {
            for (const previous of previousItems) {
              const item = nextState.items.find((candidate) => Object.is(candidate.key, previous.key));
              if (item) previous.update?.(previous.value, previous.index, previousItems.length);
            }
            const nextChildren = [
              ...previousItems.map((item) => item.node).filter((node): node is GtkActor => !!node),
              ...(previousEmpty ? [previousEmpty] : []),
              ...created,
            ];
            children.set(box, [...new Set(nextChildren)].filter((child) => !disposed.has(child)));
            for (const child of created) disposeWidget(child);
            if (nextState.empty && nextState.empty !== previousEmpty) disposeWidget(nextState.empty);
            throw error;
          }
        }));
        return box;
      } catch (error) {
        disposeWidget(box);
        throw error;
      }
    },
    virtualRepeat(state: GtplBinding<GtplRepeatState<GtkActor>>) {
      if (!Gtk.ListView || !Gtk.NoSelection || !Gtk.SignalListItemFactory || !Gtk.StringList) {
        throw new Error('@for (...; virtual) requires Gtk.ListView, Gtk.NoSelection, Gtk.SignalListItemFactory and Gtk.StringList.');
      }
      const call = (target: unknown, name: string, ...args: unknown[]): unknown => {
        const object = target as Record<string, (...values: unknown[]) => unknown>;
        const method = object[name] ?? object[name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())];
        if (typeof method !== 'function') throw new Error(`GTK object has no ${name}() method.`);
        return method.apply(target, args);
      };
      const scrolled = new Gtk.ScrolledWindow({ vexpand: true, hexpand: true });
      const scope = new ResourceScope();
      own(scrolled, scope);
      children.set(scrolled, []);
      const model = Gtk.StringList.new([]);
      const factory = new Gtk.SignalListItemFactory();
      const list = new Gtk.ListView({ model: new Gtk.NoSelection({ model }), factory });
      let items: readonly GtplRepeatItem<GtkActor>[] = [];
      let empty: GtkActor | undefined;
      const rows = new Map<unknown, GtkActor>();
      let changed = (): void => {};
      let handedOver = false;
      /** Without `@empty`, the block gives an empty fragment. */
      const dropEmpty = (node: GtkActor | undefined): void => {
        if (!node) return;
        const written = !fragments.has(node) || children.get(node)?.length;
        disposeWidget(node, false);
        if (written) throw new Error('A GtkListView or a GtkGridView has no place for "@empty".');
      };
      // Rows are created when GTK shows a list item and destroyed when it scrolls away.
      const unbind = (listItem: unknown): void => {
        const row = rows.get(listItem);
        if (!row) return;
        rows.delete(listItem);
        call(listItem, 'set_child', null);
        disposeWidget(row, false);
      };
      const bind = (listItem: unknown): void => {
        unbind(listItem);
        const item = items[call(listItem, 'get_position') as number];
        const row = item?.render?.() ?? item?.node;
        if (!row) return;
        rows.set(listItem, row);
        call(listItem, 'set_child', row);
      };
      scope.add(connectSignal(factory, 'bind', (_factory, listItem) => bind(listItem)));
      scope.add(connectSignal(factory, 'unbind', (_factory, listItem) => unbind(listItem)));
      scope.add(() => { for (const listItem of [...rows.keys()]) unbind(listItem); });
      scope.add(() => { if (empty) disposeWidget(empty, false); });
      call(scrolled, 'set_child', list);
      let showingList = true;
      virtualRows.set(scrolled, {
        show(view, selected, viewScope) {
          handedOver = true;
          dropEmpty(empty);
          empty = undefined;
          call(scrolled, 'set_child', null);
          call(list, 'set_model', null);
          call(list, 'set_factory', null);
          if (selected === undefined) call(view, 'set_model', new Gtk.NoSelection!({ model }));
          else {
            if (!Gtk.SingleSelection) throw new Error('[selected] requires Gtk.SingleSelection.');
            const selection = new Gtk.SingleSelection({ autoselect: false, [propertyName('can-unselect', options.api)]: true, model });
            call(view, 'set_model', selection);
            let index = -1;
            changed = () => {
              const shown = index >= 0 && index < items.length;
              call(selection, 'set_selected', shown ? index : 0xffffffff);
              if (shown) scrollTo(view, () => index);
            };
            if (isGtplBinding(selected)) viewScope.add(effect(() => { index = Number(selected.get()); changed(); }));
            else { index = Number(selected); changed(); }
          }
          call(view, 'set_factory', factory);
          // The view lets its rows go now: later, the garbage collector would call the factory from its sweep.
          viewScope.add(() => { call(view, 'set_model', null); call(view, 'set_factory', null); });
        },
      });
      // A view scrolls only once it has a size: wait for it, one waiting callback at a time.
      let waiting = false;
      const scrollTo = (view: GtkActor, position: () => number): void => {
        if (waiting) return;
        waiting = true;
        call(view, 'add_tick_callback', () => {
          if (disposed.has(view)) return waiting = false;
          if (!(call(view, 'get_height') as number)) return true;
          waiting = false;
          if (position() >= 0 && position() < items.length) call(view, 'scroll_to', position(), 0, null);
          return false;
        });
      };
      try {
        scope.add(effect(() => {
          const next = state.get();
          // Splice only the changed middle range: GTK rebinds just the visible rows in it.
          let prefix = 0;
          const max = Math.min(items.length, next.items.length);
          while (prefix < max && sameRow(items[prefix]!, next.items[prefix]!)) prefix++;
          let suffix = 0;
          while (suffix < max - prefix
            && sameRow(items[items.length - 1 - suffix]!, next.items[next.items.length - 1 - suffix]!)) suffix++;
          const removed = items.length - prefix - suffix;
          const added = next.items.length - prefix - suffix;
          items = next.items;
          if (removed > 0 || added > 0) {
            call(model, 'splice', prefix, removed, new Array<string>(added).fill(''));
            changed();
          }
          if (handedOver) {
            dropEmpty(next.empty);
            return;
          }
          const wantList = next.items.length > 0 || !next.empty;
          if (!wantList && next.empty !== empty) {
            if (empty) disposeWidget(empty, false);
            empty = next.empty;
          }
          if (wantList !== showingList || (!wantList && next.empty)) {
            call(scrolled, 'set_child', wantList ? list : empty ?? null);
            showingList = wantList;
          }
          if (wantList && empty) {
            disposeWidget(empty, false);
            empty = undefined;
          }
        }));
        return scrolled;
      } catch (error) {
        disposeWidget(scrolled);
        throw error;
      }
    },
    conditional(condition, render, fallback) {
      return makeDynamicBox((box, scope) => {
        let current: GtkActor | undefined;
        scope.add(effect(() => {
          const value = condition.get();
          const next = value ? render(value) : fallback();
          if (next === current) return;
          try {
            replaceContent(box, current ? [current] : [], [next]);
            if (current) disposeWidget(current);
            children.set(box, [next]);
            current = next;
          } catch (error) {
            children.set(box, [current, next].filter((child): child is GtkActor => !!child && !disposed.has(child)));
            if (next !== current) disposeWidget(next);
            throw error;
          }
        }));
      });
    },
    switch(value, cases, renderDefault) {
      return makeDynamicBox((box, scope) => {
        let current: GtkActor | undefined;
        scope.add(effect(() => {
          const selected = cases.find((branch) => branch.values.some((candidate) => Object.is(candidate, value.get())));
          const next = selected?.render() ?? renderDefault?.() ?? makeBox(Gtk, options);
          if (next === current) return;
          try {
            replaceContent(box, current ? [current] : [], [next]);
            if (current) disposeWidget(current);
            children.set(box, [next]);
            current = next;
          } catch (error) {
            children.set(box, [current, next].filter((child): child is GtkActor => !!child && !disposed.has(child)));
            if (next !== current) disposeWidget(next);
            throw error;
          }
        }));
      });
    },
    destroy: disposeWidget,
  };
}
