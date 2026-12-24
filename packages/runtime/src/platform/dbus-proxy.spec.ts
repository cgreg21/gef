import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { dbusProxy } from './dbus-proxy.js';

function fakeGio() {
  const pending: (() => void)[] = [];
  const proxy = { run_dispose: vi.fn(), connect: vi.fn(() => 7), disconnect: vi.fn() };
  const calls: any[][] = [];
  const cancel = vi.fn();
  return {
    proxy, calls, cancel, answer: (): void => pending.shift()!(),
    Gio: {
      Cancellable: class { cancel = cancel; },
      BusType: { SYSTEM: 1, SESSION: 2 },
      DBusProxyFlags: { NONE: 0 },
      DBusNodeInfo: { new_for_xml: (xml: string) => ({ interfaces: [xml] }) },
      DBusProxy: {
        new_for_bus: (...args: any[]) => { calls.push(args); pending.push(() => args.at(-1)(null, 'result')); },
        new_for_bus_finish: vi.fn((): unknown => proxy),
      },
    },
  };
}

const target = { name: 'org.example.Thing', path: '/org/example/Thing' };

describe('dbusProxy', () => {
  it('asks for the interface on the right bus', async () => {
    const { Gio, calls, answer, proxy } = fakeGio();
    const scope = new ResourceScope();
    const opened = dbusProxy(Gio, { ...target, bus: 'system', interface: 'org.example.Other', xml: '<node/>', flags: 4 }, scope);
    answer();
    expect(await opened).toBe(proxy);
    expect(calls[0]!.slice(0, 6)).toEqual([1, 4, '<node/>', target.name, target.path, 'org.example.Other']);
    void dbusProxy(Gio, target, scope);
    expect(calls[1]!.slice(0, 6)).toEqual([2, 0, null, target.name, target.path, target.name]);
  });

  it('frees the proxy with the scope, after its signals', async () => {
    const { Gio, answer, proxy } = fakeGio();
    const scope = new ResourceScope();
    const opened = dbusProxy(Gio, target, scope);
    answer();
    scope.connect(await opened, 'g-signal', () => {});
    scope.dispose();
    expect(proxy.disconnect.mock.invocationCallOrder[0]!).toBeLessThan(proxy.run_dispose.mock.invocationCallOrder[0]!);
  });

  it('cancels the creation, and frees a proxy that comes too late', async () => {
    const { Gio, answer, proxy, cancel } = fakeGio();
    const scope = new ResourceScope();
    const opened = dbusProxy(Gio, target, scope);
    scope.dispose();
    expect(cancel).toHaveBeenCalledOnce();
    answer();
    await expect(opened).rejects.toThrow('closed');
    expect(proxy.run_dispose).toHaveBeenCalledOnce();
  });

  it('rejects when there is no such service', async () => {
    const { Gio, answer } = fakeGio();
    Gio.DBusProxy.new_for_bus_finish.mockImplementation(() => { throw new Error('no bus'); });
    const opened = dbusProxy(Gio, target, new ResourceScope());
    answer();
    await expect(opened).rejects.toThrow('no bus');
  });
});
