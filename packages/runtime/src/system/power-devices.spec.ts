import { describe, expect, it, vi } from 'vitest';
import { PowerDevices } from './power-devices.js';

class FakeProxy {
  readonly handlers = new Map<number, [string, (...args: any[]) => void]>();
  readonly run_dispose = vi.fn();
  constructor(readonly properties: Record<string, unknown>, private readonly paths: string[] = []) {}
  connect(signal: string, handler: (...args: any[]) => void): number { this.handlers.set(this.handlers.size + 1, [signal, handler]); return this.handlers.size; }
  disconnect(id: number): void { this.handlers.delete(id); }
  emit(signal: string, ...args: any[]): void { for (const [name, handler] of [...this.handlers.values()]) if (name === signal) handler(this, ...args); }
  get_cached_property(name: string): unknown { return name in this.properties ? { deep_unpack: () => this.properties[name] } : null; }
  call(...args: any[]): void { args.at(-1)(this, 'reply'); }
  call_finish(): unknown { return { deep_unpack: () => [this.paths] }; }
}

function fakeUPower(devices: Record<string, FakeProxy>, listed = Object.keys(devices)) {
  const manager = new FakeProxy({}, listed);
  const Gio = {
    Cancellable: class { cancel(): void {} },
    BusType: { SYSTEM: 1, SESSION: 2 }, DBusProxyFlags: { NONE: 0 }, DBusCallFlags: { NONE: 0 },
    DBusProxy: {
      new_for_bus: (...args: any[]) => queueMicrotask(() => args.at(-1)(null, args[4])),
      new_for_bus_finish: (path: string) => {
        const proxy = path === '/org/freedesktop/UPower' ? manager : devices[path];
        if (!proxy) throw new Error('gone');
        return proxy;
      },
    },
  };
  const signal = (name: string, path: string): void => manager.emit('g-signal', null, name, { deep_unpack: () => [path] });
  return { Gio, manager, signal };
}

describe('PowerDevices', () => {
  it('lists the devices once they are read, without the ones that cannot be', async () => {
    const { Gio } = fakeUPower({ '/a': new FakeProxy({ Type: 2, Percentage: 80, PowerSupply: true }), '/b': new FakeProxy({ Type: 5, Model: 'M1' }) }, ['/a', '/gone', '/b']);
    const devices = new PowerDevices(Gio);
    const added = vi.fn();
    devices.connect('added', (_devices, device) => added(device.path));
    expect(devices.list).toEqual([]);
    await devices.ready;
    expect(devices.list.map(({ path, kind, percentage, model }) => [path, kind, percentage, model])).toEqual([['/a', 2, 80, undefined], ['/b', 5, undefined, 'M1']]);
    expect(added.mock.calls).toEqual([['/a'], ['/b']]);
  });

  it('follows the levels, and the devices that come and go', async () => {
    const mouse = new FakeProxy({ Percentage: 40 });
    const { Gio, signal } = fakeUPower({ '/mouse': mouse }, []);
    const devices = new PowerDevices(Gio);
    await devices.ready;
    const seen: string[] = [];
    for (const name of ['added', 'removed', 'changed'] as const) devices.connect(name, (_devices, device) => seen.push(`${name} ${device.percentage}`));
    signal('DeviceAdded', '/mouse');
    await vi.waitFor(() => expect(devices.list).toHaveLength(1));
    mouse.properties['Percentage'] = 39;
    mouse.emit('g-properties-changed');
    signal('DeviceRemoved', '/mouse');
    expect(seen).toEqual(['added 40', 'changed 40', 'changed 39', 'removed 39', 'changed 39']);
    expect(devices.list).toEqual([]);
    expect(mouse.run_dispose).toHaveBeenCalledOnce();
    expect(mouse.handlers.size).toBe(0);
  });

  it('forgets a device removed while it is read, and everything once disposed', async () => {
    const [slow, known] = [new FakeProxy({}), new FakeProxy({})];
    const { Gio, manager, signal } = fakeUPower({ '/slow': slow, '/known': known }, ['/known']);
    const devices = new PowerDevices(Gio);
    await devices.ready;
    const added = vi.fn();
    devices.connect('added', added);
    signal('DeviceAdded', '/slow');
    signal('DeviceRemoved', '/slow');
    await vi.waitFor(() => expect(slow.run_dispose).toHaveBeenCalled());
    expect(added).not.toHaveBeenCalled();
    devices.dispose();
    expect([known, manager].map(({ run_dispose, handlers }) => [run_dispose.mock.calls.length, handlers.size])).toEqual([[1, 0], [1, 0]]);
  });

  it('has no devices without UPower', async () => {
    const { Gio } = fakeUPower({});
    Gio.DBusProxy.new_for_bus_finish = () => { throw new Error('no UPower'); };
    const devices = new PowerDevices(Gio);
    await devices.ready;
    expect(devices.list).toEqual([]);
  });
});
