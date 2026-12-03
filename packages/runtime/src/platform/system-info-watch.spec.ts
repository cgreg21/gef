import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import type { GjsScheduler } from './gjs.js';
import type { LinuxSystemInfo, LinuxSystemInfoReader } from './system-info.js';
import { watchLinuxSystemInfo } from './system-info.js';

const sample: LinuxSystemInfo = {
  cpu: { usagePercent: null },
  memory: { totalBytes: 1024, availableBytes: 512, usedBytes: 512, swapTotalBytes: 0, swapFreeBytes: 0 },
};

function createScheduler() {
  let tick: (() => void) | undefined;
  const cancel = vi.fn();
  const scheduler = {
    interval: vi.fn((_milliseconds: number, callback: () => void) => {
      tick = callback;
      return cancel;
    }),
  } as unknown as GjsScheduler;
  return { scheduler, cancel, runInterval: () => tick?.() };
}

describe('watchLinuxSystemInfo', () => {
  it('samples immediately and at each interval, and stops idempotently', async () => {
    const reader: LinuxSystemInfoReader = { read: vi.fn().mockResolvedValue(sample) };
    const { scheduler, cancel, runInterval } = createScheduler();
    const onInfo = vi.fn();
    const stop = watchLinuxSystemInfo(reader, scheduler, {
      intervalMilliseconds: 1000, onInfo, onError: vi.fn(),
    });

    await vi.waitFor(() => expect(onInfo).toHaveBeenCalledOnce());
    runInterval();
    await vi.waitFor(() => expect(onInfo).toHaveBeenCalledTimes(2));
    stop();
    stop();
    runInterval();
    expect(reader.read).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('avoids overlapping reads and ignores results after scope disposal', async () => {
    let complete: ((value: LinuxSystemInfo) => void) | undefined;
    const reader: LinuxSystemInfoReader = {
      read: vi.fn(() => new Promise<LinuxSystemInfo>((resolve) => { complete = resolve; })),
    };
    const { scheduler, cancel, runInterval } = createScheduler();
    const onInfo = vi.fn();
    const scope = new ResourceScope();
    watchLinuxSystemInfo(reader, scheduler, {
      intervalMilliseconds: 500, onInfo, onError: vi.fn(),
    }, scope);

    runInterval();
    expect(reader.read).toHaveBeenCalledOnce();
    scope.dispose();
    complete?.(sample);
    await Promise.resolve();
    expect(onInfo).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('reports read failures and rejects invalid intervals', async () => {
    const failure = new Error('procfs unavailable');
    const reader: LinuxSystemInfoReader = { read: vi.fn().mockRejectedValue(failure) };
    const { scheduler } = createScheduler();
    const onError = vi.fn();
    watchLinuxSystemInfo(reader, scheduler, {
      intervalMilliseconds: 50, onInfo: vi.fn(), onError,
    });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    expect(() => watchLinuxSystemInfo(reader, scheduler, {
      intervalMilliseconds: 0, onInfo: vi.fn(), onError,
    })).toThrow('System information polling interval must be a positive integer in milliseconds.');
  });
});
