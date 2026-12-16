import { describe, expect, it } from 'vitest';
import { Injector } from '../../../runtime/src/di/injector.js';
import { getComponentMetadata } from '../../../shared/src/components/metadata.js';
import { createGtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import { createGtkRenderHost, type GtkActor, type GtkNamespace } from '../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { createStRenderHost, type StActor, type StNamespace } from '../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import { createGtkUiRegistry } from '../platform/gtk.js';
import { createStUiRegistry } from '../platform/gnome-shell.js';
import { GefCard } from './card/card.component.js';
import { GefBadge } from './badge/badge.component.js';
import { GefAlert } from './alert/alert.component.js';
import { GefSpinner } from './spinner/spinner.component.js';
import { GefListItem } from './list-item/list-item.component.js';
import { GefTabs } from './tabs/tabs.component.js';
import { GefDialog } from './dialog/dialog.component.js';

/** Minimal native widget accepted by both the GTK and the St render hosts. */
class FakeNative {
  readonly properties: Record<string, unknown>;
  readonly children: FakeNative[] = [];
  readonly classes = new Set<string>();
  readonly signals = new Map<number, { name: string; callback: (...args: unknown[]) => unknown }>();
  parent: FakeNative | null = null;
  private nextSignal = 1;
  constructor(properties: Record<string, unknown> = {}) { this.properties = { ...properties }; }
  get type(): string { return (this.constructor as { nativeName?: string }).nativeName ?? 'unknown'; }
  protected attach(child: FakeNative, index = this.children.length): void {
    child.parent?.detach(child);
    child.parent = this;
    this.children.splice(index, 0, child);
  }
  protected detach(child: FakeNative): void {
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    child.parent = null;
  }
  append(child: FakeNative): void { this.attach(child); }
  remove(child: FakeNative): void { this.detach(child); }
  insert_child_after(child: FakeNative, sibling: FakeNative | null): void { this.attach(child, sibling ? this.children.indexOf(sibling) + 1 : 0); }
  reorder_child_after(child: FakeNative, sibling: FakeNative | null): void { this.detach(child); this.attach(child, sibling ? this.children.indexOf(sibling) + 1 : 0); }
  add_child(child: FakeNative): void { this.attach(child); }
  insert_child_at_index(child: FakeNative, index: number): void { this.attach(child, index); }
  set_child_at_index(child: FakeNative, index: number): void { this.detach(child); this.attach(child, index); }
  remove_child(child: FakeNative): void { this.detach(child); }
  get_children(): FakeNative[] { return [...this.children]; }
  get_parent(): FakeNative | null { return this.parent; }
  set_property(name: string, value: unknown): void { this.properties[name] = value; }
  get_property(name: string): unknown { return this.properties[name]; }
  set_style(): void {}
  add_style_class_name(name: string): void { this.classes.add(name); }
  remove_style_class_name(name: string): void { this.classes.delete(name); }
  add_css_class(name: string): void { this.classes.add(name); }
  remove_css_class(name: string): void { this.classes.delete(name); }
  connect(name: string, callback: (...args: unknown[]) => unknown): number {
    const id = this.nextSignal++;
    this.signals.set(id, { name, callback });
    return id;
  }
  disconnect(id: number): void { this.signals.delete(id); }
  emit(name: string): void { for (const entry of this.signals.values()) if (entry.name === name) entry.callback(this); }
  destroy(): void { this.parent?.detach(this); }
  is_finalized(): boolean { return false; }
}

/** Widgets such as GtkFrame, GtkButton, StButton and StBin hold one child. */
class FakeSingleChild extends FakeNative {
  set_child(child: FakeNative | null): void {
    for (const previous of [...this.children]) this.detach(previous);
    if (child) this.attach(child);
  }
}

function nativeClass(nativeName: string, singleChild = false): typeof FakeNative {
  return singleChild
    ? class extends FakeSingleChild { static readonly nativeName = nativeName; }
    : class extends FakeNative { static readonly nativeName = nativeName; };
}

function createGtk(): GtkNamespace {
  return {
    Orientation: { HORIZONTAL: 0, VERTICAL: 1 },
    Box: nativeClass('GtkBox'), Label: nativeClass('GtkLabel'), Button: nativeClass('GtkButton', true),
    Entry: nativeClass('GtkEntry'), Image: nativeClass('GtkImage'), ScrolledWindow: nativeClass('GtkScrolledWindow', true),
    Frame: nativeClass('GtkFrame', true), Spinner: nativeClass('GtkSpinner'), ListBoxRow: nativeClass('GtkListBoxRow', true),
  } as unknown as GtkNamespace;
}

function createSt(): StNamespace {
  return {
    BoxLayout: nativeClass('StBoxLayout'), Label: nativeClass('StLabel'), Icon: nativeClass('StIcon'),
    Button: nativeClass('StButton', true), Bin: nativeClass('StBin', true), Widget: nativeClass('StWidget'),
    Spinner: nativeClass('StSpinner'),
  } as unknown as StNamespace;
}

function render<Node>(host: Parameters<typeof createGtplRenderRuntime<Node>>[0], registry: ReturnType<typeof createGtkUiRegistry> | ReturnType<typeof createStUiRegistry>, type: { name: string }) {
  const definition = registry.match(type.name, {});
  expect(definition).toBeDefined();
  const instance = definition!.create(new Injector());
  const node = (definition!.render as (instance: unknown, runtime: unknown) => Node)(instance, createGtplRenderRuntime(host));
  return { instance, node: node as unknown as FakeNative };
}

function flatten(node: FakeNative): FakeNative[] {
  return [node, ...node.children.flatMap(flatten)];
}

describe('new GEF UI components', () => {
  it('declares public component metadata', () => {
    expect(getComponentMetadata(GefCard)).toMatchObject({ selector: 'GefCard', inputs: ['title', 'subtitle'], outputs: [] });
    expect(getComponentMetadata(GefBadge)).toMatchObject({ selector: 'GefBadge', inputs: ['text', 'tone'], outputs: [] });
    expect(getComponentMetadata(GefAlert)).toMatchObject({ selector: 'GefAlert', inputs: ['title', 'message', 'tone'], outputs: [] });
    expect(getComponentMetadata(GefSpinner)).toMatchObject({ selector: 'GefSpinner', inputs: ['active', 'size'], outputs: [] });
    expect(getComponentMetadata(GefListItem)).toMatchObject({ selector: 'GefListItem', inputs: ['title', 'subtitle', 'iconName', 'selected'], outputs: ['clicked', 'selectedChange'] });
    expect(getComponentMetadata(GefTabs)).toMatchObject({ selector: 'GefTabs', inputs: ['labels', 'selectedIndex'], outputs: ['selectedIndexChange'] });
    expect(getComponentMetadata(GefDialog)).toMatchObject({ selector: 'GefDialog', inputs: ['title', 'message', 'open'], outputs: ['openChange', 'confirmed', 'cancelled'] });
  });

  it('renders every component through the real GTK render host', () => {
    const cases = [
      [GefCard, 'GtkFrame'],
      [GefBadge, 'GtkLabel'],
      [GefAlert, 'GtkBox'],
      [GefSpinner, 'GtkSpinner'],
      [GefListItem, 'GtkListBoxRow'],
      [GefTabs, 'GtkBox'],
      [GefDialog, 'GtkBox'],
    ] as const;
    for (const [type, nativeName] of cases) {
      const { node } = render<GtkActor>(createGtkRenderHost(createGtk()), createGtkUiRegistry(), type);
      expect(node.type, type.name).toBe(nativeName);
    }
  });

  it('renders every component through the real GNOME Shell render host', () => {
    const cases = [
      [GefCard, 'StBoxLayout'],
      [GefBadge, 'StLabel'],
      [GefAlert, 'StBoxLayout'],
      [GefSpinner, 'StSpinner'],
      [GefListItem, 'StButton'],
      [GefTabs, 'StBoxLayout'],
      [GefDialog, 'StBoxLayout'],
    ] as const;
    for (const [type, nativeName] of cases) {
      const { node } = render<StActor>(createStRenderHost(createSt()), createStUiRegistry(), type);
      expect(node.type, type.name).toBe(nativeName);
    }
  });

  it.each([
    ['GTK', () => render<GtkActor>(createGtkRenderHost(createGtk()), createGtkUiRegistry(), GefTabs)],
    ['GNOME Shell', () => render<StActor>(createStRenderHost(createSt()), createStUiRegistry(), GefTabs)],
  ])('renders one %s tab button per label and selects on click', (_platform, mount) => {
    const { instance, node } = mount();
    const tabs = instance as GefTabs;
    const changes: number[] = [];
    tabs.selectedIndexChange.subscribe((index) => changes.push(index));
    tabs.labels = ['CPU', 'RAM', 'Disk'];
    const buttons = () => flatten(node).filter((child) => child.type.endsWith('Button'));
    expect(buttons()).toHaveLength(3);
    buttons()[2]!.emit('clicked');
    expect(tabs.selectedIndex).toBe(2);
    expect(changes).toEqual([2]);
    buttons()[2]!.emit('clicked');
    expect(changes).toEqual([2]);
  });

  it.each([
    ['GTK', () => render<GtkActor>(createGtkRenderHost(createGtk()), createGtkUiRegistry(), GefDialog)],
    ['GNOME Shell', () => render<StActor>(createStRenderHost(createSt()), createStUiRegistry(), GefDialog)],
  ])('closes the %s dialog and reports confirm or cancel', (_platform, mount) => {
    const { instance, node } = mount();
    const dialog = instance as GefDialog;
    const events: string[] = [];
    dialog.openChange.subscribe((open) => events.push(`open:${open}`));
    dialog.confirmed.subscribe(() => events.push('confirmed'));
    dialog.cancelled.subscribe(() => events.push('cancelled'));
    const [cancel, confirm] = flatten(node).filter((child) => child.type.endsWith('Button'));
    dialog.open = true;
    confirm!.emit('clicked');
    expect(dialog.open).toBe(false);
    dialog.open = true;
    cancel!.emit('clicked');
    expect(events).toEqual(['open:false', 'confirmed', 'open:false', 'cancelled']);
  });

  it('validates tone and index values', () => {
    const badge = new GefBadge();
    expect(() => { (badge as unknown as { tone: string }).tone = 'critical'; }).toThrow('GefBadge tone');
    const alert = new GefAlert();
    expect(() => { (alert as unknown as { tone: string }).tone = 'critical'; }).toThrow('GefAlert tone');
    const tabs = new GefTabs();
    expect(() => { tabs.selectedIndex = -1; }).toThrow('GefTabs selectedIndex');
  });

  it('keeps the GefTabs selection within its labels', () => {
    const tabs = new GefTabs();
    tabs.selectedIndex = 4;
    expect(tabs.selectedIndex).toBe(4);
    tabs.labels = ['A', 'B', 'C'];
    expect(tabs.selectedIndex).toBe(2);
    expect(() => { tabs.selectedIndex = 3; }).toThrow('out of range for 3 tabs');
    tabs.selectedIndex = 1;
    tabs.labels = ['A'];
    expect(tabs.selectedIndex).toBe(0);
    tabs.labels = ['A', 'B'];
    expect(tabs.selectedIndex).toBe(1);
  });
});
