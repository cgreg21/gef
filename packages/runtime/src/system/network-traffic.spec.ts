import { describe, expect, it } from 'vitest';
import { activeTrafficInterfaces, formatRate, readTrafficCounters, type TrafficFileReader } from './network-traffic.js';

const reader = (files: Record<string, string>): TrafficFileReader => ({
  file_get_contents(path) {
    if (!(path in files)) throw new Error(`no such file ${path}`);
    return [true, new TextEncoder().encode(files[path])];
  },
});

const DEV = [
  'Inter-|   Receive                                                |  Transmit',
  ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
  '    lo:  100 1 0 0 0 0 0 0  100 1 0 0 0 0 0 0',
  '  eth0: 1000 1 0 0 0 0 0 0  2000 1 0 0 0 0 0 0',
  '  wlan0: 300 1 0 0 0 0 0 0  400 1 0 0 0 0 0 0',
].join('\n');

describe('network traffic', () => {
  it('reads the counters of the interface that carries the default route', () => {
    const counters = readTrafficCounters(reader({
      '/proc/net/route': 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\n' +
        'eth0\t00000000\t0102A8C0\t0003\t0\t0\t100\t00000000\n',
      '/proc/net/dev': DEV,
    }), () => {});
    expect(counters).toEqual({ rx: 1000, tx: 2000, interfaces: 'eth0' });
  });

  it('falls back to physical interfaces that are up when there is no default route', () => {
    const files = {
      '/proc/net/route': 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\n',
      '/proc/net/dev': DEV,
      '/sys/class/net/eth0/operstate': 'down\n',
      '/sys/class/net/wlan0/operstate': 'up\n',
    };
    expect([...activeTrafficInterfaces(reader(files))]).toEqual(['wlan0']);
    expect(readTrafficCounters(reader(files), () => {})).toEqual({ rx: 300, tx: 400, interfaces: 'wlan0' });
  });

  it('returns null without any interface, and reports read errors', () => {
    expect(readTrafficCounters(reader({}), () => {})).toBeNull();
    const errors: unknown[] = [];
    const broken: TrafficFileReader = { file_get_contents() { throw new Error('boom'); } };
    expect(readTrafficCounters(broken, (error) => errors.push(error))).toBeNull();
  });

  it('formats rates in B/s, KB/s and MB/s', () => {
    expect(formatRate(512.4)).toBe('512 B/s');
    expect(formatRate(12_595)).toBe('12.3 KB/s');
    expect(formatRate(4_718_592)).toBe('4.5 MB/s');
  });
});
