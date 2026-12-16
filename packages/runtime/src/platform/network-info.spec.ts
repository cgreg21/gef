import { describe, expect, it, vi } from 'vitest';
import { createLinuxNetworkInfoReader } from './system-info.js';

const procNetDev = [
  'Inter-|   Receive                                                |  Transmit',
  ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
  '    lo: 100 10 1 2 0 0 0 0 200 20 3 4 0 0 0 0',
  '  eth0: 4096 12 3 4 0 0 0 0 8192 14 5 6 0 0 0 0',
].join('\n');

describe('createLinuxNetworkInfoReader', () => {
  it('reads interface state, hardware address, and cumulative RX/TX counters', async () => {
    const readTextFile = vi.fn(async (path: string) => {
      if (path === '/proc/net/dev') return procNetDev;
      if (path.endsWith('/operstate')) return path.includes('/lo/') ? 'unknown\n' : 'up\n';
      if (path.endsWith('/address')) return path.includes('/lo/') ? '00:00:00:00:00:00\n' : '02:00:00:00:00:01\n';
      throw new Error(`Unexpected network info path: ${path}`);
    });

    await expect(createLinuxNetworkInfoReader(readTextFile).read()).resolves.toEqual({
      interfaces: [
        {
          name: 'lo',
          state: 'unknown',
          hardwareAddress: '00:00:00:00:00:00',
          receivedBytes: 100,
          receivedPackets: 10,
          receiveErrors: 1,
          receivedDroppedPackets: 2,
          transmittedBytes: 200,
          transmittedPackets: 20,
          transmitErrors: 3,
          transmittedDroppedPackets: 4,
        },
        {
          name: 'eth0',
          state: 'up',
          hardwareAddress: '02:00:00:00:00:01',
          receivedBytes: 4096,
          receivedPackets: 12,
          receiveErrors: 3,
          receivedDroppedPackets: 4,
          transmittedBytes: 8192,
          transmittedPackets: 14,
          transmitErrors: 5,
          transmittedDroppedPackets: 6,
        },
      ],
    });
    expect(readTextFile).toHaveBeenCalledWith('/proc/net/dev');
    expect(readTextFile).toHaveBeenCalledWith('/sys/class/net/eth0/operstate');
    expect(readTextFile).toHaveBeenCalledWith('/sys/class/net/eth0/address');
  });

  it('rejects malformed counters and missing interface metadata', async () => {
    const malformedReader = createLinuxNetworkInfoReader(async (path) =>
      path === '/proc/net/dev' ? `${procNetDev.split('\n').slice(0, 2).join('\n')}\neth0: 1 2 3` : '');
    await expect(malformedReader.read()).rejects.toThrow('invalid counters');

    const missingMetadataReader = createLinuxNetworkInfoReader(async (path) =>
      path === '/proc/net/dev'
        ? `${procNetDev.split('\n').slice(0, 2).join('\n')}\neth0: 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16`
        : Promise.reject(new Error('interface disappeared')));
    await expect(missingMetadataReader.read()).rejects.toThrow('interface disappeared');
  });

  it('rejects an unknown operational state', async () => {
    const readTextFile = async (path: string) => {
      if (path === '/proc/net/dev') {
        return `${procNetDev.split('\n').slice(0, 2).join('\n')}\neth0: 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16`;
      }
      if (path.endsWith('/operstate')) return 'connected';
      return '02:00:00:00:00:01';
    };

    await expect(createLinuxNetworkInfoReader(readTextFile).read()).rejects.toThrow('invalid operational state');
  });

  it('reports interfaces without a hardware address as null', async () => {
    const readTextFile = async (path: string) => {
      if (path === '/proc/net/dev') {
        return `${procNetDev.split('\n').slice(0, 2).join('\n')}\n   wg0: 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16`;
      }
      if (path.endsWith('/operstate')) return 'unknown\n';
      return '\n';
    };

    const info = await createLinuxNetworkInfoReader(readTextFile).read();
    expect(info.interfaces).toHaveLength(1);
    expect(info.interfaces[0]).toMatchObject({ name: 'wg0', hardwareAddress: null });
  });

  it('skips interfaces that disappear between the procfs and sysfs reads', async () => {
    const readTextFile = async (path: string) => {
      if (path === '/proc/net/dev') return procNetDev;
      if (path.includes('/lo/')) {
        throw Object.assign(new Error('Error opening file /sys/class/net/lo/operstate: No such file or directory'), { code: 1 });
      }
      if (path.endsWith('/operstate')) return 'up\n';
      return '02:00:00:00:00:01\n';
    };

    const info = await createLinuxNetworkInfoReader(readTextFile).read();
    expect(info.interfaces.map((entry) => entry.name)).toEqual(['eth0']);
  });

  it('uses a custom missing-file predicate', async () => {
    const readTextFile = async (path: string) => {
      if (path === '/proc/net/dev') return procNetDev;
      if (path.includes('/lo/')) throw new Error('gone');
      return path.endsWith('/operstate') ? 'up' : '02:00:00:00:00:01';
    };

    const reader = createLinuxNetworkInfoReader(readTextFile, { isMissingFileError: (error) => (error as Error).message === 'gone' });
    await expect(reader.read()).resolves.toMatchObject({ interfaces: [{ name: 'eth0' }] });
  });
});
