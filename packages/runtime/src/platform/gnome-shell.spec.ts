import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { signal } from '../reactivity/signal.js';
import {
  addShellChrome,
  addShellDragMonitor,
  attachShellDelegate,
  bindShellMenu,
  easeClutterActor,
  forEachShellMonitor,
  makeShellDraggable,
  registerShellDropTarget,
  type ShellLayoutManager,
  type ShellMonitor,
} from './gnome-shell.js';

class FakeSignals {
  readonly handlers = new Map<number, [string, (...args: unknown[]) => unknown]>();
  #next = 1;
  connect(name: string, callback: (...args: unknown[]) => unknown) {
    const id = this.#next++;
    this.handlers.set(id, [name, callback]);
    return id;
  }
  disconnect(id: number) {
    if (!this.handlers.delete(id)) throw new Error(`Unknown handler ${id}`);
  }
  emit(name: string, ...args: unknown[]) {
    for (const [signalName, callback] of [...this.handlers.values()]) if (signalName === name) callback(this, ...args);
  }
}

class FakeSection {
  readonly items: unknown[] = [];
  addMenuItem(item: unknown) { this.items.push(item); }
  removeAll() { this.items.length = 0; }
}

class FakeItem extends FakeSignals {
  readonly kind: string = 'item';
  sensitive = true;
  ornament: unknown;
  readonly styles: string[] = [];
  constructor(readonly label?: string, readonly extra?: unknown) { super(); }
  setSensitive(value: boolean) { this.sensitive = value; }
  setOrnament(value: unknown) { this.ornament = value; }
  add_style_class_name(name: string) { this.styles.push(name); }
}
class FakeImageItem extends FakeItem { override readonly kind = 'image'; }
class FakeSwitchItem extends FakeItem {
  override readonly kind = 'switch';
  setToggleState() {}
}
class FakeSeparator extends FakeItem { override readonly kind = 'separator'; }
class FakeSubMenu extends FakeItem {
  override readonly kind = 'submenu';
  readonly menu = new FakeSection();
  readonly icon = { icon_name: null as string | null };
}

const PopupMenu = {
  PopupMenuItem: FakeItem,
  PopupImageMenuItem: FakeImageItem,
  PopupSwitchMenuItem: FakeSwitchItem,
  PopupSeparatorMenuItem: FakeSeparator,
  PopupSubMenuMenuItem: FakeSubMenu,
  Ornament: { NONE: 0, DOT: 1, CHECK: 2 },
};

describe('bindShellMenu', () => {
  it('builds actions, switches, separators and submenus and wires their callbacks', () => {
    const menu = new FakeSection();
    const activate = vi.fn();
    const toggle = vi.fn();
    bindShellMenu(menu, () => [
      { kind: 'item', label: 'Open', icon: 'folder', ornament: 'check', onActivate: activate, styleClass: 'g-os-open' },
      { kind: 'switch', label: 'Do not disturb', active: true, onToggle: toggle },
      { kind: 'separator', label: 'Power' },
      { kind: 'submenu', label: 'Profiles', icon: 'power-profile-balanced', items: [{ kind: 'item', label: 'Balanced', sensitive: false }] },
    ], PopupMenu);

    const [open, dnd, separator, submenu] = menu.items as [FakeImageItem, FakeSwitchItem, FakeSeparator, FakeSubMenu];
    expect(open).toMatchObject({ kind: 'image', label: 'Open', extra: 'folder', ornament: 2, styles: ['g-os-open'] });
    expect(dnd).toMatchObject({ kind: 'switch', label: 'Do not disturb', extra: true });
    expect(separator).toMatchObject({ kind: 'separator', label: 'Power' });
    expect(submenu.icon.icon_name).toBe('power-profile-balanced');
    expect(submenu.menu.items).toHaveLength(1);
    expect((submenu.menu.items[0] as FakeItem).sensitive).toBe(false);

    open.emit('activate');
    dnd.emit('toggled', false);
    expect(activate).toHaveBeenCalledOnce();
    expect(toggle).toHaveBeenCalledWith(false);
  });

  it('rebuilds when a signal read by the entries changes and disconnects old items', () => {
    const menu = new FakeSection();
    const devices = signal(['USB key']);
    const binding = bindShellMenu(menu, () => devices.get().map((label) => ({ kind: 'item' as const, label, onActivate: () => {} })), PopupMenu);
    const first = menu.items[0] as FakeItem;
    expect(first.handlers.size).toBe(1);

    devices.set(['USB key', 'SD card']);
    expect(menu.items.map((item) => (item as FakeItem).label)).toEqual(['USB key', 'SD card']);
    expect(first.handlers.size).toBe(0);

    binding.dispose();
    expect(menu.items).toHaveLength(0);
    devices.set(['Disk']);
    expect(menu.items).toHaveLength(0);
  });

  it('rejects nested submenus and leaves the menu empty', () => {
    const menu = new FakeSection();
    expect(() => bindShellMenu(menu, () => [
      { kind: 'item', label: 'Kept?' },
      { kind: 'submenu', label: 'A', items: [{ kind: 'submenu', label: 'B', items: [] }] },
    ], PopupMenu)).toThrow('nested submenus');
    expect(menu.items).toHaveLength(0);
  });

  it('is disposed with its scope', () => {
    const menu = new FakeSection();
    const scope = new ResourceScope();
    bindShellMenu(menu, () => [{ kind: 'item', label: 'A' }], PopupMenu, scope);
    scope.dispose();
    expect(menu.items).toHaveLength(0);
  });
});

