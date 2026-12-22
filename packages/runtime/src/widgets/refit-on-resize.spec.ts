import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refitOnResize } from './refit-on-resize.js';

describe('refitOnResize', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function setup() {
    const handlers = new Map<string, () => void>();
    const cleanups: Array<() => void> = [];
    const refit = vi.fn();
    refitOnResize({
      connect: (_object, signal, callback) => handlers.set(signal, callback),
      onCleanup: (callback) => { cleanups.push(callback); },
    }, {}, refit);
    return { emit: (signal: string) => handlers.get(signal)!(), dispose: () => cleanups.forEach((run) => run()), refit };
  }

  it('refits once, after the layout that changed the size', () => {
    const { emit, refit } = setup();
    emit('notify::width');
    emit('notify::height');
    expect(refit).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(refit).toHaveBeenCalledTimes(1);
    emit('notify::width');
    vi.runAllTimers();
    expect(refit).toHaveBeenCalledTimes(2);
  });

  it('refits at once when the actor is shown, and never after the widget is removed', () => {
    const { emit, dispose, refit } = setup();
    emit('notify::mapped');
    expect(refit).toHaveBeenCalledTimes(1);
    emit('notify::width');
    dispose();
    vi.runAllTimers();
    expect(refit).toHaveBeenCalledTimes(1);
  });
});
