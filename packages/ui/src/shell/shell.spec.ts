import { beforeAll, describe, expect, it, vi } from 'vitest';
import { configureShell, createFallbackIcon, createMenuAnchor, createTextButton } from './index.js';

/** Records the properties each Shell actor is created with. */
class FakeActor {
  readonly props: Record<string, unknown>;
  readonly children: FakeActor[] = [];
  constructor(props: Record<string, unknown> = {}) { this.props = props; }
  readonly handlers = new Map<string, (...args: unknown[]) => unknown>();
  connect(signal: string, callback: (...args: unknown[]) => unknown): number { this.handlers.set(signal, callback); return 1; }
  disconnect(): void {}
  get_parent(): FakeActor | null { return null; }
  get_children(): FakeActor[] { return this.children; }
  set_property(name: string, value: unknown): void { this.props[name] = value; }
  add_child(child: FakeActor): void { this.children.push(child); }
}

class FakeButton extends FakeActor {}
class FakeIcon extends FakeActor {}
class FakeWidget extends FakeActor {}
class FakeBox extends FakeActor {}

const St = {
  Button: FakeButton, Icon: FakeIcon, Widget: FakeWidget, BoxLayout: FakeBox, Bin: FakeBox, Label: FakeActor,
  ScrollView: FakeActor, Entry: FakeActor, DrawingArea: FakeActor, Viewport: FakeActor,
  ThemeContext: { get_for_stage: () => ({ scale_factor: 1 }) },
};
const Clutter = { BinLayout: class {}, BoxLayout: class {} };
const GObject = { registerClass: (_options: unknown, type: unknown) => type };

describe('Shell components', () => {
  beforeAll(() => {
    configureShell({ St, Clutter, GObject, PopupMenu: {}, global: { stage: {} } } as never);
  });

  it('mounts a text button with its label and bindings', () => {
    const button = createTextButton({ label: 'Go', xExpand: true }) as unknown as FakeButton;
    expect(button).toBeInstanceOf(FakeButton);
    expect(button.props['label']).toBe('Go');
    expect(button.props['x_expand']).toBe(true);
    expect(button.props['y_align']).toBe(2);
  });

  it('runs the click handler of the button', () => {
    const onClick = vi.fn();
    const button = createTextButton({ label: 'Go', onClick }) as unknown as FakeButton;
    button.handlers.get('clicked')?.();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('mounts an icon with its size and the fallback icon name', () => {
    const icon = createFallbackIcon(16) as unknown as FakeIcon;
    expect(icon).toBeInstanceOf(FakeIcon);
    expect(icon.props['icon_size']).toBe(16);
    expect(icon.props['icon_name']).toBe('application-x-executable-symbolic');
  });

  it('mounts the invisible menu anchor at one pixel', () => {
    const anchor = createMenuAnchor() as unknown as FakeWidget;
    expect(anchor).toBeInstanceOf(FakeWidget);
    expect(anchor.props['width']).toBe(1);
    expect(anchor.props['opacity']).toBe(0);
  });
});

describe('Shell component registration', () => {
  it('registers a decorated component once, however many times it is asked', async () => {
    const { Component } = await import('../../../shared/src/components/metadata.js');
    const { registerShellComponent } = await import('./index.js');
    @Component({ selector: 'g-os-registered-twice', template: '<St.Label />' })
    class RegisteredTwice {}
    expect(() => registerShellComponent(RegisteredTwice)).not.toThrow();
    expect(() => registerShellComponent(RegisteredTwice)).not.toThrow();
  });
});
