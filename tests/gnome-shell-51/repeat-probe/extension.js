import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { createGtplRenderRuntime, createStRenderHost, signal } from './candidate/runtime/src/index.js';
import { checkNativeRepeat } from './native-repeat.js';

export default class RepeatProbe extends Extension {
  enable() {
    const host = createStRenderHost(St);
    checkNativeRepeat({ host, runtime: createGtplRenderRuntime(host), signal,
      childrenOf: (list) => list.get_children(), labelOf: (actor) => actor.get_text(),
    });
  }

  disable() {} // The synchronous check disposes its actors before enable returns.
}
