import assert from 'node:assert/strict';
import Gtk from 'gi:Gtk-4.0';
import {
  createGtkRenderHost,
  Router,
} from '../../dist/runtime/src/index.js';
import { createKitchenSinkComponents } from '../../dist/examples/kitchen-sink/components.js';
import { createKitchenSinkDemos } from '../../dist/examples/kitchen-sink/demos.js';

Gtk.init();
const host = createGtkRenderHost(Gtk, { api: 'node-gtk' });
let savedNotes;
const demos = createKitchenSinkDemos({
  read: () => savedNotes,
  write: (contents) => { savedNotes = contents; },
});
const components = createKitchenSinkComponents();
const views = demos.map((demo) => demo.mount(host, components));
assert.equal(views.length, 8);
const router = new Router(demos.map(({ id }, index) => ({
  path: `/${id}`,
  render: () => views[index].node,
})), '/overview');
assert.equal(router.currentRoute?.config.path, '/overview');
assert.equal(router.navigate('/forms'), true);
assert.equal(router.currentRoute?.config.path, '/forms');
assert.equal(router.back(), true);
assert.equal(router.currentRoute?.config.path, '/overview');

function widgets(root) {
  const found = [root];
  for (let child = root.getFirstChild?.(); child; child = child.getNextSibling?.()) {
    found.push(...widgets(child));
  }
  return found;
}

function screen(id) {
  assert.equal(router.navigate(`/${id}`), true);
  const index = demos.findIndex((demo) => demo.id === id);
  return views[index].node;
}

function find(root, Constructor, predicate) {
  const widget = widgets(root).find((item) => item instanceof Constructor && predicate(item));
  assert.ok(widget, `Expected ${Constructor.name} widget in the mounted demo.`);
  return widget;
}

function click(root, label) {
  find(root, Gtk.Button, (button) => widgets(button).some((item) => item instanceof Gtk.Label && item.label === label)).emit('clicked');
}

const tasks = screen('tasks');
find(tasks, Gtk.Entry, (entry) => entry.placeholderText === 'What needs to be done?').setText('Native smoke task');
click(tasks, 'Add task');
find(tasks, Gtk.Label, (label) => label.label === 'Native smoke task');
click(tasks, 'Edit task');
find(tasks, Gtk.Entry, (entry) => !entry.placeholderText).setText('Edited native task');
click(tasks, 'Save task');
find(tasks, Gtk.Label, (label) => label.label === 'Edited native task');
const checkbox = find(tasks, Gtk.CheckButton, () => true);
checkbox.active = false;
click(tasks, 'Active');
find(tasks, Gtk.Label, (label) => label.label === 'Edited native task');
click(tasks, 'Delete task');
assert.ok(!widgets(tasks).some((item) => item instanceof Gtk.Label && item.label === 'Edited native task'));

const notes = screen('notes');
find(notes, Gtk.Entry, (entry) => entry.placeholderText === 'Note title').setText('Smoke note');
find(notes, Gtk.TextView, () => true).buffer.setText('Saved from a real GTK text editor', -1);
assert.equal(demos.find((demo) => demo.id === 'notes').hasUnsavedChanges(), true);
click(notes, 'Save note');
assert.equal(JSON.parse(savedNotes)[0].title, 'Smoke note');
assert.equal(JSON.parse(savedNotes)[0].body, 'Saved from a real GTK text editor');
assert.equal(demos.find((demo) => demo.id === 'notes').hasUnsavedChanges(), false);
const search = find(notes, Gtk.SearchEntry, () => true);
search.setText('no notes match this query');
assert.ok(!widgets(notes).some((item) => item instanceof Gtk.Label && item.label === 'Smoke note'));
search.setText('real GTK text editor');
find(notes, Gtk.Label, (label) => label.label === 'Smoke note');
const noteTitle = find(notes, Gtk.Entry, (entry) => entry.placeholderText === 'Note title');
noteTitle.setText('Unsaved draft');
click(notes, 'New note');
assert.equal(noteTitle.text, 'Unsaved draft');
click(notes, 'Discard changes');
assert.equal(noteTitle.text, 'Smoke note');

const calculator = screen('calculator');
find(calculator, Gtk.Entry, (entry) => entry.placeholderText === '12').setText('7');
find(calculator, Gtk.Entry, (entry) => entry.placeholderText === '3').setText('5');
click(calculator, 'Calculate');
find(calculator, Gtk.Label, (label) => label.label === '12');
find(calculator, Gtk.DropDown, () => true).selected = 3;
find(calculator, Gtk.Entry, (entry) => entry.placeholderText === '3').setText('0');
click(calculator, 'Calculate');
find(calculator, Gtk.Label, (label) => label.label === 'Cannot divide by zero.');
assert.equal(router.back(), true);
assert.equal(router.currentRoute?.config.path, '/notes');
find(notes, Gtk.Button, (button) => widgets(button).some((item) => item instanceof Gtk.Label && item.label === 'Smoke note'));
for (const view of views) {
  assert.ok(view.node, 'Each demo must mount a native GTK widget tree.');
  view.dispose();
}
process.stdout.write('All eight Kitchen Sink screens mounted; task edits, local notes and calculator interactions passed.\n');
