import { ResourceScope } from '../resources/resource-scope.js';
import type { GjsScheduler } from './gjs.js';
import { effect } from '../reactivity/signal.js';

export interface LinuxCpuInfo {
  /** CPU busy percentage since the previous sample; null for the first sample. */
  readonly usagePercent: number | null;
}

export interface LinuxMemoryInfo {
  readonly totalBytes: number;
  readonly availableBytes: number;
  readonly usedBytes: number;
  readonly swapTotalBytes: number;
  readonly swapFreeBytes: number;
}

export interface LinuxSystemInfo {
  readonly cpu: LinuxCpuInfo;
  readonly memory: LinuxMemoryInfo;
}

export interface LinuxSystemInfoReader {
  read(): Promise<LinuxSystemInfo>;
}

export interface LinuxSystemInfoWatchOptions {
  readonly intervalMilliseconds: number;
  readonly onInfo: (info: LinuxSystemInfo) => void;
  readonly onError: (error: unknown) => void;
  /**
   * Polls only while this returns true, for example `gtkWidgetMapped(widget)` or
   * `clutterActorMapped(actor)`: a closed menu or a hidden widget then costs no CPU.
   * Reading resumes at once when it becomes true again.
   */
  readonly active?: () => boolean;
}

export type ReadSystemTextFile = (path: string) => Promise<string>;

export type LinuxNetworkInterfaceState =
  | 'unknown'
  | 'notpresent'
  | 'down'
  | 'lowerlayerdown'
  | 'testing'
  | 'dormant'
  | 'up';

export interface LinuxNetworkInterfaceInfo {
  readonly name: string;
  readonly state: LinuxNetworkInterfaceState;
  /** `null` when the interface has no link-layer address (WireGuard, tun/tap, some VPNs). */
  readonly hardwareAddress: string | null;
  readonly receivedBytes: number;
  readonly receivedPackets: number;
  readonly receiveErrors: number;
  readonly receivedDroppedPackets: number;
  readonly transmittedBytes: number;
  readonly transmittedPackets: number;
  readonly transmitErrors: number;
  readonly transmittedDroppedPackets: number;
}

export interface LinuxNetworkInfo {
  readonly interfaces: readonly LinuxNetworkInterfaceInfo[];
}

export interface LinuxNetworkInfoReader {
  read(): Promise<LinuxNetworkInfo>;
}

type LinuxNetworkCounters = Omit<LinuxNetworkInterfaceInfo, 'state' | 'hardwareAddress'>;

const linuxNetworkStates: readonly LinuxNetworkInterfaceState[] = [
  'unknown', 'notpresent', 'down', 'lowerlayerdown', 'testing', 'dormant', 'up',
];

function isLinuxNetworkInterfaceState(value: string): value is LinuxNetworkInterfaceState {
  return linuxNetworkStates.includes(value as LinuxNetworkInterfaceState);
}

function parseLinuxNetworkCounters(contents: string): LinuxNetworkCounters[] {
  const rows = contents.split(/\r?\n/).slice(2).filter((line) => line.trim().length > 0);
  if (rows.length === 0) throw new Error('Linux /proc/net/dev did not include any interface counters.');

  const names = new Set<string>();
  return rows.map((line) => {
    const separator = line.lastIndexOf(':');
    const name = separator < 0 ? '' : line.slice(0, separator).trim();
    const values = separator < 0 ? [] : line.slice(separator + 1).trim().split(/\s+/).map(Number);
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\0') ||
      names.has(name) || values.length !== 16 ||
      values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
      throw new Error(`Linux /proc/net/dev contains invalid counters for interface "${name}".`);
    }
    names.add(name);
    return {
      name,
      receivedBytes: values[0]!,
      receivedPackets: values[1]!,
      receiveErrors: values[2]!,
      receivedDroppedPackets: values[3]!,
      transmittedBytes: values[8]!,
      transmittedPackets: values[9]!,
      transmitErrors: values[10]!,
      transmittedDroppedPackets: values[11]!,
    };
  });
}

export interface LinuxNetworkInfoReaderOptions {
  /**
   * Recognises the error raised when a sysfs file no longer exists. Interfaces that disappear between the
   * `/proc/net/dev` read and their sysfs reads are skipped instead of failing the whole sample.
   */
  readonly isMissingFileError?: (error: unknown) => boolean;
}

