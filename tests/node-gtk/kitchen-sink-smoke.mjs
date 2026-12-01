import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Gtk from 'gi:Gtk-4.0';
import {
  createGtkRenderHost,
  Router,
} from '../../dist/runtime/src/index.js';
import { createKitchenSinkComponents } from '../../dist/examples/kitchen-sink/components.js';
import { createKitchenSinkDemos } from '../../dist/examples/kitchen-sink/demos.js';
import { createTextFiles } from '../../dist/examples/kitchen-sink/apps/text-files.js';

Gtk.init();
const host = createGtkRenderHost(Gtk, { api: 'node-gtk' });
let savedNotes;
const demos = createKitchenSinkDemos({
  read: () => savedNotes,
  write: (contents) => { savedNotes = contents; },
}, createTextFiles());
const components = createKitchenSinkComponents();
const views = demos.map((demo) => demo.mount(host, components));
assert.equal(views.length, 10);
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

const directory = mkdtempSync(join(tmpdir(), 'gef-editor-smoke-'));
try {
  const editor = screen('editor');
  const path = join(directory, 'document.txt');
  writeFileSync(path, 'Opened from disk\n');
  const pathEntry = find(editor, Gtk.Entry, (entry) => entry.placeholderText === 'Full file path');
  pathEntry.setText(path);
  click(editor, 'Open file');
  const buffer = find(editor, Gtk.TextView, () => true).buffer;
  buffer.setText('Edited in a native GTK text view\n', -1);
  const editorDemo = demos.find((demo) => demo.id === 'editor');
  assert.equal(editorDemo.hasUnsavedChanges(), true);
  click(editor, 'New document');
  assert.equal(editorDemo.hasUnsavedChanges(), true);
  click(editor, 'Save file');
  assert.equal(readFileSync(path, 'utf8'), 'Edited in a native GTK text view\n');
  assert.equal(editorDemo.hasUnsavedChanges(), false);
  buffer.setText('Unsaved text', -1);
  screen('overview');
  screen('editor');
  assert.equal(editorDemo.hasUnsavedChanges(), true);
  click(editor, 'Discard text changes');
  assert.equal(editorDemo.hasUnsavedChanges(), false);
  pathEntry.setText(join(directory, 'copy.txt'));
  click(editor, 'Save file');
  assert.equal(readFileSync(join(directory, 'copy.txt'), 'utf8'), 'Edited in a native GTK text view\n');
  writeFileSync(join(directory, 'copy.txt'), 'External edit');
  buffer.setText('Draft kept after a conflict', -1);
  click(editor, 'Save file');
  assert.equal(readFileSync(join(directory, 'copy.txt'), 'utf8'), 'External edit');
  assert.equal(editorDemo.hasUnsavedChanges(), true);
  find(editor, Gtk.Label, (label) => label.label.includes('changed on disk'));
  click(editor, 'Discard text changes');
} finally {
  rmSync(directory, { recursive: true, force: true });
}

const recipes = screen('recipes');
click(recipes, 'Apple crumble');
find(recipes, Gtk.Label, (label) => label.label === '1 tsp cinnamon');
find(recipes, Gtk.Label, (label) => label.label === '1. Heat the oven to 180 C.');
const recipeSearch = find(recipes, Gtk.SearchEntry, () => true);
recipeSearch.setText('lentils');
find(recipes, Gtk.Label, (label) => label.label === '250 g red lentils');
assert.ok(!widgets(recipes).some((item) => item instanceof Gtk.Label && item.label === '1 tsp cinnamon'));
click(recipes, 'Dessert');
find(recipes, Gtk.Label, (label) => label.label === 'No recipes match your search.');
assert.ok(!widgets(recipes).some((item) => item instanceof Gtk.Label && item.label === '250 g red lentils'));
recipeSearch.setText('');
find(recipes, Gtk.Label, (label) => label.label === '1 tsp cinnamon');
screen('overview');
screen('recipes');
find(recipes, Gtk.Label, (label) => label.label === '1 tsp cinnamon');
for (const view of views) {
  assert.ok(view.node, 'Each demo must mount a native GTK widget tree.');
  view.dispose();
}
process.stdout.write('All ten Kitchen Sink screens mounted; tasks, notes, calculator, text files and recipe interactions passed.\n');
