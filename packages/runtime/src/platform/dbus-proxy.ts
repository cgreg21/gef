import type { ResourceScope } from '../resources/resource-scope.js';
import { gioCall } from './gio-call.js';

/** What a D-Bus proxy speaks to. */
export interface DBusTarget {
  /** The session bus by default. */
  readonly bus?: 'session' | 'system';
  readonly name: string;
  readonly path: string;
  /** The name by default. */
  readonly interface?: string;
  /** The description of the interface, as `<node><interface …>`: its properties are then checked. */
  readonly xml?: string;
  /** `Gio.DBusProxyFlags`. */
  readonly flags?: number;
}

/**
 * Creates a `Gio.DBusProxy` in the background, which never blocks the program. The scope owns it: disposing the scope
 * cancels the creation, or frees the proxy after what was connected to it since. Rejects when it is not created, also because the
 * scope was disposed: `scope.disposed` tells the two apart.
 */
export async function dbusProxy<Proxy = any>(Gio: any, target: DBusTarget, scope: ResourceScope): Promise<Proxy> {
  const cancellable = new Gio.Cancellable();
  scope.add(() => cancellable.cancel());
  const info = target.xml ? Gio.DBusNodeInfo.new_for_xml(target.xml).interfaces[0] : null;
  const proxy = await gioCall<any>(
    (done) => Gio.DBusProxy.new_for_bus(target.bus === 'system' ? Gio.BusType.SYSTEM : Gio.BusType.SESSION,
      target.flags ?? Gio.DBusProxyFlags.NONE, info, target.name, target.path, target.interface ?? target.name, cancellable, done),
    (_source, result) => Gio.DBusProxy.new_for_bus_finish(result));
  // At once when the scope was disposed meanwhile.
  scope.add(() => proxy.run_dispose?.());
  if (scope.disposed) throw new Error(`${target.name}: closed before it was ready`);
  return proxy;
}