/** Default detection of a missing file for Node.js (`ENOENT`) and GJS (`Gio.IOErrorEnum.NOT_FOUND`) errors. */
export function isMissingSystemFileError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; message?: unknown };
  if (candidate.code === 'ENOENT') return true;
  return typeof candidate.message === 'string' && /no such file or directory/i.test(candidate.message);
}

/** Reads Linux interface states and cumulative traffic counters from procfs/sysfs. */
export function createLinuxNetworkInfoReader(
  readTextFile: ReadSystemTextFile,
  options: LinuxNetworkInfoReaderOptions = {},
): LinuxNetworkInfoReader {
  const isMissing = options.isMissingFileError ?? isMissingSystemFileError;
  return {
    async read() {
      const counters = parseLinuxNetworkCounters(await readTextFile('/proc/net/dev'));
      const interfaces = await Promise.all(counters.map(async (networkInterface): Promise<LinuxNetworkInterfaceInfo | undefined> => {
        const basePath = `/sys/class/net/${networkInterface.name}`;
        let stateContents: string;
        let addressContents: string;
        try {
          [stateContents, addressContents] = await Promise.all([
            readTextFile(`${basePath}/operstate`),
            readTextFile(`${basePath}/address`),
          ]);
        } catch (error) {
          if (isMissing(error)) return undefined;
          throw error;
        }
        const state = stateContents.trim();
        const hardwareAddress = addressContents.trim();
        if (!isLinuxNetworkInterfaceState(state)) {
          throw new Error(`Linux network interface "${networkInterface.name}" has an invalid operational state.`);
        }
        return { ...networkInterface, state, hardwareAddress: hardwareAddress || null };
      }));
      return { interfaces: interfaces.filter((entry): entry is LinuxNetworkInterfaceInfo => entry !== undefined) };
    },
  };
}

export interface GioFilesystemInfo {
  has_attribute(name: string): boolean;
  get_attribute_uint64(name: string): number;
  get_attribute_string(name: string): string | null;
}

export interface GioFilesystemFile {
  query_filesystem_info_async(
    attributes: string,
    priority: number,
    cancellable: null,
    callback: (source: GioFilesystemFile, result: unknown) => void,
  ): void;
  query_filesystem_info_finish(result: unknown): GioFilesystemInfo;
}

export interface GioFilesystemNamespace {
  readonly File: {
    new_for_path(path: string): GioFilesystemFile;
  };
}

export interface GioDiskInfo {
  readonly path: string;
  readonly filesystemType: string | null;
  readonly totalBytes: number;
  readonly freeBytes: number;
  readonly usedBytes: number;
  readonly usagePercent: number;
}

/** Reads capacity for the filesystem containing an absolute path via GIO. */
export function readGioDiskInfo(Gio: GioFilesystemNamespace, path: string): Promise<GioDiskInfo> {
  if (!path.startsWith('/')) return Promise.reject(new TypeError('Disk information path must be absolute.'));
  const attributes = 'filesystem::size,filesystem::free,filesystem::type';
  return new Promise((resolve, reject) => {
    const file = Gio.File.new_for_path(path);
    file.query_filesystem_info_async(attributes, 0, null, (source, result) => {
      try {
        const info = source.query_filesystem_info_finish(result);
        const required = ['filesystem::size', 'filesystem::free'] as const;
        for (const name of required) {
          if (!info.has_attribute(name)) throw new Error(`GIO filesystem info is missing "${name}".`);
        }
        const totalBytes = info.get_attribute_uint64('filesystem::size');
        const freeBytes = info.get_attribute_uint64('filesystem::free');
        if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0 ||
          !Number.isSafeInteger(freeBytes) || freeBytes < 0 || freeBytes > totalBytes) {
          throw new Error('GIO filesystem capacity attributes contain invalid byte counts.');
        }
        resolve({
          path,
          filesystemType: info.has_attribute('filesystem::type')
            ? info.get_attribute_string('filesystem::type')
            : null,
          totalBytes,
          freeBytes,
          usedBytes: totalBytes - freeBytes,
          usagePercent: (100 * (totalBytes - freeBytes)) / totalBytes,
        });
      } catch (error) {
        reject(error);
      }
    });
  });
}

interface CpuCounters {
  readonly total: number;
  readonly idle: number;
}

