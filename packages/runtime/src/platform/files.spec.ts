import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { readPicture, readText, watchFile, watchFolder } from './files.js';

describe('reading files', () => {
  it('reads a text, with its cancellable', async () => {
    const file: any = { load_contents_async: vi.fn((_cancellable, done) => done(file, 0)), load_contents_finish: () => [true, new TextEncoder().encode('été')] };
    expect(await readText(file, 'token')).toBe('été');
    expect(file.load_contents_async.mock.calls[0]![0]).toBe('token');
  });

  it('rejects when the file cannot be read', async () => {
    const file: any = { load_contents_async: (_cancellable: unknown, done: any) => done(file, 0), load_contents_finish: () => { throw new Error('gone'); } };
    await expect(readText(file)).rejects.toThrow('gone');
  });

  it('reads a picture at the size that is asked', async () => {
    const file: any = { read_async: (_priority: number, _cancellable: unknown, done: any) => done(file, 0), read_finish: () => 'stream' };
    const load = vi.fn((...args: any[]) => args.at(-1)(null, 0));
    const GdkPixbuf = { Pixbuf: { new_from_stream_at_scale_async: load, new_from_stream_finish: () => 'pixbuf' } };
    expect(await readPicture(GdkPixbuf, file, 64, 48)).toBe('pixbuf');
    expect(load.mock.calls[0]!.slice(0, 4)).toEqual(['stream', 64, 48, true]);
  });
});

describe('watching files', () => {
  function fakeMonitor() {
    let emit: ((...args: unknown[]) => void) | undefined;
    return { connect: (_signal: string, callback: any) => { emit = callback; return 5; }, disconnect: vi.fn(), cancel: vi.fn(),
      change: (...args: unknown[]) => emit!(null, ...args) };
  }

  it('follows a file and a folder until the scope is disposed', () => {
    for (const [follow, method] of [[watchFile, 'monitor_file'], [watchFolder, 'monitor_directory']] as const) {
      const monitor = fakeMonitor();
      const start = vi.fn(() => monitor);
      const changed = vi.fn();
      const scope = new ResourceScope();
      expect(follow({ [method]: start }, changed, scope, 2)).toBe(true);
      expect(start).toHaveBeenCalledWith(2, null);
      monitor.change('a', 'b');
      expect(changed).toHaveBeenCalledWith('a', 'b');
      scope.dispose();
      expect(monitor.disconnect).toHaveBeenCalledWith(5);
      expect(monitor.cancel).toHaveBeenCalledOnce();
    }
  });

  it('tells when a folder cannot be followed', () => {
    const folder = { monitor_directory: () => { throw new Error('not supported'); } };
    expect(watchFolder(folder, () => {}, new ResourceScope())).toBe(false);
  });
});
