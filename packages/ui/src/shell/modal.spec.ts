import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureShell, ShellModal } from './index.js';

/** An actor that remembers its place, its children and its handlers. */
class FakeActor {
  style: string | null = null;
  position = [0, 0];
  destroyed = false;
  reactive = true;
  readonly children: unknown[] = [];
  readonly handlers = new Map<string, (...args: any[]) => unknown>();
  connect(signal: string, callback: (...args: any[]) => unknown): number { this.handlers.set(signal, callback); return 1; }
  add_child(child: unknown): void { calls.push('child'); this.children.push(child); }
  contains(actor: unknown): boolean { return actor === this || this.children.includes(actor); }
  get_style(): string | null { return this.style; }
  set_style(style: string): void { this.style = style; }
  get_preferred_size(): number[] { return [0, 0, 400, 300]; }
  set_position(x: number, y: number): void { this.position = [x, y]; }
  set_pivot_point(): void {}
  set_scale(): void {}
  remove_all_transitions(): void {}
  get_stage(): null { return null; }
  destroy(): void { this.destroyed = true; }
}

const calls: string[] = [];
const uiGroup = new FakeActor();
const Main = {
  layoutManager: { uiGroup, currentMonitor: { index: 0 }, getWorkAreaForMonitor: () => ({ x: 100, y: 40, width: 1000, height: 800 }) },
  pushModal: vi.fn(() => { calls.push('grab'); return 'grab'; }),
  popModal: vi.fn(),
};
const Clutter = {
  Actor: FakeActor,
  BinLayout: class {}, EVENT_STOP: true, EVENT_PROPAGATE: false, KEY_Escape: 27,
  EventType: { BUTTON_PRESS: 1, TOUCH_BEGIN: 2, KEY_PRESS: 3 }, AnimationMode: {},
};
const St = {
  Widget: FakeActor, BoxLayout: FakeActor, Bin: FakeActor, Settings: { get: () => ({ enable_animations: false }) },
  ThemeContext: { get_for_stage: () => ({ scale_factor: 2 }) },
};
let pressed: unknown = null;
const stage = { width: 1200, height: 900, get_event_actor: () => pressed };
configureShell({ St, Clutter, GObject: { registerClass: (_options: unknown, type: unknown) => type }, PopupMenu: {}, global: { stage }, Main, Shell: { ActionMode: { POPUP: 4 } } } as never);

const layerOf = () => uiGroup.children.at(-1) as FakeActor;
const send = (type: number, key = 0) => layerOf().handlers.get('captured-event')!(null, { type: () => type, get_key_symbol: () => key });

describe('ShellModal', () => {
  beforeEach(() => { calls.length = 0; });

  it('centres the panel, and adds it once the keyboard is held', () => {
    const [modal, panel] = [new ShellModal(), new FakeActor()];
    modal.open(panel);
    expect(calls).toEqual(['child', 'grab', 'child']);
    expect(panel.position).toEqual([400, 290]);
    expect(panel.style).toContain('max-height: 400px;');
    modal.close();
  });

  it('starts the panel where it is told, or leaves it in its place', () => {
    const [modal, low, free] = [new ShellModal(), new FakeActor(), new FakeActor()];
    modal.open(low, { top: 0.25, height: 0.5 });
    expect(low.position).toEqual([400, 240]);
    expect(low.style).toContain('max-height: 200px;');
    modal.open(free, null);
    expect(free.style).toBeNull();
    modal.close();
  });

  it('closes on Escape and on a press elsewhere, but not on a press in the panel', () => {
    const [modal, panel] = [new ShellModal(), new FakeActor()];
    modal.open(panel);
    pressed = panel;
    expect(send(1)).toBe(false);
    expect(modal.isOpen).toBe(true);
    const layer = layerOf();
    pressed = uiGroup;
    expect(send(1)).toBe(true);
    expect(modal.isOpen).toBe(false);
    expect(layer.destroyed).toBe(true);
    modal.open(new FakeActor());
    send(3, 27);
    expect(modal.isOpen).toBe(false);
  });

  it('gives the other keys to its owner first', () => {
    const key = vi.fn(() => true);
    const modal = new ShellModal(key);
    modal.open(new FakeActor());
    expect(send(3, 65)).toBe(true);
    expect(key).toHaveBeenCalledTimes(1);
    modal.close();
  });
});
