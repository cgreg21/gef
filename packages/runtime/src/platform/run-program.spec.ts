import { describe, expect, it, vi } from 'vitest';
import { runProgram } from './run-program.js';

const bytes = (text: string) => ({ toArray: () => new TextEncoder().encode(text) });

function fakeGio({ output = '', errors = '', successful = true }) {
  const process = {
    force_exit: vi.fn(),
    get_successful: () => successful,
    communicate_async: vi.fn((_input: unknown, _cancellable: unknown, done: (source: unknown, result: unknown) => void) => queueMicrotask(() => done(null, 0))),
    wait_check_async: (_cancellable: unknown, done: (source: unknown, result: unknown) => void) => done(null, 0),
    wait_check_finish: () => { throw new Error('code 1'); },
    communicate_finish: () => [true, bytes(output), errors ? bytes(errors) : null],
  };
  const start = vi.fn((_command: string[], _flags: number) => process);
  return { process, start, Gio: { SubprocessFlags: { STDIN_PIPE: 1, STDOUT_PIPE: 2, STDERR_PIPE: 4 }, Subprocess: { new: start } } };
}

function fakeCancellable() {
  let stop: (() => void) | undefined;
  let cancelled = false;
  return { connect: (callback: () => void) => { stop = callback; return 3; }, disconnect: vi.fn(), is_cancelled: () => cancelled,
    cancel: () => { cancelled = true; stop!(); } };
}

describe('runProgram', () => {
  it('returns what the program wrote', async () => {
    const { Gio, start, process } = fakeGio({ output: 'é 42\n' });
    expect(await runProgram(Gio, ['solve', '6*7'])).toBe('é 42\n');
    expect(start).toHaveBeenCalledWith(['solve', '6*7'], 6);
    await runProgram(Gio, ['read'], null, 'input');
    expect(start).toHaveBeenLastCalledWith(['read'], 7);
    expect(process.communicate_async.mock.calls[1]![0]).toBe('input');
  });

  it('rejects with the error of the program', async () => {
    await expect(runProgram(fakeGio({ successful: false, errors: 'no such file\n' }).Gio, ['read'])).rejects.toThrow(/^no such file$/);
    await expect(runProgram(fakeGio({ successful: false }).Gio, ['read'])).rejects.toThrow('code 1');
  });

  it('stops the program when it is cancelled', async () => {
    const { Gio, process } = fakeGio({ successful: false });
    const cancellable = fakeCancellable();
    const running = runProgram(Gio, ['read'], cancellable);
    cancellable.cancel();
    expect(await running).toBe('');
    expect(process.force_exit).toHaveBeenCalledOnce();
    expect(cancellable.disconnect).toHaveBeenCalledWith(3);
  });
});
