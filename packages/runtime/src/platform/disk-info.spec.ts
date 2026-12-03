import { describe, expect, it, vi } from 'vitest';
import { readGioDiskInfo, type GioFilesystemFile } from './system-info.js';

function createGio(info: {
  has_attribute(name: string): boolean;
  get_attribute_uint64(name: string): number;
  get_attribute_string(name: string): string | null;
}) {
  const file: GioFilesystemFile = {
    query_filesystem_info_async: vi.fn((_attributes, _priority, _cancellable, callback) => callback(file, {})),
    query_filesystem_info_finish: vi.fn(() => info),
  };
  return {
    gio: { File: { new_for_path: vi.fn(() => file) } },
    file,
  };
}

describe('readGioDiskInfo', () => {
  it('reads capacity and filesystem type for the filesystem containing a path', async () => {
    const info = {
      has_attribute: (name: string) => ['filesystem::size', 'filesystem::free', 'filesystem::type'].includes(name),
      get_attribute_uint64: (name: string) => name === 'filesystem::size' ? 1000 : 250,
      get_attribute_string: () => 'ext4',
    };
    const { gio, file } = createGio(info);

    await expect(readGioDiskInfo(gio, '/home')).resolves.toEqual({
      path: '/home',
      filesystemType: 'ext4',
      totalBytes: 1000,
      freeBytes: 250,
      usedBytes: 750,
      usagePercent: 75,
    });
    expect(file.query_filesystem_info_async).toHaveBeenCalledWith(
      'filesystem::size,filesystem::free,filesystem::type', 0, null, expect.any(Function),
    );
  });

  it('rejects relative paths, missing attributes, and inconsistent capacities', async () => {
    const info = {
      has_attribute: (name: string) => name === 'filesystem::size',
      get_attribute_uint64: () => 100,
      get_attribute_string: () => null,
    };
    const { gio } = createGio(info);

    await expect(readGioDiskInfo(gio, 'home')).rejects.toThrow('path must be absolute');
    await expect(readGioDiskInfo(gio, '/home')).rejects.toThrow('missing "filesystem::free"');

    const inconsistent = createGio({
      has_attribute: () => true,
      get_attribute_uint64: (name) => name === 'filesystem::size' ? 100 : 101,
      get_attribute_string: () => null,
    });
    await expect(readGioDiskInfo(inconsistent.gio, '/home')).rejects.toThrow('invalid byte counts');
  });

  it('propagates GIO query failures', async () => {
    const file: GioFilesystemFile = {
      query_filesystem_info_async: (_attributes, _priority, _cancellable, callback) => callback(file, {}),
      query_filesystem_info_finish: () => { throw new Error('mount unavailable'); },
    };
    const Gio = { File: { new_for_path: vi.fn(() => file) } };

    await expect(readGioDiskInfo(Gio, '/mnt/data')).rejects.toThrow('mount unavailable');
  });
});