function createLayoutManager(monitors: ShellMonitor[]) {
  const signals = new FakeSignals();
  const manager = {
    monitors,
    primaryIndex: 0,
    addChrome: vi.fn(),
    addTopChrome: vi.fn(),
    removeChrome: vi.fn(),
    connect: signals.connect.bind(signals),
    disconnect: signals.disconnect.bind(signals),
    signals,
  };
  return manager satisfies ShellLayoutManager & { signals: FakeSignals };
}

const monitor = (index: number): ShellMonitor => ({ index, x: index * 1920, y: 0, width: 1920, height: 1080 });

describe('layout chrome and monitors', () => {
  it('adds chrome with struts and removes it once', () => {
    const manager = createLayoutManager([monitor(0)]);
    const scope = new ResourceScope();
    const dock = {};
    const remove = addShellChrome(manager, dock, { affectsStruts: true, trackFullscreen: true }, scope);
    expect(manager.addChrome).toHaveBeenCalledWith(dock, { affectsStruts: true, trackFullscreen: true });
    remove();
    scope.dispose();
    expect(manager.removeChrome).toHaveBeenCalledOnce();

    const panel = {};
    addShellChrome(manager, panel, { layer: 'top', affectsInputRegion: true });
    expect(manager.addTopChrome).toHaveBeenCalledWith(panel, { affectsInputRegion: true });
  });

  it('creates one scope per monitor and rebuilds on monitors-changed', () => {
    const manager = createLayoutManager([monitor(0), monitor(1)]);
    const created: Array<[number, boolean]> = [];
    const cleaned: number[] = [];
    const scope = new ResourceScope();
    forEachShellMonitor(manager, (current, monitorScope, isPrimary) => {
      created.push([current.index, isPrimary]);
      monitorScope.add(() => cleaned.push(current.index));
    }, scope);
    expect(created).toEqual([[0, true], [1, false]]);

    manager.monitors = [monitor(0)];
    manager.signals.emit('monitors-changed');
    expect(cleaned).toEqual([1, 0]);
    expect(created).toEqual([[0, true], [1, false], [0, true]]);

    scope.dispose();
    expect(cleaned).toEqual([1, 0, 0]);
    expect(manager.signals.handlers.size).toBe(0);
  });
});

