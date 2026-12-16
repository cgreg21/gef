// Real GNOME Shell 51 checks for the GEF Shell integration helpers, the g-os widget adapter and the
// Linux system readers. Run by the repeat probe extension against the installed candidate runtime.

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function checkMenus({ St, PopupMenu, Main, gef }) {
  const source = new St.Button({ label: 'source' });
  Main.uiGroup.add_child(source);
  const menu = new PopupMenu.PopupMenu(source, 0.5, St.Side.TOP);
  Main.uiGroup.add_child(menu.actor);
  menu.actor.hide();
  const scope = new gef.ResourceScope();
  const devices = gef.signal(['USB']);
  const toggles = [];
  let activated = 0;
  try {
    gef.bindShellMenu(menu, () => [
      ...devices.get().map((label) => ({ kind: 'item', label, icon: 'media-eject-symbolic', ornament: 'check', onActivate: () => { activated += 1; } })),
      { kind: 'separator', label: 'Options' },
      { kind: 'switch', label: 'Auto', active: false, onToggle: (value) => toggles.push(value) },
      { kind: 'submenu', label: 'More', icon: 'emblem-system-symbolic', items: [{ kind: 'item', label: 'Disabled', sensitive: false }] },
    ], PopupMenu, scope);
    const items = menu._getMenuItems();
    assert(items.length === 4, `bindShellMenu created ${items.length} items instead of 4.`);
    assert(items[0] instanceof PopupMenu.PopupImageMenuItem, 'An item with an icon is not a PopupImageMenuItem.');
    assert(items[2] instanceof PopupMenu.PopupSwitchMenuItem, 'The switch entry is not a PopupSwitchMenuItem.');
    assert(items[3] instanceof PopupMenu.PopupSubMenuMenuItem && items[3].menu._getMenuItems().length === 1, 'The submenu entry did not get its child item.');
    assert(items[3].menu._getMenuItems()[0].sensitive === false, 'The insensitive submenu item is still sensitive.');
    items[0].activate(null);
    assert(activated === 1, 'Activating a menu item did not run onActivate.');
    items[2].toggle();
    assert(toggles.length === 1 && toggles[0] === true, `Toggling the switch reported ${JSON.stringify(toggles)}.`);

    devices.set(['USB', 'SD']);
    assert(menu._getMenuItems().length === 5, 'Changing a signal read by the entries did not rebuild the menu.');
    scope.dispose();
    assert(menu._getMenuItems().length === 0, 'Disposing the menu binding did not empty the menu.');
  } finally {
    scope.dispose();
    menu.destroy();
    source.destroy();
  }
}

function checkChromeAndMonitors({ St, Main, gef }) {
  const scope = new gef.ResourceScope();
  const dock = new St.Widget({ width: 200, height: 48, reactive: true });
  gef.addShellChrome(Main.layoutManager, dock, { affectsStruts: true, trackFullscreen: true }, scope);
  assert(dock.get_parent() !== null, 'addShellChrome did not attach the actor to the layout chrome.');
  const top = new St.Widget({ width: 100, height: 24 });
  gef.addShellChrome(Main.layoutManager, top, { layer: 'top' }, scope);
  assert(top.get_parent() !== null, 'addShellChrome did not attach the actor to the top chrome.');

  const seen = [];
  let disposed = 0;
  gef.forEachShellMonitor(Main.layoutManager, (monitor, monitorScope, isPrimary) => {
    seen.push([monitor.index, isPrimary]);
    monitorScope.add(() => { disposed += 1; });
  }, scope);
  assert(seen.length === Main.layoutManager.monitors.length && seen.length > 0, `forEachShellMonitor saw ${seen.length} monitors.`);
  assert(seen.filter(([, primary]) => primary).length === 1, 'forEachShellMonitor did not report exactly one primary monitor.');

  scope.dispose();
  assert(dock.get_parent() === null && top.get_parent() === null, 'Disposing the scope did not remove the chrome actors.');
  assert(disposed === seen.length, 'Disposing the scope did not dispose every per-monitor scope.');
  dock.destroy();
  top.destroy();
}

function checkDragAndDrop({ St, Main, DND, gef }) {
  const scope = new gef.ResourceScope();
  const icon = new St.Button({ label: 'icon', reactive: true });
  Main.uiGroup.add_child(icon);
  try {
    const handle = gef.makeShellDraggable(DND, icon, { params: { restoreOnSuccess: true }, onBegin: () => {} }, scope);
    assert(handle.draggable.actor === icon && typeof handle.draggable.connect === 'function', 'makeShellDraggable did not return a native draggable attached to the actor.');
    gef.registerShellDropTarget(DND, icon, { handleDragOver: () => 'copy', acceptDrop: () => true }, scope);
    assert(icon._delegate.handleDragOver(null, null, 0, 0, 0) === DND.DragMotionResult.COPY_DROP, 'The drop target did not map "copy" to DND.DragMotionResult.COPY_DROP.');
    assert(icon._delegate.acceptDrop(null, null, 0, 0, 0) === true, 'The drop target did not accept the drop.');
    const monitor = { dragMotion: () => DND.DragMotionResult.CONTINUE };
    gef.addShellDragMonitor(DND, monitor, scope);
    scope.dispose();
    assert(icon._delegate.acceptDrop === undefined, 'Disposing the scope did not remove the drop target from the delegate.');
  } finally {
    scope.dispose();
    icon.destroy();
  }
}

