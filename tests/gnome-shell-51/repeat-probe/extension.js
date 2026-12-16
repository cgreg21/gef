import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import { checkShellIntegration } from './shell-integration.js';
import { checkNativeFlex, checkNativeGrow, checkNativeWrap } from './native-flex.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as gef from './candidate/runtime/src/index.js';
import * as ui from './candidate/ui/src/index.js';
import { checkNativeRepeat } from './native-repeat.js';

export default class RepeatProbe extends Extension {
  enable() {
    const stage = Shell.Global.get().stage;
    const result = GLib.build_filenamev([this.path, 'probe-result']);
    const deadline = GLib.get_monotonic_time() + 20 * GLib.USEC_PER_SEC;
    // Extension enable can run before the first stage map. Clutter skips
    // allocation of unmapped actors, whose boxes still contain infinity.
    this._task = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
      if (!stage.is_mapped() && GLib.get_monotonic_time() < deadline) return GLib.SOURCE_CONTINUE;
      this._task = 0;
      const fail = (error) => GLib.file_set_contents(result, `${error}\n${error.stack}`);
      try {
        if (!stage.is_mapped()) throw new Error(`Unmapped Shell stage: visible=${stage.visible}, size=${stage.width}x${stage.height}`);
        this._check(stage);
        checkShellIntegration({ St, Clutter, Gio, Main, PopupMenu, DND, gef, ui })
          .then(() => GLib.file_set_contents(result, 'ok'), fail);
      } catch (error) {
        fail(error);
      }
      return GLib.SOURCE_REMOVE;
    });
  }

  _check(stage) {
    const { createGtplRenderRuntime, createStRenderHost, signal } = gef;
    const host = createStRenderHost(St, { clutter: Clutter });
    const runtime = createGtplRenderRuntime(host);
    checkNativeFlex({ host, runtime, signal,
      item: attrs => host.element('StWidget', { width: 20, height: 20, ...attrs }, undefined),
      mount: box => stage.add_child(box),
      allocate(box, size) {
        if (!box.is_mapped()) throw new Error('Flex probe did not map on the Shell stage.');
        const rect = new Clutter.ActorBox();
        rect.init(0, 0, size, size);
        box.allocate(rect);
      },
      visible: (node, value) => node.set_property('visible', value),
      bounds(node, direction) {
        if (!node.is_mapped()) throw new Error(`Flex child is unmapped (visible: ${node.visible}).`);
        const { x1, x2, y1, y2 } = node.get_allocation_box();
        return direction === 'row' ? [x1, x2 - x1] : [y1, y2 - y1];
      },
    });
    checkNativeGrow({ host, runtime, signal,
      item: (size, attrs) => host.element('StWidget', { width: size, height: size, ...attrs }, undefined),
      mount: box => stage.add_child(box),
      allocate(box, size) {
        const area = new Clutter.ActorBox();
        area.init(0, 0, size, size);
        box.allocate(area);
      },
      visible: (node, value) => node.set_property('visible', value),
      bounds(node, direction) {
        const slot = node.get_parent().get_allocation_box(), child = node.get_allocation_box();
        return direction === 'row' ? [slot.x1 + child.x1, child.x2 - child.x1] : [slot.y1 + child.y1, child.y2 - child.y1];
      },
    });
    checkNativeWrap({ host, runtime, signal,
      item: () => host.element('StWidget', { width: 20, height: 20 }, undefined),
      mount: box => stage.add_child(box),
      allocate(box, width, height, row) {
        // Negotiate the natural size along the layout's request axis before allocation.
        if (row) { box.get_preferred_width(-1); box.get_preferred_height(width); }
        else { box.get_preferred_height(-1); box.get_preferred_width(height); }
        const area = new Clutter.ActorBox();
        area.init(0, 0, width, height);
        box.allocate(area);
      },
      visible: (node, value) => node.set_property('visible', value),
      rect(node) {
        const { x1, y1, x2, y2 } = node.get_allocation_box();
        return [x1, y1, x2 - x1, y2 - y1];
      },
    });
    checkNativeRepeat({ host, runtime, signal,
      childrenOf: (list) => list.get_children(), labelOf: (actor) => actor.get_text(),
    });
  }

  disable() {
    if (this._task) GLib.Source.remove(this._task);
    this._task = 0;
  }
}
