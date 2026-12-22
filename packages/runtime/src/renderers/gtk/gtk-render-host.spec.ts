import { describe, expect, it } from 'vitest';
import { createGtkRenderHost, type GtkActor, type GtkNamespace, type GtkWidgetConstructor } from './gtk-render-host.js';
import { createGtplRenderRuntime } from '../../rendering/gtpl-runtime.js';
import { signal } from '../../reactivity/signal.js';
import { ComponentRegistry } from '../../components/component-registry.js';
import { DirectiveRegistry } from '../../directives/directive-registry.js';
import { Injector } from '../../di/injector.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

class FakeWidget implements GtkActor {
  classUpdateCount = 0;
  readonly propertyUpdateCount = new Map<string, number>();
  readonly styleContext = {
    providers: new Set<FakeCssProvider>(),
    add_provider(provider: FakeCssProvider): void { this.providers.add(provider); },
    remove_provider(provider: FakeCssProvider): void { this.providers.delete(provider); },
  };
  readonly properties: Record<string, unknown>;
  readonly children: GtkActor[] = [];
  insertCount = 0;
  reorderCount = 0;
  removeCount = 0;
  readonly classes = new Set<string>();
  readonly signals = new Map<number, { name: string; callback: (actor: GtkActor, ...args: unknown[]) => unknown }>();
  parent: FakeWidget | null = null;
  private nextSignal = 1;

  constructor(properties: Record<string, unknown> = {}) { this.properties = properties; }
  append(child: GtkActor): void { this.attachChild(child); }
  add(child: GtkActor): void { this.attachChild(child); }
  add_suffix(child: GtkActor): void { this.attachChild(child); }
  remove_suffix(child: GtkActor): void { this.remove(child); }
  remove(child: GtkActor): void {
    this.removeCount += 1;
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    (child as FakeWidget).parent = null;
  }
  insert_child_after(child: GtkActor, sibling: GtkActor | null): void {
    this.insertCount += 1;
    const widget = child as FakeWidget;
    widget.parent?.remove(widget);
    this.append(child);
    this.children.pop();
    const index = sibling ? this.children.indexOf(sibling) + 1 : 0;
    this.children.splice(index, 0, child);
  }
  reorder_child_after(child: GtkActor, sibling: GtkActor | null): void {
    this.reorderCount += 1;
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    const target = sibling ? this.children.indexOf(sibling) + 1 : 0;
    this.children.splice(target, 0, child);
  }
  set_property(name: string, value: unknown): void {
    this.propertyUpdateCount.set(name, (this.propertyUpdateCount.get(name) ?? 0) + 1);
    this.properties[name] = value;
  }
  get_property(name: string): unknown { return this.properties[name]; }
  get_style_context(): typeof this.styleContext { return this.styleContext; }
  connect(name: string, callback: (actor: GtkActor, ...args: unknown[]) => unknown): number {
    const id = this.nextSignal++;
    this.signals.set(id, { name, callback });
    return id;
  }
  disconnect(id: number): void { this.signals.delete(id); }
  get_parent(): GtkActor | null { return this.parent; }
  add_css_class(name: string): void { this.classUpdateCount += 1; this.classes.add(name); }
  remove_css_class(name: string): void { this.classUpdateCount += 1; this.classes.delete(name); }
  emit(name: string, ...args: unknown[]): unknown {
    return [...this.signals.values()].find((entry) => entry.name === name)?.callback(this, ...args);
  }
  private attachChild(child: GtkActor): void {
    const widget = child as FakeWidget;
    widget.parent?.remove(widget);
    widget.parent = this;
    this.children.push(child);
  }
}

/** A container without the generic methods of FakeWidget; `placed` tells what it shows, and where. */
class FakePlain extends FakeWidget {
  readonly shown: Array<[string, GtkActor]> = [];
  constructor(properties: Record<string, unknown> = {}) {
    super(properties);
    for (const name of ['append', 'add', 'add_suffix', 'remove_suffix', 'insert_child_after']) Object.defineProperty(this, name, { value: undefined, configurable: true });
  }
  get placed(): string[] { return this.shown.map(([place, child]) => `${place} ${(child as FakeWidget).properties.label}`); }
  log(place: string, child: GtkActor | null): void {
    if (child) this.shown.push([place, child]);
    else this.shown.splice(this.shown.findIndex(([name]) => name === place), 1);
  }
  override remove(child: GtkActor): void { this.shown.splice(this.shown.findIndex(([, shown]) => shown === child), 1); }
}

class FakeGroup extends FakePlain {
  constructor(properties: Record<string, unknown> = {}) {
    super(properties);
    Object.defineProperty(this, 'add', { value: (child: GtkActor) => this.log('row', child) });
  }
  set_header_suffix(child: GtkActor | null): void { this.log('header', child); }
}

class FakeGrid extends FakeWidget {
  readonly cells: Array<{ child: GtkActor; column: number; row: number }> = [];
  attach(child: GtkActor, column: number, row: number): void {
    this.append(child);
    this.cells.push({ child, column, row });
  }
}

class FakeHeaderBar extends FakeWidget {
  pack_start(child: GtkActor): void { this.append(child); }
}

class FakeSingleChild extends FakeWidget {
  set_child(child: GtkActor | null): void {
    for (const previous of [...this.children]) this.remove(previous);
    if (child) this.append(child);
  }
}

class NodeGtkWidget implements GtkActor {
  readonly children: NodeGtkWidget[] = [];
  readonly classes = new Set<string>();
  readonly handlers = new Map<string, Set<(...args: unknown[]) => unknown>>();
  parent: NodeGtkWidget | null = null;
  [property: string]: unknown;

  constructor(properties: Record<string, unknown> = {}) { Object.assign(this, properties); }
  append(child: GtkActor): void {
    const widget = child as NodeGtkWidget;
    widget.parent?.remove(widget);
    widget.parent = this;
    this.children.push(widget);
  }
  remove(child: GtkActor): void {
    const widget = child as NodeGtkWidget;
    const index = this.children.indexOf(widget);
    if (index !== -1) this.children.splice(index, 1);
    widget.parent = null;
  }
  setChild(child: GtkActor | null): void {
    for (const previous of [...this.children]) this.remove(previous);
    if (child) this.append(child);
  }
  getParent(): GtkActor | null { return this.parent; }
  addCssClass(name: string): void { this.classes.add(name); }
  removeCssClass(name: string): void { this.classes.delete(name); }
  on(signal: string, callback: (...args: unknown[]) => unknown): void {
    const handlers = this.handlers.get(signal) ?? new Set();
    handlers.add(callback);
    this.handlers.set(signal, handlers);
  }
  off(signal: string, callback: (...args: unknown[]) => unknown): void {
    const handlers = this.handlers.get(signal);
    handlers?.delete(callback);
    if (handlers?.size === 0) this.handlers.delete(signal);
  }
  emit(signal: string, ...args: unknown[]): void {
    for (const callback of this.handlers.get(signal) ?? []) callback(...args);
  }
}

function createNodeGtk(): GtkNamespace {
  return {
    Box: NodeGtkWidget,
    Label: NodeGtkWidget,
    Button: NodeGtkWidget,
    Entry: NodeGtkWidget,
    Image: NodeGtkWidget,
    ScrolledWindow: NodeGtkWidget,
  };
}

class FakeActionRow extends FakeWidget {
  override remove(_child: GtkActor): void {
    throw new Error('AdwActionRow requires remove_suffix for suffix children');
  }
  override remove_suffix(child: GtkActor): void {
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    (child as FakeWidget).parent = null;
  }
}

class FailingBox extends FakeWidget {
  static remaining = -1;
  override append(child: GtkActor): void {
    if (FailingBox.remaining === 0) throw new Error('attachment failed');
    if (FailingBox.remaining > 0) FailingBox.remaining -= 1;
    super.append(child);
  }
}

class FakeCssProvider {
  data = '';
  loadCount = 0;
  load_from_data(data: string): void { this.loadCount += 1; this.data = data; }
}

class FakeStringList {
  readonly items: string[];
  constructor(items: string[]) { this.items = [...items]; }
  get_item(index: number): { get_string(): string } | null {
    const value = this.items[index];
    return value === undefined ? null : { get_string: () => value };
  }
}

class FakeTextBuffer extends FakeWidget {
  text = '';
  writes = 0;
  set_text(value: string): void { this.writes++; this.text = value; this.emit('changed'); }
}

class FakeTextView extends FakeWidget {
  readonly buffer = new FakeTextBuffer();
}

class FakePasswordEntry extends FakeWidget {
  text = '';
  get_text(): string { return this.text; }
  set_text(value: string): void { this.text = value; this.emit('changed'); }
}

