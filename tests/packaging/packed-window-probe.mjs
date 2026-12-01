import { createRequire } from 'node:module';
import { join } from 'node:path';
const bindings = createRequire(join(process.cwd(), 'package.json'))('node-gtk');
const Gtk = bindings.require('Gtk', '4.0');
const GLib = bindings.require('GLib', '2.0');

GLib.timeoutAdd(GLib.PRIORITY_DEFAULT, 100, () => {
  const windows = Gtk.Window.getToplevels();
  for (let index = 0; index < windows.getNItems(); index++) {
    const window = windows.getItem(index);
    if (window.getTitle() === 'generated-app' && window.getMapped()) {
      console.log('Packed window displayed: generated-app');
      window.close();
      return false;
    }
  }
  return true;
});
