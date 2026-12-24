import type { ResourceScope } from '../../../runtime/src/resources/resource-scope.js';
import { shellModules } from './mount.js';

/** `Meta.KeyBindingFlags.IGNORE_AUTOREPEAT` and `Meta.KeyBindingAction.NONE`: a key that is held runs its action once. */
const IGNORE_AUTOREPEAT = 16;
const NO_ACTION = 0;

/**
 * Runs an action with the keyboard shortcut of a setting, until the scope is disposed. `modes` are the `Shell.ActionMode`
 * it works in. Returns whether the Shell took it: it refuses a shortcut that is already bound.
 */
export function addShortcut(scope: Pick<ResourceScope, 'add'>, settings: any, key: string, modes: number, run: () => void): boolean {
  const { wm } = shellModules().Main;
  if (wm.addKeybinding(key, settings, IGNORE_AUTOREPEAT, modes, run) === NO_ACTION) return false;
  scope.add(() => wm.removeKeybinding(key));
  return true;
}
