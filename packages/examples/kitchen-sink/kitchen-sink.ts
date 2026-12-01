import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Gtk from 'gi:Gtk-4.0';
import GLib from 'gi:GLib-2.0';
import {
  createGtkRenderHost,
  Router,
  type GtkActor,
  type GtplRenderView,
} from '../../runtime/src/index.js';
import { createKitchenSinkComponents } from './components.js';
import { createKitchenSinkDemos, type KitchenSinkDemo } from './demos.js';
import { createNoteStorage, notesFilePath } from './apps/note-storage.js';
import { createTextFiles } from './apps/text-files.js';

Gtk.init();

const demos = createKitchenSinkDemos(createNoteStorage(notesFilePath()), createTextFiles());

const host = createGtkRenderHost(Gtk, { api: 'node-gtk' });
const components = createKitchenSinkComponents();
const views = new Map<string, GtplRenderView<GtkActor>>();
for (const demo of demos) {
  views.set(demo.id, demo.mount(host, components));
}

const router = new Router<GtkActor>(demos.map((demo) => ({
  path: `/${demo.id}`,
  render: () => views.get(demo.id)!.node,
})), '/overview');

const loop = GLib.MainLoop.new(null, false);
const window = new Gtk.Window({
  title: 'GEF Kitchen Sink',
  defaultWidth: 1180,
  defaultHeight: 820,
});

const root = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 0 });
const header = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 12 });
const title = new Gtk.Label({ label: 'GEF Kitchen Sink', xalign: 0, hexpand: true });
const backButton = new Gtk.Button({ label: 'Back' });
const forwardButton = new Gtk.Button({ label: 'Forward' });
const sourceButton = new Gtk.Button({ label: 'View source' });

header.append(title);
header.append(backButton);
header.append(forwardButton);
header.append(sourceButton);
root.append(header);

const body = new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 16 });
const navigation = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 });
navigation.setSizeRequest(210, -1);

const stack = new Gtk.Stack();
stack.setHexpand(true);
stack.setVexpand(true);
stack.setTransitionType(Gtk.StackTransitionType.CROSSFADE);

for (const demo of demos) {
  const view = views.get(demo.id);
  if (!view) throw new Error(`Missing mounted demo: ${demo.id}`);
  stack.addNamed(view.node, demo.id);
}

body.append(navigation);
body.append(stack);
root.append(body);
window.setChild(root);

const firstDemo = demos[0];
if (!firstDemo) throw new Error('Kitchen Sink requires at least one demo.');

let selectedDemo = firstDemo;

function selectDemo(demo: KitchenSinkDemo): void {
  router.navigate(`/${demo.id}`);
}

function updateRoute(route: typeof router.currentRoute): void {
  const demo = demos.find((item) => route?.config.path === `/${item.id}`);
  if (!demo) return;
  selectedDemo = demo;
  stack.setVisibleChildName(demo.id);
  title.setLabel(demo.title);
  backButton.setSensitive(router.canGoBack);
  forwardButton.setSensitive(router.canGoForward);
}

const stopRouter = router.state.subscribe(({ route }) => updateRoute(route));
updateRoute(router.currentRoute);

for (const demo of demos) {
  const button = new Gtk.Button({ label: demo.title });
  button.setHexpand(true);
  button.on('clicked', () => selectDemo(demo));
  navigation.append(button);
}

backButton.on('clicked', () => router.back());
forwardButton.on('clicked', () => router.forward());

sourceButton.on('clicked', () => {
  const sourceWindow = new Gtk.Window({
    title: `Source - ${selectedDemo.title}`,
    transientFor: window,
    modal: true,
    defaultWidth: 760,
    defaultHeight: 620,
  });
  const tabs = new Gtk.Notebook();
  for (const file of selectedDemo.sources) {
    const sourcePath = resolve(process.cwd(), 'packages/examples/kitchen-sink', file);
    let source: string;
    try { source = readFileSync(sourcePath, 'utf8'); }
    catch (error) { source = `Could not read ${file}: ${String(error)}`; }
    const scroll = new Gtk.ScrolledWindow();
    const code = new Gtk.Label({
      label: source,
      xalign: 0,
      yalign: 0,
      selectable: true,
      wrap: false,
      marginTop: 16,
      marginBottom: 16,
      marginStart: 16,
      marginEnd: 16,
    });
    scroll.setChild(code);
    tabs.appendPage(scroll, new Gtk.Label({ label: file }));
  }
  sourceWindow.setChild(tabs);
  sourceWindow.present();
});

let discardOnClose = false;
let closeDialog: any;
window.on('close-request', () => {
  if (!discardOnClose && demos.some((demo) => demo.hasUnsavedChanges?.())) {
    if (closeDialog) { closeDialog.present(); return true; }
    closeDialog = new Gtk.MessageDialog({
      transientFor: window, modal: true,
      text: 'Discard unsaved changes?',
      secondaryText: 'Return to Notes or Text editor to save your changes, or discard them and close.',
      messageType: Gtk.MessageType.WARNING,
      buttons: Gtk.ButtonsType.NONE,
    });
    closeDialog.addButton('Cancel', Gtk.ResponseType.CANCEL);
    closeDialog.addButton('Discard and close', Gtk.ResponseType.ACCEPT);
    closeDialog.setDefaultResponse(Gtk.ResponseType.CANCEL);
    closeDialog.on('response', (response: number) => {
      closeDialog.destroy();
      closeDialog = undefined;
      if (response === Gtk.ResponseType.ACCEPT) { discardOnClose = true; window.close(); }
    });
    closeDialog.present();
    return true;
  }
  stopRouter();
  for (const view of views.values()) view.dispose();
  loop.quit();
  return false;
});

window.present();
loop.run();
