import { describe, expect, it, vi } from 'vitest';
import { createLinuxSystemInfoReader, createUPowerDisplayDeviceProxy, readLinuxGpuPciId, readUPowerBatteryInfo } from './system-info.js';

const meminfo = [
  'MemTotal:       1000 kB',
  'MemAvailable:    400 kB',
  'SwapTotal:       500 kB',
  'SwapFree:        300 kB',
].join('\n');

describe('Linux system information helpers', () => {
  it('samples CPU utilization over time and parses memory counters', async () => {
    const stats = ['cpu 100 0 50 850 0 0 0 0 50 10', 'cpu 150 0 70 880 0 0 0 0 80 20'];
    const readTextFile = vi.fn(async (path: string) => path === '/proc/stat' ? stats.shift()! : meminfo);
    const reader = createLinuxSystemInfoReader(readTextFile);

    expect(await reader.read()).toEqual({
      cpu: { usagePercent: null },
      memory: {
        totalBytes: 1024000,
        availableBytes: 409600,
        usedBytes: 614400,
        swapTotalBytes: 512000,
        swapFreeBytes: 307200,
      },
    });
    expect((await reader.read()).cpu.usagePercent).toBe(70);
  });

  it('rejects malformed or inconsistent memory counters', async () => {
    const reader = createLinuxSystemInfoReader(async (path) =>
      path === '/proc/stat' ? 'cpu 1 2 3 4' : 'MemTotal: 1 kB\nMemAvailable: 2 kB');
    await expect(reader.read()).rejects.toThrow('missing required memory counters');
  });

  it('does not advance CPU sampling state when a memory read is invalid', async () => {
    const stats = ['cpu 100 0 50 850', 'cpu 150 0 70 880', 'cpu 200 0 90 920'];
    let memoryReads = 0;
    const reader = createLinuxSystemInfoReader(async (path) => {
      if (path === '/proc/stat') return stats.shift()!;
      memoryReads += 1;
      return memoryReads === 2 ? 'invalid' : meminfo;
    });

    await reader.read();
    await expect(reader.read()).rejects.toThrow('missing required memory counters');
    expect((await reader.read()).cpu.usagePercent).toBeCloseTo(100 * (1 - 70 / 210));
  });

  it('reads battery state from cached UPower properties and reports no battery cleanly', () => {
    const proxy = (properties: Record<string, unknown>) => ({
      get_cached_property: (name: string) => properties[name] === undefined
        ? null
        : { deep_unpack: () => properties[name] },
    });
    expect(readUPowerBatteryInfo(proxy({
      IsPresent: true, Percentage: 73.5, State: 2, TimeToEmpty: 3600, TimeToFull: 0,
    }))).toEqual({
      isPresent: true,
      percentage: 73.5,
      state: 'discharging',
      timeToEmptySeconds: 3600,
      timeToFullSeconds: null,
    });
    expect(readUPowerBatteryInfo(proxy({ IsPresent: false }))).toBeNull();
    expect(() => readUPowerBatteryInfo(proxy({ IsPresent: true }))).toThrow('no cached "Percentage" property');
  });

  it('creates the UPower display-device proxy asynchronously and propagates setup failures', async () => {
    const proxy = { get_cached_property: vi.fn() };
    const Gio = {
      BusType: { SYSTEM: 1 },
      DBusProxyFlags: { NONE: 0 },
      DBusProxy: {
        new_for_bus: vi.fn((_bus, _flags, _info, _name, _path, _interface, _cancellable, callback) => callback({}, {})),
        new_for_bus_finish: vi.fn(() => proxy),
      },
    };
    await expect(createUPowerDisplayDeviceProxy(Gio)).resolves.toBe(proxy);
    expect(Gio.DBusProxy.new_for_bus).toHaveBeenCalledWith(
      1, 0, null, 'org.freedesktop.UPower', '/org/freedesktop/UPower/devices/DisplayDevice',
      'org.freedesktop.UPower.Device', null, expect.any(Function),
    );

    const failingGio = {
      ...Gio,
      DBusProxy: {
        ...Gio.DBusProxy,
        new_for_bus_finish: () => { throw new Error('D-Bus unavailable'); },
      },
    };
    await expect(createUPowerDisplayDeviceProxy(failingGio)).rejects.toThrow('D-Bus unavailable');
  });

  it('reads a DRM card PCI ID pair without guessing the GPU model', async () => {
    const readTextFile = vi.fn(async (path: string) => path.endsWith('/vendor') ? '0x8086\n' : '0x1234\n');
    await expect(readLinuxGpuPciId(readTextFile, 1)).resolves.toEqual({
      cardIndex: 1,
      vendorId: '8086',
      deviceId: '1234',
    });
    expect(readTextFile).toHaveBeenCalledWith('/sys/class/drm/card1/device/vendor');
  });
});