describe('drag and drop', () => {
  const DND = {
    makeDraggable: vi.fn(() => new FakeSignals()),
    addDragMonitor: vi.fn(),
    removeDragMonitor: vi.fn(),
    DragMotionResult: { NO_DROP: 0, COPY_DROP: 1, MOVE_DROP: 2, CONTINUE: 3 },
  };

  it('shares one delegate between helpers and restores it on dispose', () => {
    const previous = () => 'previous';
    const actor: { _delegate?: object } = { _delegate: { getDragActor: previous, app: 'files' } };
    const detach = attachShellDelegate(actor, { getDragActor: () => 'mine', acceptDrop: () => true });
    expect((actor._delegate as Record<string, unknown>).app).toBe('files');
    detach();
    expect(actor._delegate).toEqual({ getDragActor: previous, app: 'files' });
  });

  it('makes an actor draggable and forwards the native drag signals', () => {
    const actor: { _delegate?: object } = {};
    const begin = vi.fn();
    const end = vi.fn();
    const dragActor = {};
    const handle = makeShellDraggable(DND, actor, {
      params: { restoreOnSuccess: true },
      getDragActor: () => dragActor,
      onBegin: begin,
      onEnd: end,
    });
    expect(DND.makeDraggable).toHaveBeenCalledWith(actor, { restoreOnSuccess: true });
    expect((actor._delegate as { getDragActor(): unknown }).getDragActor()).toBe(dragActor);

    const draggable = handle.draggable as FakeSignals;
    draggable.emit('drag-begin', 12);
    draggable.emit('drag-end', 15, true);
    expect(begin).toHaveBeenCalledWith(12);
    expect(end).toHaveBeenCalledWith(15, true);

    handle.dispose();
    expect(draggable.handlers.size).toBe(0);
    expect(actor._delegate).toEqual({});
  });

  it('maps drop operations to native results', () => {
    const actor: { _delegate?: object } = {};
    const accept = vi.fn(() => true);
    const scope = new ResourceScope();
    registerShellDropTarget(DND, actor, { handleDragOver: () => 'copy', acceptDrop: accept }, scope);
    const delegate = actor._delegate as { handleDragOver(...args: unknown[]): unknown; acceptDrop(...args: unknown[]): unknown };
    expect(delegate.handleDragOver('source', 'drag', 1, 2, 3)).toBe(1);
    expect(delegate.acceptDrop('source', 'drag', 1, 2, 3)).toBe(true);
    expect(accept).toHaveBeenCalledWith('source', 'drag', 1, 2, 3);
    scope.dispose();
    expect(actor._delegate).toEqual({});

    registerShellDropTarget(DND, actor, { acceptDrop: () => false });
    expect((actor._delegate as { handleDragOver(): unknown }).handleDragOver()).toBe(2);
  });

  it('adds and removes a drag monitor once', () => {
    const watcher = { dragMotion: () => 3 };
    const scope = new ResourceScope();
    const remove = addShellDragMonitor(DND, watcher, scope);
    expect(DND.addDragMonitor).toHaveBeenCalledWith(watcher);
    remove();
    scope.dispose();
    expect(DND.removeDragMonitor).toHaveBeenCalledTimes(1);
  });
});

describe('easeClutterActor', () => {
  it('eases several properties and removes their transitions on cancel', () => {
    const actor = { ease: vi.fn(), remove_transition: vi.fn() };
    const scope = new ResourceScope();
    easeClutterActor(actor, { properties: { scale_x: 1.4, scale_y: 1.4, translation_y: -8 }, duration: 120, delay: 10, mode: 5 }, scope);
    expect(actor.ease).toHaveBeenCalledWith(expect.objectContaining({ scale_x: 1.4, scale_y: 1.4, translation_y: -8, duration: 120, delay: 10, mode: 5 }));
    scope.dispose();
    expect(actor.remove_transition.mock.calls.map(([name]) => name)).toEqual(['scale-x', 'scale-y', 'translation-y']);
  });

  it('does not remove finished transitions and reports how they stopped', () => {
    const actor = { ease: vi.fn(), remove_transition: vi.fn() };
    const stopped = vi.fn();
    const cancel = easeClutterActor(actor, { properties: { opacity: 0 }, duration: -5, onStopped: stopped });
    const options = actor.ease.mock.calls[0]![0] as { duration: number; onStopped(finished: boolean): void };
    expect(options.duration).toBe(0);
    options.onStopped(true);
    cancel();
    expect(stopped).toHaveBeenCalledWith(true);
    expect(actor.remove_transition).not.toHaveBeenCalled();
    expect(() => easeClutterActor(actor, { properties: {}, duration: 1 })).toThrow('at least one property');
  });
});
