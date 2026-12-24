import type { ResourceScope } from '../../../runtime/src/resources/resource-scope.js';
import { createGLibTaskSchedulerBackend } from '../../../runtime/src/scheduling/glib-task-scheduler-backend.js';
import { TaskScheduler } from '../../../runtime/src/scheduling/task-scheduler.js';
import { shellModules } from './mount.js';

/** A task scheduler on the main loop of the Shell. */
export function createTaskScheduler(): TaskScheduler {
  return new TaskScheduler(createGLibTaskSchedulerBackend(shellModules().GLib));
}

/** Calls back again and again, until the scope is disposed. */
export function every(seconds: number, callback: () => void, scope: Pick<ResourceScope, 'add'>): void {
  const { GLib } = shellModules();
  const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
    callback();
    return GLib.SOURCE_CONTINUE;
  });
  scope.add(() => GLib.source_remove(id));
}
