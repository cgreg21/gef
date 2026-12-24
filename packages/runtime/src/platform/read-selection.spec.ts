import { describe, expect, it } from 'vitest';
import { readSelection } from './read-selection.js';

function read(size: number, { cancelled = false, fails = false } = {}) {
  const bytes = { get_size: () => size };
  const Gio = { MemoryOutputStream: { new_resizable: () => ({ close: () => {}, steal_as_bytes: () => bytes }) } };
  let asked = 0;
  const selection: any = {
    transfer_async: (_kind: number, _type: string, limit: number, _output: unknown, _cancellable: unknown, done: any) => { asked = limit; done(selection, 0); },
    transfer_finish: () => { if (fails) throw new Error('gone'); },
  };
  return readSelection(Gio, selection, 2, 'text/plain', 10, { is_cancelled: () => cancelled }).then((result) => ({ found: result === bytes, asked }));
}

describe('readSelection', () => {
  it('reads up to the limit, and one byte more to know', async () => {
    expect(await read(10)).toEqual({ found: true, asked: 11 });
    expect((await read(11)).found).toBe(false);
  });

  it('gives nothing when it is empty, gone or cancelled', async () => {
    expect((await read(0)).found).toBe(false);
    expect((await read(5, { fails: true })).found).toBe(false);
    expect((await read(5, { cancelled: true })).found).toBe(false);
  });
});
