import { dbusProxy } from '../platform/dbus-proxy.js';
import { gioCall } from '../platform/gio-call.js';
import { ResourceScope } from '../resources/resource-scope.js';

const SERVICE = 'org.freedesktop.UPower';
const MANAGER = '/org/freedesktop/UPower';

/** The properties of a device, by their name in the library of UPower. */
const PROPERTIES = {
  kind: 'Type', is_present: 'IsPresent', is_rechargeable: 'IsRechargeable', percentage: 'Percentage', state: 'State',
  vendor: 'Vendor', model: 'Model', power_supply: 'PowerSupply', icon_name: 'IconName', time_to_full: 'TimeToFull',
  time_to_empty: 'TimeToEmpty', energy_rate: 'EnergyRate', capacity: 'Capacity',
} as const;

/** A battery, the mains, a mouse, a headset… Its properties are always the latest ones that UPower gave. */
export interface PowerDevice {
  readonly path: string;
  /** `Type` of UPower: 2 for a battery, 5 for a mouse, 17 for a headset… */
  readonly kind: number;
  readonly is_present: boolean;
  readonly is_rechargeable: boolean;
  /** From 0 to 100. */
  readonly percentage: number;
  /** `State` of UPower: 1 when it charges, 2 when it is in use, 4 when it is full… */
  readonly state: number;
  readonly vendor: string;
  readonly model: string;
  /** Whether it powers the computer. */
  readonly power_supply: boolean;
  readonly icon_name: string;
  /** In seconds; 0 when it is not known. */
  readonly time_to_full: number;
  readonly time_to_empty: number;
  /** In watts. */
  readonly energy_rate: number;
  /** What is left of its first capacity, from 0 to 100. */
  readonly capacity: number;
}

/** `added` and `removed` give the device; `changed` comes with both, and each time a property of a device changes. */
export type PowerDeviceSignal = 'added' | 'removed' | 'changed';
type Handler = (devices: PowerDevices, device: PowerDevice) => void;

/**
 * The devices of UPower, read over D-Bus in the background: the list of its own library frees them twice, and the
 * calls that wait for an answer stop the Shell meanwhile. Without UPower, there are simply no devices.
 */
export class PowerDevices {
  /** Resolves once the devices already there are in the list. */
  readonly ready: Promise<void>;
  readonly #scope = new ResourceScope();
  readonly #devices = new Map<string, { readonly scope: ResourceScope; device: PowerDevice | null }>();
  readonly #handlers = new Map<number, readonly [PowerDeviceSignal, Handler]>();
  #lastHandler = 0;

  constructor(private readonly Gio: any) {
    this.ready = this.#load().catch(() => {});
  }

  /** The devices known now. */
  get list(): PowerDevice[] {
    return [...this.#devices.values()].flatMap(({ device }) => device ?? []);
  }

  connect(signal: PowerDeviceSignal, handler: Handler): number {
    this.#handlers.set(++this.#lastHandler, [signal, handler]);
    return this.#lastHandler;
  }

  disconnect(id: number): void {
    this.#handlers.delete(id);
  }

  dispose(): void {
    this.#handlers.clear();
    for (const { scope } of this.#devices.values()) scope.dispose();
    this.#devices.clear();
    this.#scope.dispose();
  }

  #emit(signal: PowerDeviceSignal, device: PowerDevice): void {
    for (const [name, handler] of [...this.#handlers.values()]) if (name === signal) handler(this, device);
  }

  async #load(): Promise<void> {
    const manager = await dbusProxy(this.Gio, { bus: 'system', name: SERVICE, path: MANAGER }, this.#scope);
    this.#scope.connect(manager, 'g-signal', (_manager, _sender, signal, parameters) => {
      if (signal !== 'DeviceAdded' && signal !== 'DeviceRemoved') return;
      const [path] = parameters.deep_unpack();
      if (signal === 'DeviceAdded') void this.#add(path);
      else this.#remove(path);
    });
    const [paths] = await gioCall<[string[]]>(
      (done) => manager.call('EnumerateDevices', null, this.Gio.DBusCallFlags.NONE, -1, null, done),
      (source, result) => source.call_finish(result).deep_unpack());
    if (!this.#scope.disposed) await Promise.all(paths.map((path) => this.#add(path)));
  }

  /** A device that cannot be read is left out, rather than failing the others. */
  async #add(path: string): Promise<void> {
    if (this.#devices.has(path)) return;
    const scope = new ResourceScope();
    const entry: { readonly scope: ResourceScope; device: PowerDevice | null } = { scope, device: null };
    this.#devices.set(path, entry);
    try {
      const proxy = await dbusProxy(this.Gio, { bus: 'system', name: SERVICE, path, interface: `${SERVICE}.Device` }, scope);
      const device = entry.device = Object.defineProperties({ path }, Object.fromEntries(Object.entries(PROPERTIES).map(([name, property]) =>
        [name, { enumerable: true, get: () => proxy.get_cached_property(property)?.deep_unpack() }]))) as PowerDevice;
      scope.connect(proxy, 'g-properties-changed', () => this.#emit('changed', device));
      this.#emit('added', device);
      this.#emit('changed', device);
    } catch {
      if (this.#devices.get(path) === entry && !entry.device) this.#devices.delete(path);
    }
  }

  #remove(path: string): void {
    const entry = this.#devices.get(path);
    if (!entry) return;
    this.#devices.delete(path);
    if (entry.device) {
      this.#emit('removed', entry.device);
      this.#emit('changed', entry.device);
    }
    entry.scope.dispose();
  }
}
