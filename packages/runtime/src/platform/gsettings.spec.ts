import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import {
  bindGSettingsBoolean, bindGSettingsInt, bindGSettingsIntMap, bindGSettingsString, bindGSettingsStringMap, bindGSettingsStrv,
  bindGSettingsVariant, equalUnpackedVariants,
} from './gsettings.js';

function createSettings(initial: boolean) {
  let value = initial;
  let callback: (() => void) | undefined;
  return {
    get_boolean: vi.fn(() => value),
    set_boolean: vi.fn((_key: string, next: boolean) => { value = next; callback?.(); }),
    connect: vi.fn((_signal: string, listener: () => void) => { callback = listener; return 9; }),
    disconnect: vi.fn(() => { callback = undefined; }),
    change(next: boolean) { value = next; callback?.(); },
  };
}

describe('GSettings reactive binding', () => {
  it('reflects external changes and persists signal writes', () => {
    const settings = createSettings(false);
    const value = bindGSettingsBoolean(settings, 'enabled');
    expect(value.get()).toBe(false);
    settings.change(true);
    expect(value.get()).toBe(true);
    value.set(false);
    expect(settings.set_boolean).toHaveBeenCalledWith('enabled', false);
    value.dispose();
  });
  it('disconnects and stops writing when its scope is disposed', () => {
    const settings = createSettings(false);
    const scope = new ResourceScope();
    const value = bindGSettingsBoolean(settings, 'enabled', scope);
    scope.dispose();
    value.set(true);
    expect(settings.disconnect).toHaveBeenCalledWith(9);
    expect(settings.set_boolean).not.toHaveBeenCalled();
  });

  it('supports integer, string and string-array settings', () => {
    const values = new Map<string, number | string | string[]>([
      ['count', 3], ['title', 'GEF'], ['items', ['one']],
    ]);
    const callbacks = new Map<string, () => void>();
    const settings = {
      connect: vi.fn((signal: string, callback: () => void) => {
        callbacks.set(signal, callback);
        return callbacks.size;
      }),
      disconnect: vi.fn(),
      get_int: (key: string) => values.get(key) as number,
      set_int: (key: string, value: number) => { values.set(key, value); callbacks.get(`changed::${key}`)?.(); },
      get_string: (key: string) => values.get(key) as string,
      set_string: (key: string, value: string) => { values.set(key, value); callbacks.get(`changed::${key}`)?.(); },
      get_strv: (key: string) => values.get(key) as string[],
      set_strv: (key: string, value: string[]) => { values.set(key, value); callbacks.get(`changed::${key}`)?.(); },
    };
    const count = bindGSettingsInt(settings, 'count');
    const title = bindGSettingsString(settings, 'title');
    const items = bindGSettingsStrv(settings, 'items');
    count.set(4);
    title.set('Framework');
    items.set(['one', 'two']);
    expect(values.get('count')).toBe(4);
    expect(values.get('title')).toBe('Framework');
    expect(values.get('items')).toEqual(['one', 'two']);
    count.dispose();
    title.dispose();
    items.dispose();
  });

  it('compares string-array settings by value when reads return new arrays', () => {
    let stored = ['one'];
    let changed: (() => void) | undefined;
    const set = vi.fn((_key: string, next: string[]) => {
      stored = [...next];
      changed?.();
    });
    const settings = {
      connect: vi.fn((_signal: string, callback: () => void) => { changed = callback; return 1; }),
      disconnect: vi.fn(),
      get_strv: vi.fn(() => [...stored]),
      set_strv: set,
    };
    const value = bindGSettingsStrv(settings, 'items');

    stored = ['external'];
    changed?.();
    expect(value.get()).toEqual(['external']);
    expect(set).not.toHaveBeenCalled();

    value.set(['local']);
    expect(stored).toEqual(['local']);
    expect(set).toHaveBeenCalledTimes(1);
    value.dispose();
  });

  it('rejects invalid key names', () => {
    expect(() => bindGSettingsBoolean(createSettings(false), 'Not A Key')).toThrow(/Invalid GSettings key/);
  });
});

describe('GSettings variant binding', () => {
  class FakeVariant {
    constructor(readonly signature: string, readonly value: unknown) {}
    recursiveUnpack() { return structuredClone(this.value); }
  }
  const GLib = { Variant: FakeVariant };

  function createVariantSettings(initial: Record<string, unknown>) {
    const stored = new Map<string, FakeVariant>(Object.entries(initial).map(([key, value]) => [key, new FakeVariant('?', value)]));
    const callbacks = new Map<string, () => void>();
    return {
      stored,
      connect: vi.fn((signal: string, callback: () => void) => { callbacks.set(signal, callback); return callbacks.size; }),
      disconnect: vi.fn(),
      get_value: vi.fn((key: string) => stored.get(key)!),
      set_value: vi.fn((key: string, value: FakeVariant) => { stored.set(key, value); callbacks.get(`changed::${key}`)?.(); return true; }),
      change(key: string, value: unknown) { stored.set(key, new FakeVariant('?', value)); callbacks.get(`changed::${key}`)?.(); },
    };
  }

  it('reads, writes and follows a{si}, a{ss} and nested dictionary keys', () => {
    const settings = createVariantSettings({
      'positions': { files: 2 },
      'labels': { files: 'Files' },
      'layouts': { main: { x: 1 } },
    });
    const positions = bindGSettingsIntMap(settings, 'positions', GLib);
    const labels = bindGSettingsStringMap(settings, 'labels', GLib);
    const layouts = bindGSettingsVariant<Record<string, Record<string, number>>>(settings, 'layouts', 'a{sa{si}}', GLib);

    expect(positions.get()).toEqual({ files: 2 });
    positions.set({ files: 2, terminal: 3 });
    expect(settings.stored.get('positions')).toMatchObject({ signature: 'a{si}', value: { files: 2, terminal: 3 } });
    labels.set({ files: 'Fichiers' });
    expect(settings.stored.get('labels')).toMatchObject({ signature: 'a{ss}', value: { files: 'Fichiers' } });
    settings.change('layouts', { main: { x: 4 } });
    expect(layouts.get()).toEqual({ main: { x: 4 } });

    positions.dispose();
    labels.dispose();
    layouts.dispose();
  });

  it('does not write back structurally equal values', () => {
    const settings = createVariantSettings({ positions: { files: 2 } });
    const positions = bindGSettingsIntMap(settings, 'positions', GLib);
    positions.set({ files: 2 });
    settings.change('positions', { files: 2 });
    expect(settings.set_value).not.toHaveBeenCalled();
    positions.dispose();
  });

  it('rejects invalid signatures and compares unpacked values structurally', () => {
    const settings = createVariantSettings({ positions: {} });
    expect(() => bindGSettingsVariant(settings, 'positions', 'a{s i}', GLib)).toThrow('Invalid GVariant signature');
    expect(equalUnpackedVariants({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(equalUnpackedVariants({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(equalUnpackedVariants([1], { 0: 1 })).toBe(false);
  });
});