function constructor(): GtkWidgetConstructor { return FakeWidget; }
function createGtk(): GtkNamespace {
  return {
    CssProvider: FakeCssProvider,
    Box: constructor(),
    Label: constructor(),
    Button: FakeSingleChild,
    Entry: constructor(),
    Image: constructor(),
    ScrolledWindow: FakeSingleChild,
    Switch: FakeWidget,
    CheckButton: FakeWidget,
    DropDown: FakeWidget,
    StringList: { new: (items: string[]) => new FakeStringList(items) },
    SpinButton: FakeWidget,
    ProgressBar: FakeWidget,
    Separator: FakeWidget,
    ListBox: FakeWidget,
    ListBoxRow: FakeWidget,
    Grid: FakeGrid,
    Stack: FakeWidget,
    Revealer: FakeWidget,
    TextView: FakeTextView,
    PasswordEntry: FakePasswordEntry,
    SearchEntry: FakeWidget,
    Scale: FakeWidget,
    DrawingArea: constructor(),
  };
}

describe('createGtkRenderHost', () => {
  it('maps the native Cairo drawing area constructor', () => {
    const host = createGtkRenderHost(createGtk());
    expect(host.element('GtkDrawingArea', {}, undefined)).toBeInstanceOf(FakeWidget);
  });

  it('skips unchanged native writes and applies changed reactive property values', () => {
    const host = createGtkRenderHost(createGtk());
    const revision = signal(0);
    const label = signal('first');
    const widget = host.element('GtkLabel', {
      label: { kind: 'binding', get: () => { revision.get(); return label.get(); } },
    }, undefined) as FakeWidget;
    expect(widget.propertyUpdateCount.get('label')).toBe(1);
    revision.set(1);
    expect(widget.propertyUpdateCount.get('label')).toBe(1);
    label.set('second');
    expect(widget.properties.label).toBe('second');
    expect(widget.propertyUpdateCount.get('label')).toBe(2);
    revision.set(2);
    expect(widget.propertyUpdateCount.get('label')).toBe(2);
    host.destroy(widget);
  });


  it('registers common GTK4 widgets and optional libadwaita widgets', () => {
    const host = createGtkRenderHost(createGtk(), {
      adw: { PreferencesPage: FakeWidget, PreferencesGroup: FakeWidget, ActionRow: FakeWidget,
        SwitchRow: FakeWidget, EntryRow: FakeWidget, PasswordEntryRow: FakeWidget,
        ExpanderRow: FakeWidget, ComboRow: FakeWidget, SpinRow: FakeWidget,
        Banner: FakeWidget, HeaderBar: FakeWidget, ToolbarView: FakeWidget },
    });
    for (const name of ['GtkCheckButton', 'GtkDropDown', 'GtkSpinButton', 'GtkProgressBar', 'GtkSeparator', 'GtkListBox', 'GtkListBoxRow', 'GtkGrid', 'GtkStack', 'GtkRevealer', 'GtkTextView', 'GtkPasswordEntry', 'GtkSearchEntry', 'GtkScale', 'AdwSwitchRow', 'AdwEntryRow', 'AdwPasswordEntryRow', 'AdwExpanderRow', 'AdwComboRow', 'AdwSpinRow', 'AdwBanner', 'AdwHeaderBar', 'AdwToolbarView', 'HeaderBar', 'Sidebar']) {
      expect(host.element(name, {}, undefined)).toBeInstanceOf(FakeWidget);
    }
  });


  it('applies static and reactive inline styles to GTK widgets and releases providers', () => {
    const host = createGtkRenderHost(createGtk());
    const style = signal('color: red;');
    const revision = signal(0);
    const widget = host.element('GtkLabel', {
      class: 'heading',
      style: { kind: 'binding', get: () => { revision.get(); return style.get(); } },
    }, undefined) as FakeWidget;
    expect([...widget.classes]).toEqual(['heading']);
    const provider = [...widget.styleContext.providers][0];
    expect(provider?.data).toBe('* { color: red; }');
    expect(provider?.loadCount).toBe(1);
    revision.set(1);
    expect(provider?.loadCount).toBe(1);
    style.set('font-weight: bold;');
    expect(provider?.data).toBe('* { font-weight: bold; }');
    expect(provider?.loadCount).toBe(2);
    revision.set(2);
    expect(provider?.loadCount).toBe(2);
    host.destroy(widget);
    expect(widget.styleContext.providers.size).toBe(0);
  });

  it('synchronizes component host classes and styles once initially', () => {
    const host = createGtkRenderHost(createGtk());
    const classes = signal({ active: true });
    const color = signal('red');
    const revision = signal(0);
    let classReads = 0;
    let styleReads = 0;
    const widget = host.element('GtkLabel', {}, undefined) as FakeWidget;
    host.setHostAttributes?.(widget, {
      classBinding: { kind: 'binding', get: () => { classReads += 1; return classes.get(); } },
      styleBinding: { kind: 'binding', get: () => { styleReads += 1; revision.get(); return `color: ${color.get()};`; } },
    });
    const provider = [...widget.styleContext.providers][0];
    expect(widget.classUpdateCount).toBe(1);
    expect(provider?.loadCount).toBe(1);
    expect(classReads).toBe(1);
    expect(styleReads).toBe(1);
    classes.set({ active: false });
    color.set('blue');
    expect(widget.classUpdateCount).toBe(2);
    expect(provider?.loadCount).toBe(2);
    expect(classReads).toBe(2);
    expect(styleReads).toBe(2);
    revision.set(1);
    expect(provider?.loadCount).toBe(2);
    expect(styleReads).toBe(3);
    host.destroy(widget);
  });

  it('combines reactive class maps and individual classes with unit-aware style bindings', () => {
    const host = createGtkRenderHost(createGtk());
    const classes = signal({ active: true, muted: false });
    const active = signal(false);
    const width = signal(120);
    const widget = host.element('GtkLabel', {
      class: 'heading',
      classBinding: { kind: 'binding', get: () => classes.get() },
      'class.selected': { kind: 'binding', get: () => active.get() },
      'style.width.px': { kind: 'binding', get: () => width.get() },
      'style.color': { kind: 'binding', get: () => 'red' },
    }, undefined) as FakeWidget;
    expect([...widget.classes].sort()).toEqual(['active', 'heading']);
    expect(widget.classUpdateCount).toBe(2);
    const provider = [...widget.styleContext.providers][0];
    expect(provider?.data).toContain('width: 120px;');
    expect(provider?.data).toContain('color: red;');
    classes.set({ active: false, muted: true });
    active.set(true);
    width.set(240);
    expect([...widget.classes].sort()).toEqual(['heading', 'muted', 'selected']);
    expect(provider?.data).toContain('width: 240px;');
    host.destroy(widget);
  });

  it('binds GtkScale values and emits native value changes', () => {
    const host = createGtkRenderHost(createGtk());
    const value = signal(0.25);
    const changed: number[] = [];
    const scale = host.element('GtkScale', {
      value: { kind: 'binding', get: () => value.get() },
      valueChange: (next: number) => { changed.push(next); value.set(next); },
    }, undefined) as FakeWidget;

    expect(scale.properties.value).toBe(0.25);
    value.set(0.75);
    expect(scale.properties.value).toBe(0.75);
    scale.properties.value = 0.5;
    scale.emit('value-changed');
    expect(changed).toEqual([0.5]);
    expect(value.get()).toBe(0.5);
    host.destroy(scale);
    scale.emit('value-changed');
    expect(changed).toEqual([0.5]);
  });

  it('binds GtkPasswordEntry through GtkEditable and emits changed text', () => {
    const host = createGtkRenderHost(createGtk());
    const value = signal('secret');
    const changed: string[] = [];
    const entry = host.element('GtkPasswordEntry', {
      text: { kind: 'binding', get: () => value.get() },
      textChange: (text: string) => { changed.push(text); value.set(text); },
    }, undefined) as FakePasswordEntry;

    expect(entry.text).toBe('secret');
    value.set('updated externally');
    expect(entry.text).toBe('updated externally');
    entry.set_text('typed secret');
    expect(changed).toEqual(['typed secret']);
    expect(value.get()).toBe('typed secret');
    host.destroy(entry);
    entry.set_text('ignored');
    expect(changed).toEqual(['typed secret']);
  });

  it('binds GtkTextView text through its native Gtk.TextBuffer', () => {
    const host = createGtkRenderHost(createGtk());
    const value = signal('first line\nsecond line');
    const changed: string[] = [];
    const view = host.element('GtkTextView', {
      text: { kind: 'binding', get: () => value.get() },
      textChange: (text: string) => { changed.push(text); value.set(text); },
    }, undefined) as FakeTextView;

    expect(view.buffer.text).toBe('first line\nsecond line');
    expect(view.buffer.writes).toBe(1);
    value.set('external update');
    expect(view.buffer.text).toBe('external update');
    view.buffer.set_text('typed\nby user');
    expect(view.buffer.writes).toBe(3);
    expect(changed).toEqual(['typed\nby user']);
    expect(value.get()).toBe('typed\nby user');
    host.destroy(view);
    view.buffer.set_text('ignored');
    expect(changed).toEqual(['typed\nby user']);
  });

  it('backs GtkDropDown with a reactive Gtk.StringList and emits the selected string', () => {
    const host = createGtkRenderHost(createGtk());
    const options = signal(['Red', 'Green', 'Blue']);
    const value = signal('Green');
    const changed: string[] = [];
    const dropdown = host.element('GtkDropDown', {
      options: { kind: 'binding', get: () => options.get() },
      value: { kind: 'binding', get: () => value.get() },
      valueChange: (selected: string) => changed.push(selected),
    }, undefined) as FakeWidget;

    expect((dropdown.properties.model as FakeStringList).items).toEqual(['Red', 'Green', 'Blue']);
    expect(dropdown.properties.selected).toBe(1);
    options.set(['Blue', 'Green']);
    expect((dropdown.properties.model as FakeStringList).items).toEqual(['Blue', 'Green']);
    expect(dropdown.properties.selected).toBe(1);
    value.set('Blue');
    expect(dropdown.properties.selected).toBe(0);

    dropdown.properties.selected = 1;
    dropdown.emit('notify::selected');
    expect(changed).toEqual(['Green']);
    host.destroy(dropdown);
    options.set(['One']);
    expect((dropdown.properties.model as FakeStringList).items).toEqual(['Blue', 'Green']);
  });

  it('requires Gtk.StringList instead of silently creating a non-functional dropdown', () => {
    const Gtk = createGtk();
    const { StringList: _StringList, ...withoutStringList } = Gtk;
    expect(() => createGtkRenderHost(withoutStringList).element('GtkDropDown', { options: [], value: '' }, undefined))
      .toThrow(/requires Gtk.StringList/);
  });

  it('uses the supplied libadwaita header bar and packs template children into it', () => {
    const host = createGtkRenderHost(createGtk(), { adw: { HeaderBar: FakeHeaderBar } });
    const child = host.element('GtkButton', {}, undefined) as FakeWidget;
    const header = host.element('HeaderBar', {}, child) as FakeHeaderBar;

    expect(header).toBeInstanceOf(FakeHeaderBar);
    expect(header.properties.orientation).toBeUndefined();
    expect(header.children).toEqual([child]);
    expect(child.parent).toBe(header);
    host.destroy(header);
  });

  it('sets horizontal and vertical defaults for GTPL application containers', () => {
    const host = createGtkRenderHost(createGtk());
    expect((host.element('HeaderBar', {}, undefined) as FakeWidget).properties.orientation).toBe(0);
    expect((host.element('Sidebar', {}, undefined) as FakeWidget).properties.orientation).toBe(1);
  });

  it('places GTPL Grid children in native GTK grid cells', () => {
    const host = createGtkRenderHost(createGtk());
    const items = [host.text('A'), host.text('B'), host.text('C')];
    const fragment = host.fragment(items);
    const grid = host.element('Grid', { columns: '2', gap: '10' }, fragment) as FakeGrid;

    expect(grid.properties).toMatchObject({ row_spacing: 10, column_spacing: 10 });
    expect(grid.cells.map(({ column, row }) => [column, row])).toEqual([[0, 0], [1, 0], [0, 1]]);
    expect(grid.children).toEqual(items);
    expect(items.every((item) => (item as FakeWidget).parent === grid)).toBe(true);
    host.destroy(grid);
    expect(() => host.element('Grid', { columns: '0' }, undefined)).toThrow(/positive integer/);
  });

  it('maps GTPL Flex direction, gap and homogeneous to native GTK box properties', () => {
    const host = createGtkRenderHost(createGtk());
    const direction = signal('row');
    const homogeneous = signal('false');
    const flex = host.element('Flex', {
      direction: { kind: 'binding', get: () => direction.get() },
      gap: '12',
      homogeneous: { kind: 'binding', get: () => homogeneous.get() },
    }, undefined) as FakeWidget;

    expect(flex.properties).toMatchObject({ orientation: 0, spacing: 12, homogeneous: false });
    direction.set('column');
    homogeneous.set('true');
    expect(flex.properties.orientation).toBe(1);
    expect(flex.properties.homogeneous).toBe(true);
    host.destroy(flex);
    expect(() => host.element('Flex', { direction: 'diagonal' }, undefined)).toThrow(/Flex direction/);
    expect(() => host.element('Flex', { homogeneous: 'yes' }, undefined)).toThrow(/Flex homogeneous/);
  });

  it('gives the Flex axis and gap to every @for box, alone or beside other children', () => {
    const host = createGtkRenderHost(createGtk());
    const rows = () => host.repeat({ kind: 'binding', get: () => ({ items: [{ key: 'a', index: 0, node: host.text('a') }] }) }) as FakeWidget;
    const [alone, first, second] = [rows(), rows(), rows()];
    const single = host.element('Flex', { direction: 'column', gap: '12' }, alone);
    const mixed = host.element('Flex', { direction: 'column', gap: '6' }, host.fragment([host.text('Title'), first, second]));

    expect(alone.properties).toMatchObject({ orientation: 1, spacing: 12 });
    expect(first.properties).toMatchObject({ orientation: 1, spacing: 6 });
    expect(second.properties).toMatchObject({ orientation: 1, spacing: 6 });
    host.destroy(single);
    host.destroy(mixed);
  });

  it('keeps lifecycle-owning fragments mounted as a single Flex item', () => {
    const host = createGtkRenderHost(createGtk());
    const state = signal('mounted');
    const item = host.fragment([host.text({ kind: 'binding', get: () => state.get() })]);
    let cleanups = 0;
    host.onDestroy!(item, () => { cleanups++; });
    const box = host.element('Flex', { justify: 'end' }, item) as FakeWidget;
    expect(box.children).toContain(item);
    expect(cleanups).toBe(0);
    host.destroy(box);
    expect(cleanups).toBe(1);
  });

  it('reports invalid justification and integer gap bindings', () => {
    const host = createGtkRenderHost(createGtk());
    expect(() => host.element('Flex', { justify: 'around' }, undefined)).toThrow(/Flex justify/);
    const value = signal('center');
    const box = host.element('Flex', { justify: { kind: 'binding', get: () => value.get() } }, undefined);
    expect(() => value.set('fill')).toThrow(/Flex justify/);
    host.destroy(box);
    expect(() => value.set('other')).not.toThrow();
    expect(() => host.element('Flex', { gap: { kind: 'binding', get: () => 1.5 } }, undefined)).toThrow(/Flex gap/);
  });

  it('collapses a hidden flow cell and disconnects its observer when the Flex is destroyed', () => {
    const host = createGtkRenderHost({ ...createGtk(), FlowBox: FakeWidget, FlowBoxChild: FakeWidget });
    const item = host.element('GtkLabel', { visible: false }, undefined) as FakeWidget;
    const gap = signal(8);
    const flow = host.element('Flex', { wrap: 'true', gap: { kind: 'binding', get: () => gap.get() } }, item) as FakeWidget;
    const cell = flow.children[0] as FakeWidget;
    expect(cell.properties).toMatchObject({ child: item, visible: false, focusable: false });
    item.set_property('visible', true);
    item.emit('notify::visible');
    expect(cell.properties.visible).toBe(true);
    expect(() => gap.set(-1)).toThrow(/Flex gap/);
    gap.set(4);
    expect(flow.properties).toMatchObject({ row_spacing: 4, column_spacing: 4 });
    host.destroy(flow);
    expect(item.signals.size).toBe(0);
    expect(() => gap.set(-1)).not.toThrow();
  });

  it('rejects native Flex options that GTK Box cannot implement', () => {
    const host = createGtkRenderHost(createGtk());
    expect(() => host.element('Flex', { wrap: true }, undefined)).toThrow('Gtk.FlowBox');
    expect(() => host.element('Flex', { wrap: 'false', justify: 'end' }, undefined)).not.toThrow();
    expect(() => host.element('Flex', { wrap: { kind: 'binding', get: () => true } }, undefined)).toThrow(/static/);
    expect(() => host.element('Flex', { wrap: true, justify: 'center' }, undefined)).toThrow(/justify="start"/);
    expect(() => host.element('GtkButton', { grow: -1 }, undefined)).toThrow(/Flex grow/);
    const weighted = host.element('GtkButton', { grow: 2 }, undefined);
    expect(() => host.element('Flex', { wrap: true }, weighted)).toThrow(/grow requires a single line/);
    expect(() => host.element('Flex', { homogeneous: true }, weighted)).toThrow(/Weighted Flex requires/);
  });
  it('maps static and reactive GTPL Flex alignment to GTK alignment properties', () => {
    const host = createGtkRenderHost(createGtk());
    const aligned = host.element('Flex', { align: 'center' }, undefined) as FakeWidget;
    expect(aligned.properties).toMatchObject({ halign: 3, valign: 3 });

    const value = signal('start');
    const reactive = host.element('Flex', {
      align: { kind: 'binding', get: () => value.get() },
    }, undefined) as FakeWidget;
    expect(reactive.properties).toMatchObject({ halign: 1, valign: 1 });
    value.set('end');
    expect(reactive.properties).toMatchObject({ halign: 2, valign: 2 });
    host.destroy(reactive);
    expect(() => host.element('Flex', { align: 'middle' }, undefined)).toThrow(/Flex align/);
  });

  it('maps static and reactive GTPL expand to both GTK expansion axes', () => {
    const host = createGtkRenderHost(createGtk());
    const expanded = host.element('GtkButton', { expand: 'true' }, undefined) as FakeWidget;
    expect(expanded.properties).toMatchObject({ hexpand: true, vexpand: true });

    const value = signal('false');
    const reactive = host.element('GtkButton', {
      expand: { kind: 'binding', get: () => value.get() },
    }, undefined) as FakeWidget;
    expect(reactive.properties).toMatchObject({ hexpand: false, vexpand: false });
    value.set('true');
    expect(reactive.properties).toMatchObject({ hexpand: true, vexpand: true });
    host.destroy(reactive);
    expect(() => host.element('GtkButton', { expand: 'yes' }, undefined)).toThrow(/expand must/);
  });

  it('removes libadwaita action-row suffix children with the matching GTK API', () => {
    const host = createGtkRenderHost(createGtk(), {
      adw: { ActionRow: FakeActionRow },
    });
    const child = host.element('GtkSwitch', {}, undefined) as FakeWidget;
    const row = host.element('AdwActionRow', {}, child) as FakeActionRow;

    expect(row.children).toEqual([child]);
    host.destroy(child);
    expect(row.children).toHaveLength(0);
    expect(child.parent).toBeNull();
    host.destroy(row);
  });

  it('supports Node-GTK camelCase properties, signals and child APIs', () => {
    const host = createGtkRenderHost(createNodeGtk(), { api: 'node-gtk' });
    const runtime = createGtplRenderRuntime(host);
    const title = signal('before');
    const label = host.element('GtkLabel', {
      label: runtime.bind(() => title.get()),
      'use-underline': true,
    }, undefined) as NodeGtkWidget;
    expect(label.label).toBe('before');
    expect(label.useUnderline).toBe(true);

    let clicks = 0;
    let active: unknown;
    const button = host.element('GtkButton', {
      clicked: () => { clicks += 1; },
      activeChange: (value: unknown) => { active = value; },
    }, label) as NodeGtkWidget;
    const root = host.element('GtkBox', {}, button) as NodeGtkWidget;
    expect(button.children).toEqual([label]);
    expect(label.parent).toBe(button);

    button.emit('clicked');
    button.active = true;
    button.emit('notify::active');
    title.set('after');
    expect(clicks).toBe(1);
    expect(active).toBe(true);
    expect(label.label).toBe('after');

    host.destroy(root);
    button.emit('clicked');
    title.set('ignored');
    expect(clicks).toBe(1);
    expect(button.handlers.size).toBe(0);
    expect(label.label).toBe('after');
  });

  it('normalizes string-valued GTK numeric and boolean properties', () => {
    const host = createGtkRenderHost(createGtk());
    const spacing = signal('12');
    const fraction = signal('0.25');
    const active = signal('false');
    const box = host.element('GtkBox', {
      spacing: { kind: 'binding', get: () => spacing.get() },
      'margin-top': '20',
    }, undefined) as FakeWidget;
    const progress = host.element('GtkProgressBar', {
      fraction: { kind: 'binding', get: () => fraction.get() },
      'show-text': 'true',
    }, undefined) as FakeWidget;
    const toggle = host.element('GtkCheckButton', {
      active: { kind: 'binding', get: () => active.get() },
    }, undefined) as FakeWidget;
    const spin = host.element('GtkSpinButton', { value: '3' }, undefined) as FakeWidget;

    expect(box.properties).toMatchObject({ spacing: 12, margin_top: 20 });
    expect(progress.properties).toMatchObject({ fraction: 0.25, show_text: true });
    expect(toggle.properties.active).toBe(false);
    expect(spin.properties.value).toBe(3);

    spacing.set('16');
    fraction.set('0.75');
    active.set('true');
    expect(box.properties.spacing).toBe(16);
    expect(progress.properties.fraction).toBe(0.75);
    expect(toggle.properties.active).toBe(true);

    host.destroy(box);
    host.destroy(progress);
    host.destroy(toggle);
    host.destroy(spin);
    expect(() => host.element('GtkBox', { spacing: '1.5' }, undefined))
      .toThrow('GTK spacing must be an integer.');
    expect(() => host.element('GtkCheckButton', { active: 'yes' }, undefined))
      .toThrow('active must be "true" or "false".');
  });

  it('converts GTK orientation strings to native enum values', () => {
    const Gtk = { ...createGtk(), Orientation: { HORIZONTAL: 10, VERTICAL: 20 } };
    const host = createGtkRenderHost(Gtk);
    const separator = host.element('GtkSeparator', { orientation: 'horizontal' }, undefined) as FakeWidget;
    expect(separator.properties.orientation).toBe(10);

    const direction = signal('vertical');
    const reactive = host.element('GtkSeparator', {
      orientation: { kind: 'binding', get: () => direction.get() },
    }, undefined) as FakeWidget;
    expect(reactive.properties.orientation).toBe(20);
    direction.set('horizontal');
    expect(reactive.properties.orientation).toBe(10);
    expect(() => host.element('GtkSeparator', { orientation: 'diagonal' }, undefined))
      .toThrow('GTK orientation must be "horizontal" or "vertical".');
    host.destroy(separator);
    host.destroy(reactive);
  });

  it('normalizes static and reactive GtkScale values from GTPL strings', () => {
    const host = createGtkRenderHost(createGtk());
    const value = signal('0.4');
    const slider = host.element('GtkScale', { value: '0.4' }, undefined) as FakeWidget;
    const reactive = host.element('GtkScale', {
      value: { kind: 'binding', get: () => value.get() },
    }, undefined) as FakeWidget;

    expect(slider.properties.value).toBe(0.4);
    expect(reactive.properties.value).toBe(0.4);
    value.set('0.75');
    expect(reactive.properties.value).toBe(0.75);

    host.destroy(slider);
    host.destroy(reactive);
    expect(() => host.element('GtkScale', { value: 'invalid' }, undefined))
      .toThrow('GTK value must be a finite number.');
  });

  it('converts GTK float properties from GTPL string attributes', () => {
    const host = createGtkRenderHost(createGtk());
    const label = host.element('GtkLabel', { xalign: '0', yalign: '1' }, undefined) as FakeWidget;
    expect(label.properties).toMatchObject({ xalign: 0, yalign: 1 });

    const alignment = signal('0.25');
    const reactive = host.element('GtkLabel', {
      xalign: { kind: 'binding', get: () => alignment.get() },
    }, undefined) as FakeWidget;
    expect(reactive.properties.xalign).toBe(0.25);
    alignment.set('0.75');
    expect(reactive.properties.xalign).toBe(0.75);
    expect(() => host.element('GtkLabel', { xalign: 'invalid' }, undefined)).toThrow('GTK xalign must be a finite number.');
    host.destroy(label);
    host.destroy(reactive);
  });

  it('creates GTK widgets with normalized properties and optional children', () => {
    const host = createGtkRenderHost(createGtk());
    const label = host.element('GtkLabel', { label: 'Hello' }, undefined) as FakeWidget;
    expect(label.properties).toEqual({ label: 'Hello' });
    expect(label.children).toHaveLength(0);
  });

  it('uses GTK container APIs for nested children', () => {
    const host = createGtkRenderHost(createGtk());
    const child = host.text('Hello');
    const button = host.element('GtkButton', {}, child) as FakeWidget;
    expect(button.children).toEqual([child]);
    expect((child as FakeWidget).parent).toBe(button);
  });

  it('tears down nested GTK signals and reactive bindings with the root widget', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const label = signal('before');
    let clicks = 0;
    const text = host.element('GtkLabel', {
      label: runtime.bind(() => label.get()),
    }, undefined) as FakeWidget;
    const button = host.element('GtkButton', {
      clicked: () => { clicks += 1; },
    }, text) as FakeWidget;
    const root = host.element('GtkBox', {}, button) as FakeWidget;

    expect(root.children).toEqual([button]);
    expect(button.children).toEqual([text]);
    expect(text.properties.label).toBe('before');

    host.destroy(root);
    button.emit('clicked');
    label.set('after');

    expect(clicks).toBe(0);
    expect(button.signals.size).toBe(0);
    expect(text.properties.label).toBe('before');
    expect(root.children).toEqual([button]);
    expect(button.children).toEqual([text]);
    expect(button.parent).toBe(root);
    expect(text.parent).toBe(button);
  });

  it('updates bound properties and text, then disposes subscriptions', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const title = signal('before');
    const label = host.element('GtkLabel', { label: runtime.bind(() => title.get()) }, undefined) as FakeWidget;
    expect(label.properties.label).toBe('before');
    title.set('after');
    expect(label.properties.label).toBe('after');
    host.destroy(label);
    title.set('ignored');
    expect(label.properties.label).toBe('after');

    const text = signal('first');
    const textWidget = host.text(runtime.bind(() => text.get())) as FakeWidget;
    text.set('second');
    expect(textWidget.properties.label).toBe('second');
    host.destroy(textWidget);
    text.set('third');
    expect(textWidget.properties.label).toBe('second');
  });

  it('connects event signals and disconnects them on disposal', () => {
    const host = createGtkRenderHost(createGtk());
    let received: unknown;
    const button = host.element('GtkButton', { clicked: (event: unknown) => { received = event; } }, undefined) as FakeWidget;
    button.emit('clicked', 'activate');
    expect(received).toBe('activate');
    host.destroy(button);
    expect(button.signals.size).toBe(0);
  });

  it('updates CSS classes from static and reactive class attributes', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const classes = signal('active');
    const widget = host.element('GtkBox', {
      class: 'base',
      className: runtime.bind(() => classes.get()),
    }, undefined) as FakeWidget;
    expect([...widget.classes].sort()).toEqual(['active', 'base']);
    classes.set('disabled');
    expect([...widget.classes].sort()).toEqual(['base', 'disabled']);
    host.destroy(widget);
    classes.set('gone');
    expect([...widget.classes].sort()).toEqual(['base', 'disabled']);
  });

  it('keeps mounted GTK branches when a binding selects the same widget', () => {
    const host = createGtkRenderHost(createGtk());
    const condition = signal(true);
    const conditionalNode = host.text('conditional') as FakeWidget;
    const conditional = host.conditional(
      { kind: 'binding', get: () => condition.get() },
      () => conditionalNode,
      () => conditionalNode,
    ) as FakeWidget;
    condition.set(false);
    expect(conditional.children).toEqual([conditionalNode]);
    expect(conditionalNode.parent).toBe(conditional);

    const selected = signal('first');
    const switchNode = host.text('switch') as FakeWidget;
    const switched = host.switch(
      { kind: 'binding', get: () => selected.get() },
      [{ values: ['first', 'second'], render: () => switchNode }],
      () => host.text('default'),
    ) as FakeWidget;
    selected.set('second');
    expect(switched.children).toEqual([switchNode]);
    expect(switchNode.parent).toBe(switched);
    host.destroy(conditional);
    host.destroy(switched);
  });

  it('updates conditional branches and keyed loop children', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const visible = signal(false);
    const conditional = runtime.if(
      runtime.bind(() => visible.get()),
      () => host.text('visible'),
      () => host.text('hidden'),
    ) as FakeWidget;
    expect((conditional.children[0] as FakeWidget).properties.label).toBe('hidden');
    visible.set(true);
    expect((conditional.children[0] as FakeWidget).properties.label).toBe('visible');
    host.destroy(conditional);

    const values = signal(['a', 'b']);
    const list = runtime.for(
      runtime.bind(() => values.get()),
      (value) => host.text(value),
      (value) => value,
      () => host.text('empty'),
    ) as FakeWidget;
    const originalB = list.children[1];
    values.set(['b', 'c']);
    expect(list.children[0]).toBe(originalB);
    expect(list.children.map((child) => (child as FakeWidget).properties.label)).toEqual(['b', 'c']);
    host.destroy(list);
  });

  it('updates retained GTK rows when their keyed item and index change', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const values = signal([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
    let renders = 0;
    const list = runtime.for(
      runtime.bind(() => values.get()),
      (item, _index, _count, registerUpdate) => {
        let current = item;
        let currentIndex = _index;
        let currentCount = _count;
        registerUpdate((nextItem, nextIndex, nextCount) => {
          current = nextItem;
          currentIndex = nextIndex;
          currentCount = nextCount;
        });
        renders += 1;
        return host.element('GtkLabel', {
          label: runtime.bind(() => `${current.label}:${currentIndex}/${currentCount}`),
        }, undefined);
      },
      (item) => item.id,
      () => host.text('empty'),
    ) as FakeWidget;
    const originalA = list.children[0] as FakeWidget;
    const originalB = list.children[1] as FakeWidget;
    expect(originalA.properties.label).toBe('A:0/2');
    expect(originalB.properties.label).toBe('B:1/2');
    values.set([{ id: 'b', label: 'B2' }, { id: 'a', label: 'A2' }]);
    expect(list.children).toEqual([originalB, originalA]);
    expect(originalB.properties.label).toBe('B2:0/2');
    expect(originalA.properties.label).toBe('A2:1/2');
    expect(renders).toBe(2);
    host.destroy(list);
  });
  it('updates nested GTK branches and loops when a parent row changes', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const values = signal([{
      id: 'parent',
      label: 'Before',
      show: true,
      mode: 'idle',
      children: [{ id: 'child', label: 'Child' }],
    }]);
    const list = runtime.for(
      runtime.bind(() => values.get()),
      (item, _index, _count, registerUpdate) => {
        let current = item;
        registerUpdate((nextItem) => { current = nextItem; });
        const conditional = runtime.if(
          runtime.bind(() => current.show),
          () => host.element('GtkLabel', { label: runtime.bind(() => current.label) }, undefined),
          () => host.text('hidden'),
        );
        const switched = runtime.switch(
          runtime.bind(() => current.mode),
          [{ values: ['ready'], render: () => host.element('GtkLabel', { label: runtime.bind(() => current.label + '-switch') }, undefined) }],
          () => host.text('idle'),
        );
        const nested = runtime.for(
          runtime.bind(() => current.children),
          (child, _childIndex, _childCount, registerChildUpdate) => {
            let currentChild = child;
            registerChildUpdate((nextChild) => { currentChild = nextChild; });
            return host.element('GtkLabel', { label: runtime.bind(() => currentChild.label) }, undefined);
          },
          (child) => child.id,
          () => host.text('empty child'),
        );
        return host.element('GtkBox', {}, host.fragment([conditional, switched, nested]));
      },
      (item) => item.id,
      () => host.text('empty parent'),
    ) as FakeWidget;
    const row = list.children[0] as FakeWidget;
    // The row holds the widgets of its blocks itself.
    const labels = () => row.children.map((child) => (child as FakeWidget).properties.label);
    const originalChild = row.children[2];
    expect(labels()).toEqual(['Before', 'idle', 'Child']);
    values.set([{
      id: 'parent',
      label: 'After',
      show: true,
      mode: 'ready',
      children: [{ id: 'child', label: 'Child 2' }, { id: 'new', label: 'New child' }],
    }]);
    expect(list.children[0]).toBe(row);
    expect(labels()).toEqual(['After', 'After-switch', 'Child 2', 'New child']);
    expect(row.children[2]).toBe(originalChild);
    host.destroy(list);
  });
  it('moves only the GTK row that changes position', () => {
    const host = createGtkRenderHost(createGtk());
    const state = signal({ items: [
      { key: 'a', index: 0, node: host.text('a') as FakeWidget },
      { key: 'b', index: 1, node: host.text('b') as FakeWidget },
      { key: 'c', index: 2, node: host.text('c') as FakeWidget },
    ] });
    const list = host.repeat({ kind: 'binding', get: () => state.get() }) as FakeWidget;
    const [a, b, c] = list.children as [FakeWidget, FakeWidget, FakeWidget];
    list.reorderCount = 0;
    list.removeCount = 0;
    state.set({ items: [
      { key: 'c', index: 0, node: c },
      { key: 'a', index: 1, node: a },
      { key: 'b', index: 2, node: b },
    ] });
    expect(list.children).toEqual([c, a, b]);
    expect(list.reorderCount).toBe(1);
    expect(list.removeCount).toBe(0);

    // Rotating the same row back to the end also takes one move. Dropping the
    // head afterwards must not move either of the surviving native objects.
    list.reorderCount = 0;
    state.set({ items: [a, b, c].map((node, index) => ({ key: 'abc'[index]!, index, node })) });
    expect(list.children).toEqual([a, b, c]);
    expect(list.reorderCount).toBe(1);
    list.reorderCount = 0;
    state.set({ items: [{ key: 'b', index: 0, node: b }, { key: 'c', index: 1, node: c }] });
    expect(list.children).toEqual([b, c]);
    expect(list.reorderCount).toBe(0);
    expect(list.removeCount).toBe(1);
    host.destroy(list);
  });

  it('reconciles GTK repeat rows through fallback child APIs', () => {
    class FallbackBox extends FakeWidget {
      constructor(properties: Record<string, unknown> = {}) {
        super(properties);
        Object.defineProperties(this, {
          insert_child_after: { value: undefined },
          reorder_child_after: { value: undefined },
        });
      }
    }
    const host = createGtkRenderHost({ ...createGtk(), Box: FallbackBox });
    const first = host.text('first');
    const removed = host.text('removed');
    const last = host.text('last');
    const values = signal({ items: [
      { key: 'first', index: 0, node: first },
      { key: 'removed', index: 1, node: removed },
    ] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FakeWidget;

    expect(list.children).toEqual([first, removed]);
    values.set({ items: [
      { key: 'last', index: 0, node: last },
      { key: 'first', index: 1, node: first },
    ] });
    expect(list.children).toEqual([last, first]);
    expect((first as FakeWidget).parent).toBe(list);
    expect((last as FakeWidget).parent).toBe(list);
    expect((removed as FakeWidget).parent).toBeNull();
    host.destroy(list);
  });

  it('disposes repeat children with their GTK container', () => {
    const host = createGtkRenderHost(createGtk());
    const child = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
    const list = host.repeat({
      kind: 'binding',
      get: () => ({ items: [{ key: 'one', index: 0, node: child }] }),
    }) as FakeWidget;
    expect(child.parent).toBe(list);
    expect(child.signals.size).toBe(1);
    host.destroy(list);
    expect(child.parent).toBe(list);
    expect(child.signals.size).toBe(0);
  });

  it('rejects incremental repeat removal when the GTK container has no removal API', () => {
    const host = createGtkRenderHost(createGtk());
    const first = host.text('first') as FakeWidget;
    const values = signal({ items: [{ key: 'first', index: 0, node: first }] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FakeWidget;
    for (const name of ['remove_suffix', 'removeSuffix', 'remove', 'set_child', 'setChild']) {
      Object.defineProperty(list, name, { value: undefined });
    }

    expect(list.children).toEqual([first]);
    expect(() => values.set({ items: [] })).toThrow('This GTK container cannot remove its child widget.');
    expect(list.children).toEqual([first]);
    expect(first.parent).toBe(list);
    host.destroy(list);
  });

  it('checks GTK repeat fallback capabilities before detaching mounted children', () => {
    const host = createGtkRenderHost(createGtk());
    const first = host.text('first') as FakeWidget;
    const values = signal({ items: [{ key: 'first', index: 0, node: first }] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FakeWidget;
    for (const name of ['insert_child_after', 'insertChildAfter', 'reorder_child_after', 'reorderChildAfter', 'append', 'add', 'add_suffix', 'addSuffix', 'pack_start', 'packStart', 'set_child', 'setChild']) {
      Object.defineProperty(list, name, { value: undefined });
    }
    const next = host.text('next') as FakeWidget;

    expect(() => values.set({ items: [{ key: 'next', index: 0, node: next }] }))
      .toThrow('This GTK widget cannot contain child widgets.');
    expect(list.children).toEqual([first]);
    expect(first.parent).toBe(list);
    expect(first.signals.size).toBe(0);
    expect(next.signals.size).toBe(0);
    host.destroy(list);
  });

  it('restores GTK repeat children when a fallback attachment fails', () => {
    class FailingFallbackBox extends FakeWidget {
      failAppend = false;
      override append(child: GtkActor): void {
        if (this.failAppend) {
          this.failAppend = false;
          throw new Error('attachment failed');
        }
        super.append(child);
      }
      override insert_child_after(child: GtkActor, sibling: GtkActor | null): void {
        super.insert_child_after(child, sibling);
      }
    }
    const host = createGtkRenderHost({ ...createGtk(), Box: FailingFallbackBox });
    const first = host.text('first') as FakeWidget;
    const second = host.text('second') as FakeWidget;
    const values = signal({ items: [
      { key: 'first', index: 0, node: first },
      { key: 'second', index: 1, node: second },
    ] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FailingFallbackBox;
    Object.defineProperties(list, {
      insert_child_after: { value: undefined },
      insertChildAfter: { value: undefined },
      reorder_child_after: { value: undefined },
      reorderChildAfter: { value: undefined },
    });
    const added = host.text('added') as FakeWidget;
    list.failAppend = true;

    expect(() => values.set({ items: [
      { key: 'added', index: 0, node: added },
    ] })).toThrow('attachment failed');

    expect(list.children).toEqual([first, second]);
    expect(first.parent).toBe(list);
    expect(second.parent).toBe(list);
    expect(added.parent).toBeNull();
    host.destroy(list);
  });

  it('restores GTK repeat order when a later insertion fails', () => {
    class FailingInsertBox extends FakeWidget {
      insertions = 0;
      failOnInsertion = 0;
      override insert_child_after(child: GtkActor, sibling: GtkActor | null): void {
        this.insertions += 1;
        if (this.insertions === this.failOnInsertion) throw new Error('attachment failed');
        super.insert_child_after(child, sibling);
      }
    }
    const host = createGtkRenderHost({ ...createGtk(), Box: FailingInsertBox });
    const retained = host.text('retained') as FakeWidget;
    const removed = host.text('removed') as FakeWidget;
    const values = signal({ items: [
      { key: 'retained', index: 0, node: retained },
      { key: 'removed', index: 1, node: removed },
    ] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FailingInsertBox;
    const firstAdded = host.text('first added') as FakeWidget;
    const secondAdded = host.text('second added') as FakeWidget;
    list.failOnInsertion = list.insertions + 2;

    expect(() => values.set({ items: [
      { key: 'first added', index: 0, node: firstAdded },
      { key: 'second added', index: 1, node: secondAdded },
      { key: 'retained', index: 2, node: retained },
    ] })).toThrow('attachment failed');

    expect(list.children).toEqual([retained, removed]);
    expect(retained.parent).toBe(list);
    expect(removed.parent).toBe(list);
    expect(firstAdded.parent).toBeNull();
    expect(secondAdded.parent).toBeNull();
    host.destroy(list);
  });

  it('preserves mounted GTK rows when a repeat insertion fails before removals', () => {
    class FailingInsertBox extends FakeWidget {
      failInsert = false;
      override insert_child_after(child: GtkActor, sibling: GtkActor | null): void {
        if (this.failInsert) throw new Error('attachment failed');
        super.insert_child_after(child, sibling);
      }
    }
    const host = createGtkRenderHost({ ...createGtk(), Box: FailingInsertBox });
    const retained = host.text('retained') as FakeWidget;
    const removed = host.text('removed') as FakeWidget;
    const values = signal({ items: [
      { key: 'retained', index: 0, node: retained },
      { key: 'removed', index: 1, node: removed },
    ] });
    const list = host.repeat({ kind: 'binding', get: () => values.get() }) as FailingInsertBox;
    const added = host.text('added') as FakeWidget;
    list.failInsert = true;

    expect(() => values.set({ items: [
      { key: 'added', index: 0, node: added },
      { key: 'retained', index: 1, node: retained },
    ] })).toThrow('attachment failed');

    expect(list.children).toEqual([retained, removed]);
    expect(retained.parent).toBe(list);
    expect(removed.parent).toBe(list);
    expect(added.parent).toBeNull();
    host.destroy(list);
  });

  it('restores retained GTK rows when attaching a repeat update fails', () => {
    class FailingInsertBox extends FakeWidget {
      failInsert = false;
      override insert_child_after(child: GtkActor, sibling: GtkActor | null): void {
        if (this.failInsert) throw new Error('attachment failed');
        super.insert_child_after(child, sibling);
      }
    }
    const Gtk = { ...createGtk(), Box: FailingInsertBox };
    const host = createGtkRenderHost(Gtk);
    const runtime = createGtplRenderRuntime(host);
    const values = signal([{ id: 'first', label: 'first' }]);
    let second: FakeWidget | undefined;
    const list = runtime.for(
      runtime.bind(() => values.get()),
      (item, _index, _count, registerUpdate) => {
        let current = item;
        registerUpdate((nextItem) => { current = nextItem; });
        const widget = host.element('GtkLabel', {
          label: runtime.bind(() => current.label),
        }, undefined) as FakeWidget;
        if (item.id === 'second') second = widget;
        return widget;
      },
      (item) => item.id,
      () => host.text('empty'),
    ) as FailingInsertBox;
    const first = list.children[0] as FakeWidget;
    list.failInsert = true;

    expect(() => values.set([
      { id: 'first', label: 'updated' },
      { id: 'second', label: 'second' },
    ])).toThrow('attachment failed');

    expect(list.children).toEqual([first]);
    expect(first.properties.label).toBe('first');
    expect(second?.parent).toBeNull();
    expect(second?.signals.size).toBe(0);
    host.destroy(list);
  });

  it('cleans up new repeat children when GTK attachment fails', () => {
    FailingBox.remaining = -1;
    const Gtk = { ...createGtk(), Box: FailingBox };
    const host = createGtkRenderHost(Gtk);
    const previous = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
    const state = signal({ items: [{ key: 'previous', index: 0, node: previous }] });
    const list = host.repeat({ kind: 'binding', get: () => state.get() }) as FakeWidget;
    const first = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
    const second = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
    FailingBox.remaining = 1;
    expect(() => state.set({ items: [
      { key: 'first', index: 0, node: first },
      { key: 'second', index: 1, node: second },
    ] })).toThrow('attachment failed');
    FailingBox.remaining = -1;
    expect(first.signals.size).toBe(0);
    expect(second.signals.size).toBe(0);
    host.destroy(list);
  });

  it('cleans up GTK conditional and switch nodes when attachment fails', () => {
    const host = createGtkRenderHost({ ...createGtk(), Box: FailingBox });
    const condition = signal(false);
    let conditionalNode!: FakeWidget;
    const conditional = host.conditional(
      { kind: 'binding', get: () => condition.get() },
      () => {
        conditionalNode = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
        return conditionalNode;
      },
      () => host.text('fallback'),
    ) as FakeWidget;
    const conditionalFallback = conditional.children[0] as FakeWidget;
    FailingBox.remaining = 0;
    expect(() => condition.set(true)).toThrow('attachment failed');
    FailingBox.remaining = -1;
    expect(conditionalNode.signals.size).toBe(0);
    expect(conditional.children).toEqual([conditionalFallback]);
    host.destroy(conditional);

    const selected = signal('fallback');
    let switchNode!: FakeWidget;
    const switched = host.switch(
      { kind: 'binding', get: () => selected.get() },
      [{
        values: ['button'],
        render: () => {
          switchNode = host.element('GtkButton', { clicked: () => undefined }, undefined) as FakeWidget;
          return switchNode;
        },
      }],
      () => host.text('fallback'),
    ) as FakeWidget;
    const switchFallback = switched.children[0] as FakeWidget;
    FailingBox.remaining = 0;
    expect(() => selected.set('button')).toThrow('attachment failed');
    FailingBox.remaining = -1;
    expect(switchNode.signals.size).toBe(0);
    expect(switched.children).toEqual([switchFallback]);
    host.destroy(switched);
  });

  it('supports registered libadwaita and custom widget constructors', () => {
    const host = createGtkRenderHost(createGtk(), {
      adw: { PreferencesPage: FakeWidget, PreferencesGroup: FakeWidget, ActionRow: FakeWidget },
      components: { CustomRow: FakeWidget },
    });
    const page = host.element('AdwPreferencesPage', {}, undefined) as FakeWidget;
    const group = host.element('AdwPreferencesGroup', {}, undefined);
    const row = host.element('AdwActionRow', {}, host.element('GtkSwitch', { active: true }, undefined));
    expect(page).toBeInstanceOf(FakeWidget);
    expect(group).toBeInstanceOf(FakeWidget);
    expect((row as FakeWidget).children).toHaveLength(1);
    expect(host.element('CustomRow', {}, undefined)).toBeInstanceOf(FakeWidget);
  });

  it('mounts selector-matched directives and disposes host listeners with GTK view teardown', () => {
    const host = createGtkRenderHost(createGtk());
    const activated: unknown[] = [];
    const changed = new EventEmitter<string>();
    const outputs: string[] = [];
    const directives = new DirectiveRegistry<GtkActor>().register('[gefAction]', {
      create: () => ({ accessibleName: 'Action', activate: (event: unknown) => activated.push(event), changed }),
      hostBindings: [{ member: 'accessibleName', property: 'accessible-name' }],
      hostListeners: [{ member: 'activate', event: 'clicked' }],
      outputs: [{ publicName: 'changed', member: 'changed' }],
    });
    const runtime = createGtplRenderRuntime(host, undefined, directives, new Injector());
    const button = runtime.element('GtkButton', { gefAction: true, changed: (value: string) => outputs.push(value) }, undefined) as FakeWidget;
    expect(button.properties.accessible_name).toBe('Action');
    button.emit('clicked', 'go');
    expect(activated).toEqual(['go']);
    changed.emit('first');
    host.destroy(button);
    changed.emit('second');
    expect(outputs).toEqual(['first']);
    expect(button.signals.size).toBe(0);
  });

  it('maps two-way property changes to GTK notify signals and current values', () => {
    const host = createGtkRenderHost(createGtk());
    const values: unknown[] = [];
    const widget = host.element('GtkSwitch', {
      active: { kind: 'binding', get: () => false },
      activeChange: (value: unknown) => values.push(value),
    }, undefined) as FakeWidget;
    (widget as unknown as { active: boolean }).active = true;
    widget.emit('notify::active');
    expect(values).toEqual([true]);
    host.destroy(widget);
  });

  it('mounts registered components with reactive inputs and disposes their outputs', () => {
    const host = createGtkRenderHost(createGtk());
    const changed = new EventEmitter<string>();
    const label = signal('initial');
    const registry = new ComponentRegistry<GtkActor>().register('GefSettingsRow', {
      create: () => {
        const value = signal('default');
        return {
          get label() { return value.get(); },
          set label(next: string) { value.set(next); },
          changed,
        };
      },
      inputs: [{ publicName: 'label', member: 'label' }],
      outputs: [{ publicName: 'changed', member: 'changed' }],
      render: (instance, runtime) => runtime.element('GtkLabel', { label: runtime.bind(() => instance.label) }, undefined),
    });
    const received: string[] = [];
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), registry);
    const row = runtime.element('GefSettingsRow', {
      label: runtime.bind(() => label.get()),
      changed: (value: string) => received.push(value),
    }, undefined) as FakeWidget;

    expect(row.properties.label).toBe('initial');
    label.set('updated');
    expect(row.properties.label).toBe('updated');
    changed.emit('first');
    host.destroy(row);
    changed.emit('after-destroy');
    label.set('ignored');
    expect(row.properties.label).toBe('updated');
    expect(received).toEqual(['first']);
  });

  it('rejects unknown widget selectors', () => {
    const host = createGtkRenderHost(createGtk());
    expect(() => host.element('Unknown', {}, undefined)).toThrow(/Unknown GTK component/);
  });

  it('lays out several children and blocks in the GtkBox itself, whatever its orientation', () => {
    const host = createGtkRenderHost(createGtk());
    const runtime = createGtplRenderRuntime(host);
    const label = (text: string) => host.element('GtkLabel', { label: text }, undefined);
    const items = signal(['b', 'c']);
    const box = host.element('GtkBox', { orientation: 1 }, host.fragment([
      label('a'), runtime.for(runtime.bind(() => items.get()), label, (item) => item, () => label('none')), label('z'),
    ])) as FakeWidget;
    const labels = () => box.children.map((child) => (child as FakeWidget).properties.label);
    expect(labels()).toEqual(['a', 'b', 'c', 'z']);
    items.set(['c', 'd', 'b']);
    expect(labels()).toEqual(['a', 'c', 'd', 'b', 'z']);
    items.set([]);
    expect(labels()).toEqual(['a', 'none', 'z']);
  });

  it('gives the children of native containers their place, through blocks and components', () => {
    class FakeToolbarView extends FakePlain {
      set_content(child: GtkActor | null): void { this.log('content', child); }
      add_top_bar(child: GtkActor): void { this.log('top', child); }
      add_bottom_bar(child: GtkActor): void { this.log('bottom', child); }
    }
    const host = createGtkRenderHost(createGtk(), { components: { AdwToolbarView: FakeToolbarView, AdwPreferencesGroup: FakeGroup } });
    const registry = new ComponentRegistry<GtkActor>().register('app-bar', {
      create: () => ({}), render: (_bar, runtime) => runtime.element('GtkLabel', { label: 'bar' }, undefined),
    });
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), registry);
    const label = (text: string, slot?: string) => runtime.element('GtkLabel', { label: text, ...(slot ? { slot } : {}) }, undefined);
    const footer = signal(false);
    const view = runtime.element('AdwToolbarView', {}, runtime.fragment([
      runtime.element('app-bar', { slot: 'top' }, undefined),
      label('page'),
      runtime.if(runtime.bind(() => footer.get()), () => label('foot', 'bottom'), () => runtime.fragment([])),
    ])) as FakeToolbarView;
    expect(view.placed).toEqual(['top bar', 'content page']);
    footer.set(true);
    expect(view.placed).toEqual(['top bar', 'content page', 'bottom foot']);
    footer.set(false);
    expect(view.placed).toEqual(['top bar', 'content page']);
    expect(() => runtime.element('AdwToolbarView', {}, label('x', 'side'))).toThrow('has no slot "side". Its slots: top, bottom.');
    expect(() => runtime.element('AdwToolbarView', {}, runtime.fragment([label('x'), label('y')]))).toThrow('only one child');
  });

  it('adds the rows of @for and @if to an Adwaita group itself', () => {
    const host = createGtkRenderHost(createGtk(), { components: { AdwPreferencesGroup: FakeGroup } });
    const runtime = createGtplRenderRuntime(host);
    const label = (text: string) => runtime.element('GtkLabel', { label: text }, undefined);
    const rows = signal(['a', 'b']);
    const group = runtime.element('AdwPreferencesGroup', {}, runtime.fragment([
      runtime.for(runtime.bind(() => rows.get()),
        (row) => runtime.if(runtime.bind(() => row !== 'b'), () => label(row), () => label('hidden')), (row) => row, () => label('empty')),
      label('last'),
    ])) as FakeGroup;
    expect(group.placed).toEqual(['row a', 'row hidden', 'row last']);
    rows.set(['c', 'a']);
    expect(group.placed).toEqual(['row c', 'row a', 'row last']);
    rows.set([]);
    expect(group.placed).toEqual(['row empty', 'row last']);
  });

  it('gives a menu button its content and its popover', () => {
    class FakeMenuButton extends FakePlain {
      set_child(child: GtkActor | null): void { this.log('content', child); }
      set_popover(child: GtkActor | null): void { this.log('popover', child); }
    }
    const runtime = createGtplRenderRuntime(createGtkRenderHost({ ...createGtk(), MenuButton: FakeMenuButton, Popover: FakeSingleChild }));
    const button = runtime.element('GtkMenuButton', {}, runtime.fragment([
      runtime.element('GtkLabel', { label: 'open' }, undefined),
      runtime.element('GtkPopover', { slot: 'popover', label: 'menu' }, undefined),
    ])) as FakeMenuButton;
    expect(button.placed).toEqual(['content open', 'popover menu']);
  });

  it('shows the rows of a virtual @for in the list or grid view around it', () => {
    class FakeModel { size = 0; splice(_at: number, removed: number, added: unknown[]): void { this.size += added.length - removed; } }
    class FakeSelection { readonly selected: number[] = []; constructor(readonly properties: { model: FakeModel }) {} set_selected(index: number): void { this.selected.push(index); } }
    class FakeView extends FakePlain {
      model: FakeSelection | null = null;
      factory: FakeWidget | null = null;
      readonly scrolled: number[] = [];
      set_model(model: FakeSelection | null): void { this.model = model; }
      set_factory(factory: FakeWidget | null): void { this.factory = factory; }
      add_tick_callback(callback: () => boolean): void { callback(); }
      get_height(): number { return 100; }
      scroll_to(index: number): void { this.scrolled.push(index); }
    }
    class FakeListItem {
      child: FakeWidget | null = null;
      constructor(readonly position: number) {}
      get_position(): number { return this.position; }
      set_child(child: FakeWidget | null): void { this.child = child; }
    }
    const gtk = { ...createGtk(), ListView: FakeView, GridView: FakeView, NoSelection: FakeSelection, SingleSelection: FakeSelection,
      SignalListItemFactory: FakeWidget, StringList: { new: () => new FakeModel() } } as unknown as GtkNamespace;
    const host = createGtkRenderHost(gtk);
    const runtime = createGtplRenderRuntime(host);
    const label = (text: string) => runtime.element('GtkLabel', { label: text }, undefined);
    const names = signal(['a', 'b', 'c']);
    const index = signal(1);
    const chosen: unknown[] = [];
    const rows = (empty = () => runtime.fragment([])) => runtime.for(runtime.bind(() => names.get()), (name) => label(name), (name) => name, empty, { virtual: true });
    const view = runtime.element('GtkGridView', { selected: runtime.bind(() => index.get()), activate: (event: unknown) => chosen.push(event) },
      rows()) as unknown as FakeView;
    const selection = view.model!;
    expect(selection.properties.model.size).toBe(3);
    expect(selection.selected.at(-1)).toBe(1);
    expect(view.scrolled.at(-1)).toBe(1);
    index.set(7);
    expect(selection.selected.at(-1)).toBe(0xffffffff);

    const factory = view.factory!;
    const item = new FakeListItem(2);
    factory.emit('bind', item);
    expect(item.child!.properties.label).toBe('c');
    factory.emit('unbind', item);
    expect(item.child).toBeNull();
    view.emit('activate', 2);
    expect(chosen).toEqual([2]);
    names.set(['b']);
    expect(selection.properties.model.size).toBe(1);

    host.destroy(view as unknown as GtkActor);
    expect([view.model, view.factory]).toEqual([null, null]);
    expect(() => runtime.element('GtkListView', {}, label('x'))).toThrow('shows the rows of one "@for (...; virtual)"');
    names.set([]);
    expect(() => runtime.element('GtkListView', {}, rows(() => label('none')))).toThrow('no place for "@empty"');
  });

  it('keeps the events of an element quiet while its own bindings are written', () => {
    class FakeSwitch extends FakeWidget {
      override set_property(name: string, value: unknown): void { super.set_property(name, value); this.emit(`notify::${name}`); }
    }
    const host = createGtkRenderHost(createGtk(), { components: { AppSwitch: FakeSwitch } });
    const runtime = createGtplRenderRuntime(host);
    const active = signal(false);
    const received: unknown[] = [];
    const widget = runtime.element('AppSwitch', { active: runtime.bind(() => active.get()), activeChange: (value: unknown) => received.push(value) }, undefined) as FakeSwitch;
    active.set(true);
    expect(received).toEqual([]);
    widget.set_property('active', false);
    expect(received).toEqual([false]);
  });

  it('accepts signal names in camelCase', () => {
    const host = createGtkRenderHost(createGtk());
    let stopped = 0;
    const entry = host.element('GtkEntry', { stopSearch: () => { stopped++; } }, undefined) as FakeWidget;
    entry.emit('stop-search');
    expect(stopped).toBe(1);
  });

  it('shows the children of a component at its <ng-content />, bound to the template that wrote them', () => {
    const host = createGtkRenderHost(createGtk());
    const registry = new ComponentRegistry<GtkActor>().register('GefCard', {
      create: () => ({}),
      render: (_card, runtime) => runtime.element('GtkBox', { orientation: 1 }, runtime.fragment([
        runtime.element('GtkLabel', { label: 'title' }, undefined), runtime.content(),
      ])),
    });
    const text = signal('first');
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), registry);
    const label = runtime.element('GtkLabel', { label: runtime.bind(() => text.get()) }, undefined) as FakeWidget;
    const card = runtime.element('GefCard', {}, label) as FakeWidget;
    const contains = (actor: FakeWidget): boolean => actor === label || actor.children.some((child) => contains(child as FakeWidget));
    expect(contains(card)).toBe(true);
    text.set('second');
    expect(label.properties.label).toBe('second');
    host.destroy(card);
    text.set('ignored');
    expect(label.properties.label).toBe('second');
  });
});
