import { beforeEach, expect, it, vi } from 'vitest';
import { ResourceScope } from '../../../runtime/src/resources/resource-scope.js';
import { addShortcut, configureShell, createTaskScheduler, every } from './index.js';

class Actor {}
const wm = { addKeybinding: vi.fn((..._args: unknown[]) => 12), removeKeybinding: vi.fn() };
const GLib = { PRIORITY_DEFAULT: 0, SOURCE_CONTINUE: true, timeout_add_seconds: vi.fn((..._args: any[]) => 5), timeout_add: vi.fn(() => 6), source_remove: vi.fn() };

configureShell({
  St: { Widget: Actor, BoxLayout: Actor, Bin: Actor }, Clutter: { BinLayout: class {} }, GObject: { registerClass: (_info: unknown, type: unknown) => type },
  PopupMenu: {}, global: { stage: null }, Main: { wm }, GLib,
});

beforeEach(() => {
  vi.clearAllMocks();
});

it('a shortcut lasts as long as its scope', () => {
  const scope = new ResourceScope();
  const run = vi.fn();
  expect(addShortcut(scope, 'settings', 'search', 3, run)).toBe(true);
  expect(wm.addKeybinding).toHaveBeenCalledWith('search', 'settings', 16, 3, run);
  scope.dispose();
  expect(wm.removeKeybinding).toHaveBeenCalledWith('search');
});

it('a refused shortcut is not removed: it belongs to something else', () => {
  wm.addKeybinding.mockReturnValueOnce(0);
  const scope = new ResourceScope();
  expect(addShortcut(scope, 'settings', 'search', 3, () => {})).toBe(false);
  scope.dispose();
  expect(wm.removeKeybinding).not.toHaveBeenCalled();
});

it('every repeats until the scope ends, and tasks use the loop of the Shell', () => {
  const scope = new ResourceScope();
  const callback = vi.fn();
  every(2, callback, scope);
  expect(GLib.timeout_add_seconds.mock.calls[0]![2]()).toBe(true);
  expect(callback).toHaveBeenCalledOnce();
  scope.dispose();
  expect(GLib.source_remove).toHaveBeenCalledWith(5);
  createTaskScheduler().timeout('later', 100, () => {});
  expect(GLib.timeout_add).toHaveBeenCalledOnce();
});