function parseCpuCounters(contents: string): CpuCounters {
  const line = contents.split('\n').find((entry) => /^cpu\s/.test(entry));
  if (!line) throw new Error('Linux /proc/stat did not include aggregate CPU counters.');
  const values = line.trim().split(/\s+/).slice(1).map(Number);
  if (values.length < 4 || values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('Linux /proc/stat contains invalid aggregate CPU counters.');
  }
  return {
    total: values.slice(0, 8).reduce((sum, value) => sum + value, 0),
    idle: (values[3] ?? 0) + (values[4] ?? 0),
  };
}

function parseMemory(contents: string): LinuxMemoryInfo {
  const values = new Map<string, number>();
  for (const line of contents.split('\n')) {
    const match = /^([A-Za-z_]+):\s+(\d+)\s+kB$/.exec(line);
    if (match) values.set(match[1]!, Number(match[2]) * 1024);
  }

  const totalBytes = values.get('MemTotal');
  const availableBytes = values.get('MemAvailable');
  const swapTotalBytes = values.get('SwapTotal');
  const swapFreeBytes = values.get('SwapFree');
  if (totalBytes === undefined || availableBytes === undefined ||
    swapTotalBytes === undefined || swapFreeBytes === undefined) {
    throw new Error('Linux /proc/meminfo is missing required memory counters.');
  }
  if (availableBytes > totalBytes || swapFreeBytes > swapTotalBytes) {
    throw new Error('Linux /proc/meminfo contains inconsistent memory counters.');
  }
  return {
    totalBytes,
    availableBytes,
    usedBytes: totalBytes - availableBytes,
    swapTotalBytes,
    swapFreeBytes,
  };
}

/** Reads Linux CPU and memory counters from procfs using the supplied file reader. */
export function createLinuxSystemInfoReader(readTextFile: ReadSystemTextFile): LinuxSystemInfoReader {
  let previousCpu: CpuCounters | undefined;
  return {
    async read() {
      const [stat, meminfo] = await Promise.all([
        readTextFile('/proc/stat'),
        readTextFile('/proc/meminfo'),
      ]);
      const currentCpu = parseCpuCounters(stat);
      const memory = parseMemory(meminfo);
      let usagePercent: number | null = null;
      if (previousCpu) {
        const totalDelta = currentCpu.total - previousCpu.total;
        const idleDelta = currentCpu.idle - previousCpu.idle;
        if (totalDelta > 0) usagePercent = Math.min(100, Math.max(0, 100 * (1 - idleDelta / totalDelta)));
      }
      previousCpu = currentCpu;
      return {
        cpu: { usagePercent },
        memory,
      };
    },
  };
}

/** Polls CPU/RAM readings without overlapping I/O and stops with its resource scope. */
export function watchLinuxSystemInfo(
  reader: LinuxSystemInfoReader,
  scheduler: GjsScheduler,
  options: LinuxSystemInfoWatchOptions,
  scope?: ResourceScope,
): () => void {
  if (!Number.isInteger(options.intervalMilliseconds) || options.intervalMilliseconds < 1) {
    throw new RangeError('System information polling interval must be a positive integer in milliseconds.');
  }

  let active = true;
  let inFlight = false;
  const sample = async () => {
    if (!active || inFlight) return;
    inFlight = true;
    try {
      const info = await reader.read();
      if (active) options.onInfo(info);
    } catch (error) {
      if (active) options.onError(error);
    } finally {
      inFlight = false;
    }
  };
  let cancelInterval: (() => void) | undefined;
  const start = (): void => {
    if (cancelInterval) return;
    cancelInterval = scheduler.interval(options.intervalMilliseconds, () => { void sample(); });
    void sample();
  };
  const pause = (): void => {
    cancelInterval?.();
    cancelInterval = undefined;
  };
  const isActive = options.active;
  const stopFollowing = isActive ? effect(() => { if (isActive()) start(); else pause(); }) : undefined;
  if (!isActive) start();
  const stop = () => {
    if (!active) return;
    active = false;
    stopFollowing?.();
    pause();
  };
  scope?.add(stop);
  return stop;
}

export interface UPowerVariant {
  deep_unpack(): unknown;
}

export interface UPowerDisplayDevice {
  get_cached_property(name: string): UPowerVariant | null;
}

export interface UPowerGioNamespace {
  readonly BusType: { readonly SYSTEM: unknown };
  readonly DBusProxyFlags: { readonly NONE: unknown };
  readonly DBusProxy: {
    new_for_bus(
      busType: unknown,
      flags: unknown,
      info: null,
      name: string,
      objectPath: string,
      interfaceName: string,
      cancellable: null,
      callback: (source: unknown, result: unknown) => void,
    ): void;
    new_for_bus_finish(result: unknown): UPowerDisplayDevice;
  };
}

