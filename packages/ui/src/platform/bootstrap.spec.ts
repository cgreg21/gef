import { describe, expect, it } from 'vitest';
import { Component } from '../../../shared/src/components/metadata.js';
import { GefButton } from '../components/button/button.component.js';
import { bootstrapGosWidget, bootstrapShellExtension, createShellApplication } from './bootstrap-gnome-shell.js';
import { bootstrapGtkApplication } from './bootstrap-gtk.js';

type Actor = { readonly type: string; readonly props: Record<string, unknown>; readonly children: Actor[]; destroyed: boolean };

/** Minimal GObject-like widget class: enough for the St and GTK render hosts. */
function widgetClass(type: string) {
  return class {
    readonly type = type;
    readonly props: Record<string, unknown> = {};
    readonly children: unknown[] = [];
    destroyed = false;
    constructor(props: Record<string, unknown> = {}) { Object.assign(this.props, props); }
    set_property(name: string, value: unknown): void { this.props[name] = value; }
    add_child(child: unknown): void { this.children.push(child); }
    append(child: unknown): void { this.children.push(child); }
    remove_child(child: unknown): void { this.children.splice(this.children.indexOf(child), 1); }
    remove(child: unknown): void { this.children.splice(this.children.indexOf(child), 1); }
    get_children(): unknown[] { return [...this.children]; }
    get_first_child(): unknown { return this.children[0] ?? null; }
    get_parent(): unknown { return null; }
    connect(): number { return 1; }
    disconnect(): void {}
    on(): void {}
    off(): void {}
    destroy(): void { this.destroyed = true; }
    add_style_class_name(): void {}
    remove_style_class_name(): void {}
    addCssClass(): void {}
    removeCssClass(): void {}
    setVisible(): void {}
    set_child(child: unknown): void { this.children.splice(0, this.children.length, child); }
    setChild(child: unknown): void { this.children.splice(0, this.children.length, child); }
    setLabel(label: unknown): void { this.props.label = label; }
  };
}

const St = new Proxy({}, { get: (_target, name) => widgetClass(`St.${String(name)}`) });

describe('Shell platform bootstrap', () => {
  it('registers the GEF UI components and mounts the application in a panel indicator on enable()', () => {
    class AppComponent {}
    Component({
      selector: 'app-root',
      template: '<GefButton label="Hi" />',
      imports: [GefButton],
      ɵrender: (_ctx: unknown, runtime: { element(name: string, attributes: object, children: undefined): unknown }) => runtime.element('GefButton', { label: 'Hi' }, undefined),
    })(AppComponent);

    const added: Array<{ role: string; button: { children: Actor[]; destroyed: boolean } }> = [];
    const PanelMenu = { Button: class { readonly children: Actor[] = []; destroyed = false; constructor(readonly alignment: number, readonly name: string) {} add_child(child: Actor) { this.children.push(child); } destroy() { this.destroyed = true; } } };
    const Main = { panel: { addToStatusArea: (role: string, button: { children: Actor[]; destroyed: boolean }) => { added.push({ role, button }); } } };

    const app = createShellApplication(AppComponent, { shell: { St, PanelMenu, Main } });
    expect(app.current).toBeUndefined();
    app.enable({ uuid: 'demo@example.com', metadata: { name: 'Demo' } });
    app.enable({ uuid: 'demo@example.com' });
    expect(added).toHaveLength(1);
    expect(added[0]?.role).toBe('demo@example.com');
    expect(added[0]?.button.children).toHaveLength(1);
    expect(app.current?.component.instance).toBeInstanceOf(AppComponent);
    app.disable();
    expect(app.current).toBeUndefined();
    expect(added[0]?.button.destroyed).toBe(true);
    app.disable();
  });

  it('builds an extension class with enable() and disable()', () => {
    class AppComponent {}
    Component({ selector: 'app-root', template: '<StLabel />', ɵrender: (_ctx: unknown, runtime: { element(name: string, attributes: object, children: undefined): unknown }) => runtime.element('StLabel', {}, undefined) })(AppComponent);
    const roles: string[] = [];
    class Extension { readonly uuid = 'x@example.com'; enable(): void {} disable(): void {} }
    const PanelMenu = { Button: class { add_child(): void {} destroy(): void {} } };
    const Main = { panel: { addToStatusArea: (role: string) => { roles.push(role); } } };
    const Built = bootstrapShellExtension(Extension, AppComponent, { shell: { St, PanelMenu, Main } });
    const extension = new Built();
    extension.enable();
    extension.disable();
    expect(roles).toEqual(['x@example.com']);
  });

  it('defines a g-os widget with the UI registry', () => {
    class WidgetComponent {}
    Component({ selector: 'app-widget', template: '<StLabel />' })(WidgetComponent);
    expect(typeof bootstrapGosWidget(WidgetComponent, { St: St as never })).toBe('function');
  });
});

describe('GTK platform bootstrap', () => {
  it('creates the application window and destroys the application on close', () => {
    class AppComponent { destroyed = false; ngOnDestroy(): void { this.destroyed = true; } }
    Component({ selector: 'app-root', template: '<GtkLabel />', ɵrender: (_ctx: unknown, runtime: { element(name: string, attributes: object, children: undefined): unknown }) => runtime.element('GtkLabel', { label: 'Hi' }, undefined) })(AppComponent);
    const handlers = new Map<string, () => unknown>();
    const calls: string[] = [];
    const Adw = {
      Application: class { constructor(readonly id: string) {} on(signal: string, handler: () => unknown) { handlers.set(`app:${signal}`, handler); } run() { calls.push('run'); handlers.get('app:activate')?.(); } },
      ApplicationWindow: class { on(signal: string, handler: () => unknown) { handlers.set(`window:${signal}`, handler); } setTitle(title: string) { calls.push(`title ${title}`); } setDefaultSize(width: number, height: number) { calls.push(`size ${width}x${height}`); } setContent(content: unknown) { calls.push(content ? 'content' : 'no content'); } present() { calls.push('present'); } },
    };
    const Gtk = new Proxy({}, { get: (_target, name) => widgetClass(`Gtk.${String(name)}`) });
    const ref = bootstrapGtkApplication(AppComponent, { applicationId: 'com.example.Demo', window: { title: 'Demo', width: 320, height: 200 }, gtk: { Gtk, Adw } });
    expect(calls).toEqual(['run', 'title Demo', 'size 320x200', 'content', 'present']);
    const instance = ref.current?.component.instance;
    expect(instance).toBeInstanceOf(AppComponent);
    expect(handlers.get('window:close-request')?.()).toBe(false);
    expect(instance?.destroyed).toBe(true);
    expect(ref.current).toBeUndefined();
  });
});
