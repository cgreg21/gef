import { configureFlow, flexAttributes, type FlexState, FlexWeights, mountFlex, mountWeightedFlex, wrappingFlex } from '../native-flex.js';
import { syncAppendedChildren, syncIndexedChildren } from '../repeat-children.js';
import { isGtplBinding, type GtplBinding, type GtplRenderHost, type GtplRepeatItem, type GtplRepeatState } from '../../rendering/gtpl-runtime.js';
import { effect } from '../../reactivity/signal.js';
import { ResourceScope } from '../../resources/resource-scope.js';
import { connectStCairoDraw, type StCairoDrawingArea } from '../../platform/cairo.js';
import { mountDrawing } from '../drawing.js';
import { autofocus, scrollIntoView } from './st-reveal.js';
import { classNames, eventSignal, mergeStyleDeclarations, styleDeclarations, styleText } from '../gtpl-bindings.js';

export interface StActor {
  add_child?(child: StActor): void;
  insert_child_at_index?(child: StActor, index: number): void;
  set_child_at_index?(child: StActor, index: number): void;
  insertChildAtIndex?(child: StActor, index: number): void;
  setChildAtIndex?(child: StActor, index: number): void;
  remove_child?(child: StActor): void;
  set_child?(child: StActor | null): void;
  set_property(name: string, value: unknown): void;
  set_style?(style: string): void;
  add_style_pseudo_class?(name: string): void;
  remove_style_pseudo_class?(name: string): void;
  get_property?(name: string): unknown;
  get_layout_manager?(): { set_homogeneous?(value: boolean): void };
  connect(signal: string, callback: (actor: StActor, ...args: unknown[]) => unknown): number;
  disconnect(id: number): void;
  needs_expand?(axis: number): boolean;
  destroy(): void;
}

export type StWidgetConstructor = new (properties?: Record<string, unknown>) => StActor;

export interface StNamespace {
  readonly BoxLayout: StWidgetConstructor;
  readonly Label: StWidgetConstructor;
  readonly Icon: StWidgetConstructor;
  readonly Button: StWidgetConstructor;
  readonly Bin: StWidgetConstructor;
  readonly Widget: StWidgetConstructor;
  readonly DrawingArea?: StWidgetConstructor;
  readonly Entry?: StWidgetConstructor;
  readonly PasswordEntry?: StWidgetConstructor;
  readonly ScrollView?: StWidgetConstructor;
  readonly Viewport?: StWidgetConstructor;
  readonly Frame?: StWidgetConstructor;
  readonly Switch?: StWidgetConstructor;
  readonly Slider?: StWidgetConstructor;
  readonly Spinner?: StWidgetConstructor;
  readonly ProgressBar?: StWidgetConstructor;
  readonly CheckBox?: StWidgetConstructor;
  readonly ComboBox?: StWidgetConstructor;
}

export interface StPopupMenu {
  readonly actor: StActor;
  addMenuItem(item: StActor): void;
  removeAll?(): void;
  open(options?: { animate?: boolean }): void;
  close(options?: { animate?: boolean }): void;
}

export interface StPopupMenuManager {
  addMenu(menu: StPopupMenu): void;
  removeMenu?(menu: StPopupMenu): void;
}

export interface StPopupMenuNamespace {
  readonly PopupMenu: new (source: StActor, alignment: number, side: number) => StPopupMenu;
  readonly PopupMenuItem: new (label: string) => StActor;
  readonly PopupMenuManager: new (source: StActor) => StPopupMenuManager;
  readonly uiGroup: StActor;
  readonly sideTop: number;
}

export interface StClutterNamespace {
  readonly Text: StWidgetConstructor;
  readonly GridLayout?: new (properties?: { column_homogeneous: boolean; row_homogeneous: boolean }) => {
    attach(node: StActor, column: number, row: number, width: number, height: number): void;
    get_child_meta(parent: StActor, child: StActor): { left_attach: number; top_attach: number; width: number; height: number };
    set_orientation(axis: number): void;
  };
  readonly FlowLayout?: new (properties: { orientation: number }) => {
    set_orientation(axis: number): void;
    set_row_spacing(gap: number): void;
    set_column_spacing(gap: number): void;
    set_homogeneous(equal: boolean): void;
  };
}

export interface StRenderHostOptions {
  readonly components?: Readonly<Record<string, StWidgetConstructor>>;
  readonly popupMenu?: StPopupMenuNamespace;
  readonly clutter?: StClutterNamespace;
  /** Optional Clutter.Orientation value for fragment and repeat containers. */
  readonly fragmentOrientation?: unknown;
}

function syncRepeatChildren(actor: StActor, current: StActor[], next: StActor[]): StActor[] {
  const insert = actor.insert_child_at_index ?? actor.insertChildAtIndex;
  const reorder = actor.set_child_at_index ?? actor.setChildAtIndex;
  const remove = actor.remove_child?.bind(actor);
  const removalError = 'This St container cannot remove child actors.';
  if (!insert || !reorder) {
    syncAppendedChildren(current, next, {
      append: actor.add_child?.bind(actor), remove, removalError,
      appendError: 'This St container cannot contain child actors.',
    });
    return next;
  }
  syncIndexedChildren(current, next, {
    insert: (child, _previous, index) => insert.call(actor, child, index),
    move: (child, _previous, index) => reorder.call(actor, child, index),
    remove, removalError,
  });
  return next;
}

