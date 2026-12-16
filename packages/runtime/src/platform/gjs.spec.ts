import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { animateClutterActor, connectGObjectSignal, createGioTextFileReader, createGjsScheduler, subscribeDBusSignal, type GioFile } from './gjs.js';

function createGLib() {
  let nextId = 1;
  const callbacks = new Map<number, () => boolean>();
  const removed: number[] = [];
  return {
    glib: {
      PRIORITY_DEFAULT: 0,
      PRIORITY_DEFAULT_IDLE: 200,
      timeout_add: vi.fn((_priority: number, _interval: number, callback: () => boolean) => {
        const id = nextId++;
        callbacks.set(id, callback);
        return id;
      }),
      idle_add: vi.fn((_priority: number, callback: () => boolean) => {
        const id = nextId++;
        callbacks.set(id, callback);
        return id;
      }),
      source_remove: vi.fn((id: number) => { removed.push(id); callbacks.delete(id); }),
    },
    callbacks,
    removed,
  };
}

describe('GJS platform helpers', () => {
  it('reads GIO file contents asynchronously as UTF-8 and surfaces decoding errors', async () => {
    const file = {
      load_contents_async: vi.fn((_cancellable, callback) => callback(file, {})),
      load_contents_finish: vi.fn((_result: unknown) =>
        [true, new TextEncoder().encode('ram\n'), null] as const),
    };
    const readTextFile = createGioTextFileReader({ File: { new_for_path: vi.fn(() => file) } });

    await expect(readTextFile('/proc/meminfo')).resolves.toBe('ram\n');
    expect(file.load_contents_async).toHaveBeenCalledWith(null, expect.any(Function));

    const invalidFile: GioFile = {
      load_contents_async: (_cancellable, callback) => callback(invalidFile, {}),
      load_contents_finish: () => [true, new Uint8Array([0xff]), null] as const,
    };
    await expect(createGioTextFileReader({ File: { new_for_path: () => invalidFile } })('/bad-utf8'))
      .rejects.toThrow();
  });

  it('runs a timeout once and does not remove an already completed source', () => {
    const { glib, callbacks, removed } = createGLib();
    const callback = vi.fn();
    const cancel = createGjsScheduler(glib).timeout(100, callback);
    expect(callbacks.get(1)?.()).toBe(false);
    expect(callback).toHaveBeenCalledOnce();
    cancel();
    expect(removed).toEqual([]);
  });

  it('cancels an interval and owns it in a resource scope', () => {
    const { glib, callbacks, removed } = createGLib();
    const scope = new ResourceScope();
    const callback = vi.fn();
    createGjsScheduler(glib).interval(50, callback, scope);
    expect(callbacks.get(1)?.()).toBe(true);
    scope.dispose();
    expect(removed).toEqual([1]);
    expect(callbacks.get(1)).toBeUndefined();
  });

  it('schedules idle work and supports explicit cancellation', () => {
    const { glib, callbacks, removed } = createGLib();
    const callback = vi.fn();
    const cancel = createGjsScheduler(glib).idle(callback);
    cancel();
    expect(removed).toEqual([1]);
    expect(callbacks.get(1)).toBeUndefined();
  });

  it('subscribes to D-Bus signals with scoped unsubscription', () => {
    const connection = { signal_subscribe: vi.fn(() => 12), signal_unsubscribe: vi.fn() };
    const scope = new ResourceScope();
    const unsubscribe = subscribeDBusSignal(connection, {
      interfaceName: 'org.example.Service', member: 'Changed',
    }, vi.fn(), scope);
    scope.dispose();
    unsubscribe();
    expect(connection.signal_subscribe).toHaveBeenCalledWith(
      null, 'org.example.Service', 'Changed', null, null, 0, expect.any(Function),
    );
    expect(connection.signal_unsubscribe).toHaveBeenCalledWith(12);
    expect(connection.signal_unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('cancels Clutter transitions when their scope is disposed', () => {
    const actor = { ease: vi.fn(), remove_transition: vi.fn() };
    const scope = new ResourceScope();
    animateClutterActor(actor, { property: 'opacity', value: 0, duration: 120 }, scope);
    expect(actor.ease).toHaveBeenCalledWith({ opacity: 0, duration: 120 });
    scope.dispose();
    expect(actor.remove_transition).toHaveBeenCalledWith('opacity');
    expect(actor.remove_transition).toHaveBeenCalledTimes(1);
  });

  it('removes underscore-named transitions by their dashed Clutter name', () => {
    const actor = { ease: vi.fn(), remove_transition: vi.fn() };
    const cancel = animateClutterActor(actor, { property: 'translation_y', value: -8, duration: 80 });
    expect(actor.ease).toHaveBeenCalledWith({ translation_y: -8, duration: 80 });
    cancel();
    expect(actor.remove_transition).toHaveBeenCalledWith('translation-y');
  });

  it('connects a GObject signal and disconnects it once with its scope', () => {
    const source = { connect: vi.fn(() => 7), disconnect: vi.fn() };
    const scope = new ResourceScope();
    const disconnect = connectGObjectSignal(source, 'notify::visible', vi.fn(), scope);
    scope.dispose();
    disconnect();
    expect(source.connect).toHaveBeenCalledWith('notify::visible', expect.any(Function));
    expect(source.disconnect).toHaveBeenCalledWith(7);
    expect(source.disconnect).toHaveBeenCalledTimes(1);
  });
});
