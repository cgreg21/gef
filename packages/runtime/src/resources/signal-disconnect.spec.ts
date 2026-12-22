import { describe, expect, it, vi } from 'vitest';
import { disconnect, removeAction } from './signal-disconnect.js';

function actor() {
  const handlers = new Map<string, () => void>();
  return {
    get_stage: () => null,
    connect: (signal: string, callback: () => void) => { handlers.set(signal, callback); return handlers.size; },
    disconnect: vi.fn(),
    destroy: () => handlers.get('destroy')?.(),
  };
}

describe('disconnect', () => {
  it('disconnects a living emitter once', () => {
    const emitter = actor();
    const cleanup = disconnect(emitter, 7);
    cleanup();
    cleanup();
    expect(emitter.disconnect).toHaveBeenCalledOnce();
    expect(emitter.disconnect).toHaveBeenCalledWith(7);
  });

  it('leaves a destroyed actor alone', () => {
    const emitter = actor();
    const cleanup = disconnect(emitter, 7);
    emitter.destroy();
    cleanup();
    expect(emitter.disconnect).not.toHaveBeenCalled();
  });
});

describe('removeAction', () => {
  it('removes an action only while the actor holds it', () => {
    const holder = { remove_action: vi.fn() };
    removeAction(holder, { get_actor: () => null });
    expect(holder.remove_action).not.toHaveBeenCalled();
    removeAction(holder, { get_actor: () => holder });
    expect(holder.remove_action).toHaveBeenCalledOnce();
  });
});
