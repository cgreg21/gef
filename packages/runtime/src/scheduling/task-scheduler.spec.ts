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
