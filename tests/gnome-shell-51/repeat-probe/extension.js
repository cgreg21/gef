import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { checkNativeFlex } from './native-flex.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { createGtplRenderRuntime, createStRenderHost, signal } from './candidate/runtime/src/index.js';
import { checkNativeRepeat } from './native-repeat.js';

export default class RepeatProbe extends Extension {
  enable() {
    const host = createStRenderHost(St);
    const runtime = createGtplRenderRuntime(host);
    checkNativeFlex({ host, runtime, signal,
      item: attrs => host.element('StWidget', { width: 20, height: 20, ...attrs }, undefined),
      mount: box => Main.uiGroup.add_child(box),
      allocate: (box, size) => box.allocate(new Clutter.ActorBox({ x1: 0, y1: 0, x2: size, y2: size })),
      visible: (node, value) => node.set_property('visible', value),
      bounds(node, direction) {
        const { x1, x2, y1, y2 } = node.get_allocation_box();
        return direction === 'row' ? [x1, x2 - x1] : [y1, y2 - y1];
      },
    });
    checkNativeRepeat({ host, runtime, signal,
      childrenOf: (list) => list.get_children(), labelOf: (actor) => actor.get_text(),
    });
  }

  disable() {} // The synchronous check disposes its actors before enable returns.
}