/** Creates the asynchronous UPower display-device proxy on the system bus. */
export function createUPowerDisplayDeviceProxy(Gio: UPowerGioNamespace): Promise<UPowerDisplayDevice> {
  return new Promise((resolve, reject) => {
    Gio.DBusProxy.new_for_bus(
      Gio.BusType.SYSTEM,
      Gio.DBusProxyFlags.NONE,
      null,
      'org.freedesktop.UPower',
      '/org/freedesktop/UPower/devices/DisplayDevice',
      'org.freedesktop.UPower.Device',
      null,
      (_source, result) => {
        try {
          resolve(Gio.DBusProxy.new_for_bus_finish(result));
        } catch (error) {
          reject(error);
        }
      },
    );
  });
}

export type UPowerBatteryState =
  | 'unknown'
  | 'charging'
  | 'discharging'
  | 'empty'
  | 'fully-charged'
  | 'pending-charge'
  | 'pending-discharge';

export interface UPowerBatteryInfo {
  readonly isPresent: boolean;
  readonly percentage: number;
  readonly state: UPowerBatteryState;
  readonly timeToEmptySeconds: number | null;
  readonly timeToFullSeconds: number | null;
}

function readUPowerProperty(device: UPowerDisplayDevice, name: string): unknown {
  const variant = device.get_cached_property(name);
  if (!variant) throw new Error(`UPower DisplayDevice has no cached "${name}" property.`);
  return variant.deep_unpack();
}

/** Reads cached properties from UPower's org.freedesktop.UPower.DisplayDevice proxy. */
export function readUPowerBatteryInfo(device: UPowerDisplayDevice): UPowerBatteryInfo | null {
  const isPresent = readUPowerProperty(device, 'IsPresent');
  if (typeof isPresent !== 'boolean') throw new Error('UPower IsPresent must be a boolean.');
  if (!isPresent) return null;

  const percentage = readUPowerProperty(device, 'Percentage');
  const state = readUPowerProperty(device, 'State');
  const timeToEmpty = readUPowerProperty(device, 'TimeToEmpty');
  const timeToFull = readUPowerProperty(device, 'TimeToFull');
  if (typeof percentage !== 'number' || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new Error('UPower Percentage must be a finite value between 0 and 100.');
  }
  if (typeof state !== 'number' || !Number.isInteger(state) || state < 0 || state > 6) {
    throw new Error('UPower State must be an integer from 0 to 6.');
  }
  if (typeof timeToEmpty !== 'number' || timeToEmpty < 0 ||
    typeof timeToFull !== 'number' || timeToFull < 0) {
    throw new Error('UPower time estimates must be non-negative numbers.');
  }
  const states: readonly UPowerBatteryState[] = [
    'unknown', 'charging', 'discharging', 'empty', 'fully-charged', 'pending-charge', 'pending-discharge',
  ];
  return {
    isPresent,
    percentage,
    state: states[state]!,
    timeToEmptySeconds: timeToEmpty > 0 ? timeToEmpty : null,
    timeToFullSeconds: timeToFull > 0 ? timeToFull : null,
  };
}

export interface LinuxGpuPciId {
  readonly cardIndex: number;
  readonly vendorId: string;
  readonly deviceId: string;
}

function parsePciId(value: string, label: string): string {
  const normalized = value.trim().toLowerCase();
  if (!/^0x[0-9a-f]{4}$/.test(normalized)) throw new Error(`Linux GPU ${label} must be a 16-bit hexadecimal sysfs ID.`);
  return normalized.slice(2);
}

/** Reads the PCI vendor and device IDs for one DRM card; it does not guess a marketing model name. */
export async function readLinuxGpuPciId(
  readTextFile: ReadSystemTextFile,
  cardIndex = 0,
): Promise<LinuxGpuPciId> {
  if (!Number.isInteger(cardIndex) || cardIndex < 0) throw new RangeError('GPU card index must be a non-negative integer.');
  const base = `/sys/class/drm/card${cardIndex}/device`;
  const [vendor, device] = await Promise.all([
    readTextFile(`${base}/vendor`),
    readTextFile(`${base}/device`),
  ]);
  return {
    cardIndex,
    vendorId: parsePciId(vendor, 'vendor ID'),
    deviceId: parsePciId(device, 'device ID'),
  };
}