function twoWayProperty(event: string): string | undefined {
  return event.endsWith('Change') && event.length > 6 ? event.slice(0, -6) : undefined;
}

function notifySignal(property: string): string {
  return `notify::${property.replace(/([A-Z])/g, '-$1').replace(/_/g, '-').toLowerCase()}`;
}

function booleanValue(attribute: string, value: unknown): boolean {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new Error(`${attribute} must be "true" or "false".`);
}

function alignValue(value: unknown): number {
  const alignments: Record<string, number> = { fill: 0, start: 1, center: 2, end: 3 };
  if (typeof value !== 'string' || !(value in alignments)) {
    throw new Error('Flex align must be "fill", "start", "center" or "end".');
  }
  const alignment = alignments[value];
  if (alignment === undefined) throw new Error('Invalid Flex alignment.');
  return alignment;
}

/** `[lineWrap]`, `ellipsize="end"`…: St keeps them on the Clutter.Text inside a label or an entry. */
const TEXT_PROPERTIES = new Set(['ellipsize', 'line_wrap', 'line_wrap_mode', 'line_alignment', 'single_line_mode', 'text_y_align']);

function ellipsizeValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const mode = ['none', 'start', 'middle', 'end'].indexOf(value);
  if (mode < 0) throw new Error('ellipsize must be "none", "start", "middle" or "end".');
  return mode;
}

function setFlexHomogeneous(actor: StActor, value: boolean): void {
  const layout = actor.get_layout_manager?.();
  if (!layout?.set_homogeneous) throw new Error('This St Flex widget does not support homogeneous sizing.');
  layout.set_homogeneous(value);
}

function readProperty(actor: StActor, property: string): unknown {
  const target = actor as unknown as Record<string, unknown>;
  if (property in target) return target[property];
  const name = propertyName(property);
  return target[name] ?? actor.get_property?.(name);
}

function propertyName(name: string): string {
  if (name === 'class' || name === 'className') return 'style_class';
  return name
    .replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())
    .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
    .replace(/^_/, '');
}

/** `set_property` cannot pass a null object (a GIcon, a child) in GJS: the property accessor can. */
function setActorProperty(actor: StActor, property: string, value: unknown): void {
  if ((value === null || value === undefined) && property in actor) (actor as unknown as Record<string, unknown>)[property] = null;
  else actor.set_property(property, value);
}

function appendChildren(parent: StActor, children: readonly StActor[]): void {
  if (typeof parent.set_child === 'function') {
    if (children.length > 1) throw new Error('This St container accepts only one child.');
    // Without template children, keep a child given through a [child] binding.
    const [child] = children;
    if (child) parent.set_child(child);
    return;
  }
  if (typeof parent.add_child !== 'function' && children.length > 0) {
    throw new Error('This St widget cannot contain child actors.');
  }
  for (const child of children) parent.add_child?.(child);
}

