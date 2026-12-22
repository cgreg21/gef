import { test } from 'vitest';
import assert from 'node:assert/strict';
import { TaskScheduler } from './task-scheduler.js';

test('keyed tasks keep the latest request and never run after destroy', () => {
  const sources = new Map<number, () => boolean | void>();
  let next = 1;
  const backend = {
    timeout: (_delay: number, callback: () => void) => { sources.set(next, callback); return next++; },
    idle: (callback: () => void) => { sources.set(next, callback); return next++; },
    remove: (id: number) => sources.delete(id),
  };
  const tasks = new TaskScheduler(backend);
  const runs: string[] = [];
  tasks.idle('dock', () => runs.push('first'));
  tasks.idle('dock', () => runs.push('second'));
  tasks.timeout('panel', 10, () => runs.push('panel'));
  for (const [id, callback] of [...sources]) { sources.delete(id); callback(); }
  assert.deepEqual(runs, ['second', 'panel']);
  tasks.idle('dock', () => runs.push('late'));
  tasks.destroy();
  assert.equal(sources.size, 0);
});

test('a burst of "once" requests keeps the first one, and an interval runs until it is cancelled', () => {
  const sources = new Map<number, () => boolean>();
  let next = 1;
  const add = (callback: () => boolean) => { sources.set(next, callback); return next++; };
  const tasks = new TaskScheduler({
    timeout: (_delay, callback) => add(callback), idle: add, remove: (id) => { sources.delete(id); },
  });
  const fire = () => { for (const [id, callback] of [...sources]) if (!callback()) sources.delete(id); };
  const runs: string[] = [];
  tasks.timeoutOnce('refresh', 250, () => runs.push('first'));
  tasks.timeoutOnce('refresh', 250, () => runs.push('second'));
  tasks.idleOnce('fit', () => { runs.push('fit'); tasks.idleOnce('fit', () => runs.push('again')); });
  assert.equal(tasks.has('refresh'), true);
  fire();
  assert.deepEqual(runs, ['first', 'fit']);
  assert.equal(tasks.has('refresh'), false);
  fire();
  assert.deepEqual(runs, ['first', 'fit', 'again']);

  let ticks = 0;
  tasks.interval('poll', 1000, () => { if (++ticks === 3) tasks.cancel('poll'); });
  for (let i = 0; i < 5; i++) fire();
  assert.equal(ticks, 3);
  assert.equal(sources.size, 0);
  tasks.interval('poll', 1000, () => { ticks++; });
  tasks.destroy();
  assert.equal(sources.size, 0);
});
