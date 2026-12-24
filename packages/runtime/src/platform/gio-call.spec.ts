import { describe, expect, it } from 'vitest';
import { folderBatches, gioCall } from './gio-call.js';

describe('gioCall', () => {
  it('resolves with what finish returns, and rejects with what it throws', async () => {
    await expect(gioCall((done) => done('source', 'result'), (source, result) => `${source} ${result}`)).resolves.toBe('source result');
    await expect(gioCall((done) => done(null, null), () => { throw new Error('gone'); })).rejects.toThrow('gone');
  });
});

describe('folderBatches', () => {
  it('reads until an empty batch, and closes the enumerator even when the reader stops early', async () => {
    let closed = 0;
    const folderOf = (batches: string[][]) => ({
      enumerate_children_async: (...args: any[]) => args.at(-1)(folderOf(batches), null),
      enumerate_children_finish: () => ({
        next_files_async: (_count: number, _priority: number, _cancellable: unknown, done: (source: unknown, result: unknown) => void) =>
          done({ next_files_finish: () => batches.shift() ?? [] }, null),
        close_async: (_priority: number, _cancellable: unknown, done: (source: unknown, result: unknown) => void) => { closed++; done({ close_finish: () => true }, null); },
      }),
    });
    const read: string[][] = [];
    for await (const batch of folderBatches<string>(folderOf([['a', 'b'], ['c']]), 'standard::name')) read.push(batch);
    expect(read).toEqual([['a', 'b'], ['c']]);
    for await (const batch of folderBatches<string>(folderOf([['a'], ['b']]), 'standard::name')) { expect(batch).toEqual(['a']); break; }
    expect(closed).toBe(2);
  });
});