/** Creates a native GNOME Shell 51 St host without importing GI modules itself. */
export function createStRenderHost(
  St: StNamespace,
  options: StRenderHostOptions = {},
): GtplRenderHost<StActor> {
  const constructors: Readonly<Record<string, StWidgetConstructor>> = {
    StBox: St.BoxLayout,
    StBoxLayout: St.BoxLayout,
    Flex: St.BoxLayout,
    Grid: St.BoxLayout,
    HeaderBar: St.BoxLayout,
    Sidebar: St.BoxLayout,
    StLabel: St.Label,
    StIcon: St.Icon,
    StButton: St.Button,
    StBin: St.Bin,
    StWidget: St.Widget,
    ...(St.DrawingArea ? { StDrawingArea: St.DrawingArea } : {}),
    ...(St.Entry ? { StEntry: St.Entry } : {}),
    ...(St.PasswordEntry ? { StPasswordEntry: St.PasswordEntry } : {}),
    ...(St.ScrollView ? { StScrollView: St.ScrollView } : {}),
    ...(St.Viewport ? { StViewport: St.Viewport } : {}),
    ...(St.Frame ? { StFrame: St.Frame } : {}),
    ...(St.Switch ? { StSwitch: St.Switch } : {}),
    ...(St.Slider ? { StSlider: St.Slider } : {}),
    ...(St.Spinner ? { StSpinner: St.Spinner } : {}),
    ...(St.ProgressBar ? { StProgressBar: St.ProgressBar } : {}),
    ...(St.CheckBox ? { StCheckBox: St.CheckBox } : {}),
    ...(St.ComboBox ? { StComboBox: St.ComboBox } : {}),
    ...options.components,
  };
  const destroyed = new WeakSet<StActor>();
  const actorResources = new WeakMap<StActor, ResourceScope>();
  const fragmentChildren = new WeakMap<StActor, readonly StActor[]>();
  /** The boxes of `@for`: a plain StWidget takes their rows, to place them by its own layout manager. */
  const repeatRows = new WeakMap<StActor, (container: StActor) => void>();
  /**
   * The boxes that stand in for the content of an `@if`, a `@switch`, an `@for` or a fragment: their content is laid
   * out as if it were in the parent Flex itself, so they take its direction, now and when it changes.
   */
  const axisFollowers = new WeakMap<StActor, (axis: number) => void>();
  const followAxis = (node: StActor, axis: number | undefined): void => {
    if (axis !== undefined) axisFollowers.get(node)?.(axis);
  };
  const growth = new FlexWeights<StActor>();
  // St takes a single inline stylesheet. Keep component styles, host bindings
  // and the layout's reserved spacing declaration when any one of them changes.
  type Layer = 'element' | 'host' | 'layout';
  type Styles = Partial<Record<Layer, Map<string, string>>> & { css?: string };
  const styles = new WeakMap<StActor, Styles>();
  const applyStyle = (actor: StActor, layer: Layer, values: Map<string, string>): void => {
    const state = styles.get(actor) ?? {};
    state[layer] = values;
    const css = styleText(new Map([...(state.element ?? []), ...(state.host ?? []), ...(state.layout ?? [])]));
    if (/[{}]/.test(css)) throw new Error('GTPL style must contain CSS declarations only (without braces).');
    if (!actor.set_style) throw new Error('This St widget does not support inline styles.');
    if (css !== state.css) actor.set_style(css);
    state.css = css;
    styles.set(actor, state);
  };
  const setSpacing = (actor: StActor, gap: number): void => applyStyle(actor, 'layout', new Map([['spacing', `${gap}px`]]));
  const destroyActor = (actor: StActor): void => {
    if (destroyed.has(actor)) return;
    destroyed.add(actor);
    actor.destroy();
  };

  const makeContainer = (children: readonly StActor[]): StActor => {
    const properties = options.fragmentOrientation === undefined
      ? {}
      : { orientation: options.fragmentOrientation };
    const actor = new St.BoxLayout(properties);
    actor.connect('destroy', () => destroyed.add(actor));
    try {
      appendChildren(actor, children);
      return actor;
    } catch (error) {
      for (const child of children) destroyActor(child);
      destroyActor(actor);
      throw error;
    }
  };

  const makeFragment = (children: readonly StActor[]): StActor => {
    const actor = makeContainer(children);
    fragmentChildren.set(actor, children);
    axisFollowers.set(actor, axis => {
      actor.set_property('orientation', axis);
      for (const child of children) followAxis(child, axis);
    });
    return actor;
  };

  /** Takes the children of a fragment out of its box, so that another container can hold them. */
  const unwrapFragment = (fragment: StActor, children: readonly StActor[]): void => {
    for (const child of children) fragment.remove_child?.(child);
    fragmentChildren.delete(fragment);
    destroyActor(fragment);
  };

  /** The box of an `@if` or a `@switch`: it holds the content given by `select`, which is replaced when it changes. */
  const makeBranch = (select: () => StActor): StActor => {
    const actor = new St.Bin({});
    // The boxes of the Shell host (shell-host.ts) are box layouts that already follow their content.
    const followsContent = (actor as unknown) instanceof St.BoxLayout;
    const resources = new ResourceScope();
    let current: StActor | undefined;
    let axis: number | undefined;
    axisFollowers.set(actor, value => { axis = value; if (current) followAxis(current, axis); });
    actor.connect('destroy', () => {
      destroyed.add(actor);
      resources.dispose();
    });
    try {
      resources.add(effect(() => {
        const next = select();
        if (next === current) return;
        if (!actor.set_child) {
          destroyActor(next);
          throw new Error('This St container cannot set child actors.');
        }
        let detached = false;
        try {
          if (current) {
            actor.set_child(null);
            detached = true;
          }
          actor.set_child(next);
        } catch (error) {
          destroyActor(next);
          if (detached && current) actor.set_child(current);
          throw error;
        }
        if (current) destroyActor(current);
        current = next;
        followAxis(next, axis);
        // A branch that shows nothing takes no room, and no gap of its parent either.
        if (!followsContent) actor.set_property('visible', fragmentChildren.get(next)?.length !== 0);
      }));
      return actor;
    } catch (error) {
      destroyActor(actor);
      throw error;
    }
  };

  return {
    setProperty: (actor, property, value) => actor.set_property(propertyName(property), value),
    setHostAttributes(actor, attributes) {
      if ('grow' in attributes) growth.set(actor, attributes.grow);
      const scope = actorResources.get(actor);
      if (!scope) throw new Error('Component host attributes require a single managed GNOME Shell root actor.');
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
        for (const name of activeClasses) if (!nextClasses.has(name)) actor.set_property('style_class', classNames(readProperty(actor, 'style-class') ?? '').filter((item) => item !== name).join(' '));
        for (const name of nextClasses) if (!activeClasses.has(name)) {
          const current = classNames(readProperty(actor, 'style-class') ?? '');
          if (!current.includes(name)) current.push(name);
          actor.set_property('style_class', current.join(' '));
        }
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
        if (!actor.set_style) throw new Error('This GNOME Shell component root does not support inline styles.');
        const syncStyle = (): void => {
          const declarations = styleDeclarations(isGtplBinding(styleValue) ? styleValue.get() : styleValue);
          mergeStyleDeclarations(declarations, isGtplBinding(styleBindingValue) ? styleBindingValue.get() : styleBindingValue);
          for (const item of styleBindings) {
            const value = item.binding.get();
            if (value === null || value === undefined) declarations.delete(item.name);
            else declarations.set(item.name, `${value}${item.unit ?? ''}`);
          }
          applyStyle(actor, 'host', declarations);
        };
        const hasReactiveStyle = [styleValue, styleBindingValue, ...styleBindings.map((item) => item.binding)]
          .some(isGtplBinding);
        if (hasReactiveStyle) scope.add(effect(syncStyle));
        else syncStyle();
      }
    },
    listen: (actor, event, handler) => {
      const id = actor.connect(event, (_source, ...args) => handler(...args));
      return () => actor.disconnect(id);
    },
    onDestroy: (actor, callback) => {
      // A component may use a fragment as its lifecycle root. Keep that root intact.
      fragmentChildren.delete(actor);
      repeatRows.delete(actor);
      actor.connect('destroy', () => {
        destroyed.add(actor);
        callback();
      });
    },
    element(name, attributes, children) {
      const wrap = name === 'Flex' && wrappingFlex(attributes);
      const nested = (name === 'Grid' || name === 'Flex') && children ? fragmentChildren.get(children) : undefined;
      const items = name === 'Grid' || name === 'Flex' ? nested ?? (children ? [children] : []) : undefined;
      const weighted = name === 'Flex' && items && growth.uses(items, attributes, wrap);
      const GridLayout = options.clutter?.GridLayout;
      if (weighted && !GridLayout) throw new Error('Weighted Flex requires Clutter.GridLayout. Pass { clutter: Clutter } to createStRenderHost.');
      const FlowLayout = options.clutter?.FlowLayout;
      if (wrap && !FlowLayout) throw new Error('Wrapping Flex requires Clutter.FlowLayout. Pass { clutter: Clutter } to createStRenderHost.');
      const Constructor = wrap || weighted ? St.Widget : name === 'StSelect' ? St.Button : name === 'StTextArea' ? St.ScrollView : constructors[name];
      if (!Constructor) throw new Error(`Unknown GNOME Shell component "${name}". Register a St widget constructor.`);
      const properties: Record<string, unknown> = {};
      const events: Array<[string, (...args: unknown[]) => unknown]> = [];
      const bindings: Array<[string, GtplBinding<unknown>]> = [];
      /** Properties of the Clutter.Text of a label or an entry. */
      const textProperties: Array<[string, unknown]> = [];
      let styleValue: unknown;
      let refValue: unknown;
      let styleBindingValue: unknown;
      const classes: string[] = [];
      const classBindings: Array<{ name?: string; binding: GtplBinding<unknown> }> = [];
      const styleBindings: Array<{ name: string; unit?: string | undefined; binding: GtplBinding<unknown> }> = [];
      const states: Array<[string, unknown]> = [];
      let gridColumns = 2;
      let gridGap = 0;
      const selectOptions = name === 'StSelect' ? attributes.options : undefined;
      const selectValue = name === 'StSelect' ? attributes.value : undefined;
      const selectChange = name === 'StSelect' ? attributes.valueChange : undefined;
      const textValue = name === 'StTextArea' ? attributes.text : undefined;
      const textChange = name === 'StTextArea' ? attributes.textChange : undefined;
      const passwordValue = name === 'StPasswordEntry' ? attributes.text : undefined;
      const passwordChange = name === 'StPasswordEntry' ? attributes.textChange : undefined;
      for (const [attribute, value] of Object.entries(attributes)) {
        if (attribute === 'grow') continue;
        // `[ref]` is called with the finished actor, as the Shell host does; it is not a property.
        if (attribute === 'ref') { refValue = value; continue; }
        if (attribute === 'autofocus' || attribute === 'scrollIntoView') continue;
        if (name === 'Flex' && attribute === 'wrap') continue;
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
        if (attribute.startsWith('state.')) { states.push([attribute.slice(6), value]); continue; }
        if (attribute.startsWith('style.')) {
          const parts = attribute.slice(6).split('.');
          const unit = parts.length > 1 ? parts.pop() : undefined;
          const name = (parts[0] ?? '').replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
          if (!name) throw new Error('GTPL style binding requires a CSS property name.');
          if (isGtplBinding(value)) styleBindings.push({ name, unit, binding: value });
          else if (value !== null && value !== undefined) styleBindings.push({ name, unit, binding: { kind: 'binding', get: () => value } });
          continue;
        }
        if (name === 'StSelect' && ['options', 'value', 'valueChange'].includes(attribute)) continue;
        if (name === 'StTextArea' && ['text', 'textChange'].includes(attribute)) continue;
        if (name === 'StPasswordEntry' && ['text', 'textChange'].includes(attribute)) continue;
        if (name === 'Grid' && attribute === 'columns') {
          gridColumns = typeof value === 'number' ? value : Number(value);
          if (!Number.isInteger(gridColumns) || gridColumns < 1) throw new Error('Grid columns must be a positive integer.');
          continue;
        }
        if (name === 'Grid' && attribute === 'gap') {
          gridGap = typeof value === 'number' ? value : Number(value);
          if (!Number.isFinite(gridGap) || gridGap < 0) throw new Error('Grid gap must be a non-negative number.');
          continue;
        }
        if (name === 'Flex' && flexAttributes.has(attribute)) continue;
        if (name === 'Flex' && attribute === 'align') {
          for (const property of ['x_align', 'y_align']) {
            if (isGtplBinding(value)) bindings.push([property, {
              kind: 'binding', get: () => alignValue(value.get()),
            } satisfies GtplBinding<unknown>]);
            else properties[property] = alignValue(value);
          }
          continue;
        }
        if (attribute === 'expand') {
          for (const property of ['x_expand', 'y_expand']) {
            if (isGtplBinding(value)) bindings.push([property, {
              kind: 'binding', get: () => booleanValue('expand', value.get()),
            } satisfies GtplBinding<unknown>]);
            else properties[property] = booleanValue('expand', value);
          }
          continue;
        }
        if (name === 'StDrawingArea' && attribute === 'draw') continue;
        if ((name === 'StLabel' || name === 'StEntry') && TEXT_PROPERTIES.has(propertyName(attribute))) {
          textProperties.push([propertyName(attribute), value]);
          continue;
        }
        if (isGtplBinding(value)) bindings.push([propertyName(attribute), value]);
        else if (typeof value === 'function') events.push([attribute, value as (...args: unknown[]) => unknown]);
        else properties[propertyName(attribute)] = value;
      }

      const flow = wrap && FlowLayout ? new FlowLayout({ orientation: 0 }) : undefined;
      const grid = weighted && GridLayout ? new GridLayout() : undefined;
      if (grid || flow) properties.layout_manager = grid ?? flow;
      else if (name === 'Flex') properties.orientation ??= 0;
      if (name === 'Grid') properties.orientation = 1;
      if (name === 'HeaderBar') properties.orientation ??= 0;
      if (name === 'Sidebar') properties.orientation ??= 1;
      if (name === 'StSelect' && !options.popupMenu) throw new Error('StSelect requires GNOME Shell PopupMenu and Main.uiGroup dependencies.');
      if (name === 'StTextArea' && (!St.ScrollView || !St.Viewport || !options.clutter?.Text)) {
        throw new Error('StTextArea requires St.ScrollView, St.Viewport and Clutter.Text for native multiline editing.');
      }
      const actor = new Constructor(properties);
      const resources = new ResourceScope();
      actorResources.set(actor, resources);
      actor.connect('destroy', () => { destroyed.add(actor); resources.dispose(); });
      try {
        if ('grow' in attributes) growth.set(actor, attributes.grow);
        if (styleValue !== undefined || styleBindingValue !== undefined || styleBindings.length) {
          if (!actor.set_style) throw new Error('This St widget does not support inline styles.');
          const syncStyle = (): void => {
            const declarations = styleDeclarations(isGtplBinding(styleValue) ? styleValue.get() : styleValue);
            const boundStyles = isGtplBinding(styleBindingValue) ? styleBindingValue.get() : styleBindingValue;
            mergeStyleDeclarations(declarations, boundStyles);
            for (const item of styleBindings) {
              const value = item.binding.get();
              if (value === null || value === undefined) declarations.delete(item.name);
              else declarations.set(item.name, `${value}${item.unit ?? ''}`);
            }
            applyStyle(actor, 'element', declarations);
          };
          const hasReactiveStyle = Object.entries(attributes).some(([name, value]) =>
            (name === 'style' || name === 'styleBinding' || name.startsWith('style.')) && isGtplBinding(value));
          if (hasReactiveStyle) resources.add(effect(syncStyle));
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
          for (const name of activeClasses) if (!nextClasses.has(name)) actor.set_property('style_class', classNames(readProperty(actor, 'style-class') ?? '').filter((item) => item !== name).join(' '));
          for (const name of nextClasses) if (!activeClasses.has(name)) {
            const current = classNames(readProperty(actor, 'style-class') ?? '');
            if (!current.includes(name)) current.push(name);
            actor.set_property('style_class', current.join(' '));
          }
          const previousClasses = activeClasses;
          activeClasses = nextClasses;
          nextClasses = previousClasses;
        };
        if (classBindings.length > 0) resources.add(effect(syncClasses));
        else syncClasses();
        if (name === 'StPasswordEntry') {
          const textActor = (actor as StActor & { get_clutter_text?: () => StActor }).get_clutter_text?.()
            ?? readProperty(actor, 'clutter-text') as StActor | undefined;
          if (!textActor) throw new Error('StPasswordEntry requires its native Clutter.Text actor.');
          let updating = false;
          const readText = (): string => {
            const value = readProperty(actor, 'text');
            return typeof value === 'string' ? value : '';
          };
          const syncText = (): void => {
            const value = isGtplBinding(passwordValue) ? passwordValue.get() : passwordValue ?? '';
            if (typeof value !== 'string') throw new Error('StPasswordEntry text must be a string.');
            updating = true;
            try { actor.set_property('text', value); }
            finally { updating = false; }
          };
          if (isGtplBinding(passwordValue)) resources.add(effect(syncText));
          else syncText();
          if (typeof passwordChange === 'function') {
            const changed = textActor.connect('text-changed', () => {
              if (!updating) passwordChange(readText());
            });
            resources.add(() => textActor.disconnect(changed));
          }
        }
        if (name === 'StTextArea') {
          if (!actor.set_child) throw new Error('StTextArea requires St.ScrollView child management.');
          const viewport = new St.Viewport!({ x_expand: true, y_expand: true });
          const textActor = new options.clutter!.Text({
            editable: true,
            activatable: false,
            single_line_mode: false,
            line_wrap: true,
            reactive: true,
            text: typeof textValue === 'string' ? textValue : '',
          });
          if (!viewport.add_child) throw new Error('StTextArea requires St.Viewport child management.');
          viewport.add_child(textActor);
          actor.set_child(viewport);
          let updating = false;
          const readText = (): string => {
            const value = readProperty(textActor, 'text');
            return typeof value === 'string' ? value : '';
          };
          const syncText = (): void => {
            const value = isGtplBinding(textValue) ? textValue.get() : textValue ?? '';
            if (typeof value !== 'string') throw new Error('StTextArea text must be a string.');
            updating = true;
            try { textActor.set_property('text', value); }
            finally { updating = false; }
          };
          if (isGtplBinding(textValue)) resources.add(effect(syncText));
          else syncText();
          if (typeof textChange === 'function') {
            const changed = textActor.connect('text-changed', () => {
              if (!updating) textChange(readText());
            });
            resources.add(() => textActor.disconnect(changed));
          }
        }
        if (name === 'StSelect') {
          const popup = options.popupMenu!;
          const menu = new popup.PopupMenu(actor, 0.0, popup.sideTop);
          const manager = new popup.PopupMenuManager(actor);
          if (!actor.add_child || !popup.uiGroup.add_child || !popup.uiGroup.remove_child) {
            throw new Error('StSelect requires St actor child management and Main.uiGroup attachment.');
          }
          popup.uiGroup.add_child(menu.actor);
          manager.addMenu(menu);
          const readOptions = (): string[] => {
            const value = isGtplBinding(selectOptions) ? selectOptions.get() : selectOptions;
            if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new Error('StSelect options must be an array of strings.');
            return value;
          };
          let menuItemCleanups: Array<() => void> = [];
          const syncValue = (): void => {
            const value = isGtplBinding(selectValue) ? selectValue.get() : selectValue;
            actor.set_property('label', typeof value === 'string' ? value : '');
          };
          const rebuildMenu = (): void => {
            for (const cleanup of menuItemCleanups) cleanup();
            menuItemCleanups = [];
            if (!menu.removeAll) throw new Error('The GNOME Shell PopupMenu implementation must support removeAll().');
            menu.removeAll();
            for (const option of readOptions()) {
              const item = new popup.PopupMenuItem(option);
              const id = item.connect('activate', () => {
                actor.set_property('label', option);
                menu.close({ animate: false });
                if (typeof selectChange === 'function') selectChange(option);
              });
              menuItemCleanups.push(() => item.disconnect(id));
              menu.addMenuItem(item);
            }
            syncValue();
          };
          if (isGtplBinding(selectOptions)) resources.add(effect(rebuildMenu));
          else rebuildMenu();
          if (isGtplBinding(selectValue)) resources.add(effect(syncValue));
          const clicked = actor.connect('clicked', () => menu.open());
          resources.add(() => actor.disconnect(clicked));
          resources.add(() => {
            for (const cleanup of menuItemCleanups) cleanup();
            menuItemCleanups = [];
            menu.close({ animate: false });
            manager.removeMenu?.(menu);
            popup.uiGroup.remove_child!(menu.actor);
            menu.actor.destroy();
          });
        }
        for (const [state, value] of states) {
          if (!actor.add_style_pseudo_class || !actor.remove_style_pseudo_class) throw new Error(`${name} has no theme states for "state.${state}".`);
          const write = (active: unknown): void => { if (active) actor.add_style_pseudo_class!(state); else actor.remove_style_pseudo_class!(state); };
          if (isGtplBinding(value)) resources.add(effect(() => write(value.get())));
          else write(value === true || value === 'true');
        }
        if ('autofocus' in attributes) {
          const focused = isGtplBinding(attributes.autofocus) ? attributes.autofocus.get() : attributes.autofocus;
          if (booleanValue('autofocus', focused === '' ? true : focused)) autofocus(actor, resources);
        }
        if ('scrollIntoView' in attributes) {
          const { scrollIntoView: value } = attributes;
          const show = scrollIntoView(actor, resources);
          if (isGtplBinding(value)) resources.add(effect(() => show(Boolean(value.get()))));
          else show(booleanValue('scrollIntoView', value));
        }
        if (name === 'StDrawingArea' && 'draw' in attributes) mountDrawing(attributes.draw, resources, (draw) =>
          connectStCairoDraw(actor as unknown as StCairoDrawingArea, (context, width, height) => draw(context, width, height, actor), resources));
        // Events report the user and the actor, not the value a binding of this element writes.
        let writing = 0;
        for (const [signal, handler] of events) {
          const property = twoWayProperty(signal);
          const id = actor.connect(property ? notifySignal(property) : eventSignal(signal), (_source, ...args) => {
            if (writing > 0) return undefined;
            if (property) return handler(readProperty(actor, property));
            const event = args.length <= 1 ? args[0] : args;
            return handler(event);
          });
          resources.add(() => actor.disconnect(id));
        }
        // An St.Icon has one source: setting its gicon, even to null, replaces its icon name, and the reverse. Here the
        // gicon wins while there is one, and the icon name comes back when the gicon is cleared.
        const icon: Record<string, unknown> = { gicon: properties.gicon, icon_name: properties.icon_name ?? properties['icon-name'] };
        const setBoundProperty = (property: string, value: unknown): void => {
          const key = property.replace(/-/g, '_');
          if (name === 'StIcon' && key in icon) {
            icon[key] = value;
            if (icon.gicon) setActorProperty(actor, 'gicon', icon.gicon);
            else setActorProperty(actor, 'icon-name', icon.icon_name);
          } else setActorProperty(actor, property, value);
        };
        for (const [property, binding] of bindings) {
          let previous: unknown;
          let initialized = false;
          resources.add(effect(() => {
            const value = binding.get();
            if (initialized && Object.is(value, previous)) return;
            initialized = true;
            previous = value;
            writing++;
            try { setBoundProperty(property, value); }
            finally { writing--; }
          }));
        }
        if (textProperties.length > 0) {
          const text = (actor as StActor & { get_clutter_text?: () => StActor }).get_clutter_text?.()
            ?? readProperty(actor, 'clutter-text') as StActor | undefined;
          if (!text) throw new Error(`${name} requires its native Clutter.Text actor.`);
          for (const [property, value] of textProperties) {
            const write = (next: unknown): void => text.set_property(
              // `yAlign` places the label itself; `textYAlign` places its text in a taller label.
              property === 'text_y_align' ? 'y_align' : property, property === 'ellipsize' ? ellipsizeValue(next) : next);
            if (isGtplBinding(value)) resources.add(effect(() => write(value.get())));
            else write(value === 'true' ? true : value === 'false' ? false : value);
          }
        }
        if (items) {
          const nodes = items;
          if (children && nested) unwrapFragment(children, nested);
          if (flow) {
            appendChildren(actor, nodes);
            configureFlow(attributes, resources, (axis, gap, equal) => {
              flow.set_orientation(axis);
              flow.set_row_spacing(gap);
              flow.set_column_spacing(gap);
              flow.set_homogeneous(equal);
            });
          } else if (name === 'Flex') {
            const expansion = ['x_expand', 'y_expand'] as const;
            const state: FlexState<StActor> = {
              visible: node => readProperty(node, 'visible') !== false,
              expands: (node, axis) => node.needs_expand?.(axis) ?? Boolean(readProperty(node, expansion[axis])),
              watch(node, update) {
                for (const prop of ['visible', 'x-expand', 'y-expand']) {
                  const id = node.connect(`notify::${prop}`, update);
                  resources.add(() => { if (!destroyed.has(node)) node.disconnect(id); });
                }
              },
              orientation: axis => {
                if (grid) { grid.set_orientation(axis); return; }
                actor.set_property('orientation', axis);
                for (const node of nodes) followAxis(node, axis);
              },
              inheritExpand(axis, expand) {
                const key = expansion[axis];
                if (!('expand' in attributes || Object.keys(attributes).some(k => propertyName(k) === key))) actor.set_property(key, expand);
              },
            };
            if (grid) {
              mountWeightedFlex(attributes, nodes, growth, resources, {
                ...state,
                attach(node, index) {
                  // A Bin centers non-expanding children. A one-cell homogeneous grid
                  // fills the slot without overwriting the child's expand bindings.
                  const inner = new GridLayout!({ column_homogeneous: true, row_homogeneous: true });
                  const slot = new St.Widget({ layout_manager: inner });
                  inner.attach(node, 0, 0, 1, 1);
                  grid.attach(slot, index * 2, 0, 1, 1);
                  const meta = grid.get_child_meta(actor, slot);
                  // Clutter.GridLayout does not include actor margins in its track
                  // sizes. Give each interior gap its own non-expanding track.
                  const spacer = index ? new St.Widget({ visible: false, reactive: false, can_focus: false }) : undefined;
                  if (spacer) grid.attach(spacer, index * 2 - 1, 0, 1, 1);
                  const spacerMeta = spacer && grid.get_child_meta(actor, spacer);
                  return cell => {
                    const row = cell.axis === 0;
                    meta.left_attach = row ? cell.column + index : 0;
                    meta.top_attach = row ? 0 : cell.row + index;
                    meta.width = cell.columns; meta.height = cell.rows;
                    if (spacer && spacerMeta) {
                      spacerMeta.left_attach = row ? meta.left_attach - 1 : 0;
                      spacerMeta.top_attach = row ? 0 : meta.top_attach - 1;
                      spacer.set_property('width', cell.left); spacer.set_property('height', cell.top);
                      spacer.set_property('visible', cell.visible && (cell.left > 0 || cell.top > 0));
                    }
                    slot.set_property('x_expand', cell.xExpand); slot.set_property('y_expand', cell.yExpand);
                    slot.set_property('visible', cell.visible);
                  };
                },
              });
            } else {
              mountFlex(attributes, nodes, resources, {
                ...state,
                append: node => appendChildren(actor, [node]),
                separator: () => new St.Widget({ visible: false, reactive: false, can_focus: false }),
                place(node, axis, size, expand, visible) {
                  node.set_property('width', axis === 0 ? size : 0);
                  node.set_property('height', axis === 1 ? size : 0);
                  node.set_property('x_expand', axis === 0 && expand);
                  node.set_property('y_expand', axis === 1 && expand);
                  node.set_property('visible', visible);
                },
                spacing: gap => setSpacing(actor, gap),
                homogeneous: enabled => setFlexHomogeneous(actor, enabled),
              });
            }
          } else {
            setSpacing(actor, gridGap);
            for (let index = 0; index < nodes.length; index += gridColumns) {
              const row = new St.BoxLayout({ orientation: 0, style: `spacing: ${gridGap}px;` });
              actor.add_child?.(row);
              appendChildren(row, nodes.slice(index, index + gridColumns));
            }
          }
        } else if (name === 'StWidget' && children && repeatRows.has(children)) {
          repeatRows.get(children)!(actor);
        } else if (name === 'StWidget' && children && fragmentChildren.has(children)) {
          // A plain widget places its children by its layout manager (a stack, for example), so it holds them itself.
          const nodes = fragmentChildren.get(children)!;
          unwrapFragment(children, nodes);
          appendChildren(actor, nodes);
        } else if (name !== 'StTextArea') {
          appendChildren(actor, children ? [children] : []);
        }
        const ref = isGtplBinding(refValue) ? refValue.get() : refValue;
        if (typeof ref === 'function') ref(actor);
        return actor;
      } catch (error) {
        destroyActor(actor);
        throw error;
      }
    },
    text(value) {
      if (!isGtplBinding(value)) {
        const actor = new St.Label({ text: value });
        actor.connect('destroy', () => destroyed.add(actor));
        return actor;
      }
      const actor = new St.Label({ text: value.get() });
      const resources = new ResourceScope();
      actor.connect('destroy', () => { destroyed.add(actor); resources.dispose(); });
      let text = value.get();
      // Labels are not user-editable: skip the native call (and the relayout) for equal text.
      resources.add(effect(() => {
        const next = value.get();
        if (next === text) return;
        text = next;
        actor.set_property('text', next);
      }));
      return actor;
    },
    conditional: (condition, render, fallback) => makeBranch(() => {
      const value = condition.get();
      return value ? render(value) : fallback();
    }),
    switch: (value, cases, renderDefault) => makeBranch(() => {
      const current = value.get();
      const selected = cases.find((branch) => branch.values.some((candidate) => Object.is(candidate, current)));
      return selected?.render() ?? renderDefault?.() ?? makeFragment([]);
    }),
    fragment: makeFragment,
    repeat(state: GtplBinding<GtplRepeatState<StActor>>) {
      const actor = new St.BoxLayout(options.fragmentOrientation === undefined ? {} : { orientation: options.fragmentOrientation });
      const resources = new ResourceScope();
      let previousItems: GtplRepeatItem<StActor>[] = [];
      let previousEmpty: StActor | undefined;
      let mountedChildren: StActor[] = [];
      let axis: number | undefined;
      let container = actor;
      repeatRows.set(actor, (next) => {
        for (const child of mountedChildren) { actor.remove_child?.(child); next.add_child?.(child); }
        container = next;
        next.connect('destroy', () => { resources.dispose(); });
        destroyActor(actor);
      });
      axisFollowers.set(actor, value => {
        axis = value;
        actor.set_property('orientation', value);
        for (const child of mountedChildren) followAxis(child, value);
      });
      actor.connect('destroy', () => { destroyed.add(actor); if (container === actor) resources.dispose(); });
      try {
        resources.add(effect(() => {
        const nextState = state.get();
        const retained = new Set(previousItems.map((item) => item.node));
        if (previousEmpty) retained.add(previousEmpty);
        const created: StActor[] = [];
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
            mountedChildren = syncRepeatChildren(container, mountedChildren, nextChildren);
            for (const previous of oldByKey.values()) if (previous.node) destroyActor(previous.node);
            if (previousEmpty && previousEmpty !== nextState.empty) destroyActor(previousEmpty);
            for (const child of mountedChildren) followAxis(child, axis);
          }
          previousItems = nextItems;
          previousEmpty = nextState.empty;
        } catch (error) {
          for (const previous of previousItems) {
            const item = nextState.items.find((candidate) => Object.is(candidate.key, previous.key));
            if (item) previous.update?.(previous.value, previous.index, previousItems.length);
          }
          for (const node of created) destroyActor(node);
          if (nextState.empty && !retained.has(nextState.empty)) destroyActor(nextState.empty);
          throw error;
        }
        }));
        return actor;
      } catch (error) {
        destroyActor(actor);
        throw error;
      }
    },
    destroy(actor) {
      destroyActor(actor);
    },
  };
}
