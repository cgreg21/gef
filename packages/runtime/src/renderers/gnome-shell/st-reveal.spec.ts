import { describe, expect, it, vi } from 'vitest';
import { signal } from '../../reactivity/signal.js';
import { createGtplRenderRuntime } from '../../rendering/gtpl-runtime.js';
import { createStRenderHost } from './st-render-host.js';

/** An actor with a place in its parent. */
class Placed {
  mapped = false;
  parent: Placed | null = null;
  y = [0, 0];
  allocated = true;
  stage: Placed | null = null;
  get_stage(): Placed | null { return this.stage; }
  readonly grab_key_focus = vi.fn();
  readonly handlers = new Map<number, [string, () => void]>();
  #next = 1;
  constructor(readonly props: Record<string, unknown> = {}) {}
  connect(name: string, callback: () => void): number { this.handlers.set(this.#next, [name, callback]); return this.#next++; }
  disconnect(id: number): void { this.handlers.delete(id); }
  emit(name: string): void { for (const [signalName, callback] of [...this.handlers.values()]) if (signalName === name) callback(); }
  set_property(name: string, value: unknown): void { this.props[name] = value; }
  add_child(child: Placed): void { child.parent = this; }
  get_parent(): Placed | null { return this.parent; }
  has_allocation(): boolean { return this.allocated; }
  get_allocation_box(): { y1: number; y2: number } { return { y1: this.y[0]!, y2: this.y[1]! }; }
  get_effect(): null { return null; }
  destroy(): void {}
}

const runtime = createGtplRenderRuntime(createStRenderHost({ BoxLayout: Placed, Label: Placed, Icon: Placed, Button: Placed, Bin: Placed, Widget: Placed } as never));

/** A row in a list that is taller than its scroll view. */
function rowAt(top: number, bottom: number, attributes: Record<string, unknown>): { row: Placed; ease: ReturnType<typeof vi.fn> } {
  const row = runtime.element('StButton', attributes as never, undefined) as unknown as Placed;
  row.y = [top, bottom];
  const [content, scroll] = [new Placed(), new Placed()];
  content.y = [10, 1000];
  content.add_child(row);
  scroll.add_child(content);
  const ease = vi.fn();
  Object.assign(scroll, { vscrollbar_policy: 1, vadjustment: { value: 100, upper: 1000, page_size: 200, ease } });
  return { row, ease };
}

describe('[scrollIntoView]', () => {
  it('scrolls as little as it takes, each time the value turns true', () => {
    const shown = signal(false);
    const { ease } = rowAt(340, 380, { scrollIntoView: runtime.bind(() => shown.get()) });
    expect(ease).not.toHaveBeenCalled();
    shown.set(true);
    expect(ease).toHaveBeenLastCalledWith(190, expect.anything());
  });

  it('goes back up to a row above, and leaves a visible row alone', () => {
    const [above, visible] = [signal(false), signal(false)];
    const first = rowAt(20, 60, { scrollIntoView: runtime.bind(() => above.get()) });
    const second = rowAt(140, 180, { scrollIntoView: runtime.bind(() => visible.get()) });
    above.set(true);
    visible.set(true);
    expect(first.ease).toHaveBeenCalledWith(30, expect.anything());
    expect(second.ease).not.toHaveBeenCalled();
  });

  it('waits for the place of a row that has just been added', () => {
    const shown = signal(false);
    const { row, ease } = rowAt(340, 380, { scrollIntoView: runtime.bind(() => shown.get()) });
    row.allocated = false;
    shown.set(true);
    expect(ease).not.toHaveBeenCalled();
    row.allocated = true;
    row.emit('notify::allocation');
    row.emit('notify::allocation');
    expect(ease).toHaveBeenCalledTimes(1);
  });

  it('waits for the next layout of a row whose style changes, even when its place stays the same', () => {
    const shown = signal(false);
    const { row, ease } = rowAt(340, 380, { scrollIntoView: runtime.bind(() => shown.get()) });
    const stage = row.stage = new Placed();
    row.allocated = false;
    shown.set(true);
    stage.emit('after-update');
    expect(ease).not.toHaveBeenCalled();
    row.allocated = true;
    stage.emit('after-update');
    expect(ease).toHaveBeenCalledTimes(1);
    expect(stage.handlers.size).toBe(0);
  });
});

describe('[autofocus]', () => {
  it('takes the keyboard when the element first appears', () => {
    const entry = runtime.element('StButton', { autofocus: true } as never, undefined) as unknown as Placed;
    entry.emit('notify::mapped');
    expect(entry.grab_key_focus).not.toHaveBeenCalled();
    entry.mapped = true;
    entry.emit('notify::mapped');
    entry.emit('notify::mapped');
    expect(entry.grab_key_focus).toHaveBeenCalledTimes(1);
    const plain = runtime.element('StButton', { autofocus: false } as never, undefined) as unknown as Placed;
    plain.mapped = true;
    plain.emit('notify::mapped');
    expect(plain.grab_key_focus).not.toHaveBeenCalled();
  });
});