function checkAnimations({ St, Clutter, Main, gef }) {
  const actor = new St.Widget({ width: 40, height: 40 });
  Main.uiGroup.add_child(actor);
  try {
    const animated = St.Settings.get().enable_animations;
    const stopped = [];
    const cancel = gef.easeClutterActor(actor, {
      properties: { opacity: 0, translation_y: -8 },
      duration: 5000,
      mode: Clutter.AnimationMode.EASE_OUT_QUAD,
      onStopped: (finished) => stopped.push(finished),
    });
    if (animated) {
      assert(actor.get_transition('opacity') && actor.get_transition('translation-y'), 'easeClutterActor did not start both transitions.');
      cancel();
      assert(!actor.get_transition('opacity') && !actor.get_transition('translation-y'), 'Cancelling did not remove both transitions.');
      assert(stopped.length === 1 && stopped[0] === false, `onStopped reported ${JSON.stringify(stopped)} after a cancel.`);
    } else {
      // With animations disabled GNOME Shell completes ease() at once; only cancellation must stay harmless.
      cancel();
    }
  } finally {
    actor.destroy();
  }
}

function createFakeGosApi() {
  let state = { count: 1 };
  let watcher;
  const saved = [];
  return {
    saved,
    api: {
      getState: () => state,
      saveState: (changes) => { saved.push(changes); state = { ...state, ...changes }; watcher?.(state); },
      watchState: (callback) => { watcher = callback; },
      watchClock: () => {},
      clockTimeText: () => '12:00',
    },
  };
}

function checkGosWidget({ St, Clutter, Main, gef, ui }) {
  class ProbeWidget {
    increment() { this.context.state.set({ ...this.context.state.get(), count: (this.context.state.get().count ?? 0) + 1 }); }
  }
  gef.Input()(ProbeWidget.prototype, 'context');
  gef.Component({ selector: 'probe-widget', template: '<Flex />' })(ProbeWidget);
  let instance;
  const create = gef.defineGosWidget({
    component: ProbeWidget,
    render: (widget, runtime) => {
      instance = widget;
      return runtime.element('Flex', { direction: 'column', gap: '4', class: 'gef-probe-widget' }, runtime.fragment([
        runtime.element('StLabel', { text: runtime.bind(() => `${widget.context.state.get().count} ${widget.context.tick.get()}`) }, undefined),
        runtime.element('GefButton', { label: 'Add', clicked: () => widget.increment() }, undefined),
      ]));
    },
    St,
    clutter: Clutter,
    components: ui.createStUiRegistry,
  });
  const { api, saved } = createFakeGosApi();
  const result = create({ target: 'desktop', instance: { id: 'probe:0' }, config: { title: 'Probe' }, api });
  assert(result.actor instanceof St.Widget, 'defineGosWidget did not return an St actor.');
  Main.uiGroup.add_child(result.actor);
  const label = result.actor.get_children().find((child) => child instanceof St.Label);
  assert(label?.get_text() === '1 0', `The widget label shows "${label?.get_text()}" instead of "1 0".`);
  instance.increment();
  assert(saved.length === 1 && saved[0].count === 2, `state.set did not call api.saveState once: ${JSON.stringify(saved)}.`);
  result.update();
  assert(label.get_text() === '2 1', `The label did not follow state and tick: "${label.get_text()}".`);
  const button = result.actor.get_children().find((child) => child instanceof St.Button);
  assert(button, 'The GefButton from the UI registry was not rendered as an St.Button.');
  button.emit('clicked', 1);
  assert(saved.length === 2, 'Clicking the GefButton did not update the widget state.');
  // g-os destroys the actor itself, then calls destroy().
  result.actor.destroy();
  result.destroy();
  result.update();
}

async function checkSystemReaders({ Gio, gef }) {
  const readTextFile = gef.createGioTextFileReader(Gio);
  const network = await gef.createLinuxNetworkInfoReader(readTextFile).read();
  assert(network.interfaces.some((entry) => entry.name === 'lo'), 'The network reader did not list the loopback interface.');
  for (const entry of network.interfaces) {
    assert(entry.hardwareAddress === null || /^[0-9a-f]{2}(?::[0-9a-f]{2})+$/.test(entry.hardwareAddress), `Unexpected hardware address for ${entry.name}: ${entry.hardwareAddress}`);
  }
  const system = gef.createLinuxSystemInfoReader(readTextFile);
  await system.read();
  const sample = await system.read();
  assert(sample.memory?.totalBytes > 0, `The system reader returned no memory total: ${JSON.stringify(sample.memory)}`);
}

/** Runs every check; resolves when they all pass. */
export async function checkShellIntegration(modules) {
  checkMenus(modules);
  checkChromeAndMonitors(modules);
  checkDragAndDrop(modules);
  checkAnimations(modules);
  checkGosWidget(modules);
  await checkSystemReaders(modules);
}
