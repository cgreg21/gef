import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TasksApp } from './tasks.js';
import { CalculatorApp } from './calculator.js';
import { NotesApp, type NoteStorage } from './notes.js';
import { createNoteStorage } from './note-storage.js';

function memoryStorage(initial?: string): NoteStorage {
  let contents = initial;
  return { read: () => contents, write: (value) => { contents = value; } };
}

describe('Kitchen Sink tasks', () => {
  it('creates, edits, completes, filters and deletes a task with a stable identifier', () => {
    const app = new TasksApp();
    app.draft.set('  Ship the demo  ');
    app.add();
    const task = app.tasks.get().at(-1)!;
    expect(task.title).toBe('Ship the demo');
    expect(app.draft.get()).toBe('');
    app.edit(task.id);
    app.editDraft.set('Ship GEF');
    app.saveEdit();
    app.toggle(task.id, true);
    app.filter.set('completed');
    expect(app.visibleTasks).toContainEqual({ ...task, title: 'Ship GEF', completed: true });
    app.filter.set('active');
    expect(app.visibleTasks.some((item) => item.id === task.id)).toBe(false);
    expect(app.summary).toBe('1 active / 3 tasks');
    app.remove(task.id);
    app.draft.set('Next task');
    app.add();
    expect(app.tasks.get().at(-1)!.id).toBeGreaterThan(task.id);
  });

  it('rejects empty titles and preserves an existing task when editing is cancelled', () => {
    const app = new TasksApp();
    app.draft.set('   ');
    app.add();
    expect(app.tasks.get()).toHaveLength(2);
    expect(app.error.get()).not.toBe('');
    app.edit(2);
    app.editDraft.set('');
    app.saveEdit();
    expect(app.editingId.get()).toBe(2);
    expect(app.tasks.get()[1]!.title).toBe('Build a native application');
    app.cancelEdit();
    expect(app.editingId.get()).toBeNull();
    app.edit(2);
    app.remove(2);
    expect(app.editingId.get()).toBeNull();
  });
});

describe('Kitchen Sink calculator', () => {
  it.each([
    ['+', '1.5', '2', '3.5'], ['-', '5', '2', '3'],
    ['*', '-2', '3', '-6'], ['/', '1e2', '4', '25'],
  ])('calculates %s without evaluating input as code', (operation, left, right, result) => {
    const app = new CalculatorApp();
    app.setOperation(operation);
    app.left.set(left);
    app.right.set(right);
    app.calculate();
    expect(app.result.get()).toBe(result);
    expect(app.error.get()).toBe('');
  });

  it.each(['', ' ', 'NaN', 'Infinity', '1 + 2', '0x10', '1,2', '1e999'])('rejects invalid operand %j', (value) => {
    const app = new CalculatorApp();
    app.left.set(value);
    app.calculate();
    expect(app.result.get()).toBe('');
    expect(app.error.get()).not.toBe('');
  });

  it('reports division by zero and overflow, then recovers after correction', () => {
    const app = new CalculatorApp();
    app.setOperation('/');
    app.right.set('-0');
    app.calculate();
    expect(app.error.get()).toContain('zero');
    app.left.set('1e308');
    app.right.set('1e308');
    app.setOperation('*');
    app.calculate();
    expect(app.error.get()).toContain('range');
    app.left.set('4');
    app.right.set('2');
    app.calculate();
    expect(app.result.get()).toBe('8');
    expect(app.error.get()).toBe('');
    app.clear();
    expect(app.result.get()).toBe('');
    expect(app.left.get()).toBe('');
    expect(app.operation.get()).toBe('+');
  });
});

describe('Kitchen Sink notes', () => {
  it('edits, persists and reloads a collection, and searches titles and bodies', () => {
    const storage = memoryStorage();
    const app = new NotesApp(storage);
    app.title.set('  Release  ');
    app.body.set('Publish the native demo');
    expect(app.dirty).toBe(true);
    expect(app.save()).toBe(true);
    expect(app.dirty).toBe(false);
    const reloaded = new NotesApp(storage);
    expect(reloaded.title.get()).toBe('Release');
    expect(reloaded.body.get()).toBe('Publish the native demo');
    reloaded.query.set('  NATIVE ');
    expect(reloaded.filteredNotes.map((note) => note.title)).toEqual(['Release']);
    reloaded.query.set('nothing matches');
    expect(reloaded.filteredNotes).toEqual([]);
  });

  it('protects unsaved changes from selection, creation and deletion until discarded', () => {
    const app = new NotesApp(memoryStorage());
    const initial = app.body.get();
    app.body.set('Unsaved text');
    app.select(2);
    expect(app.selectedId.get()).toBe(1);
    app.create();
    expect(app.selectedId.get()).toBe(1);
    app.remove();
    expect(app.notes.get()).toHaveLength(2);
    expect(app.body.get()).toBe('Unsaved text');
    app.discard();
    expect(app.body.get()).toBe(initial);
    app.select(2);
    expect(app.title.get()).toBe('Ideas');
  });

  it('creates notes with fresh identifiers and persists an empty collection after deletion', () => {
    const storage = memoryStorage('[]');
    const app = new NotesApp(storage);
    app.title.set('First');
    expect(app.save()).toBe(true);
    app.create();
    expect(app.save()).toBe(false);
    app.title.set('Second');
    expect(app.save()).toBe(true);
    expect(app.notes.get().map((note) => note.id)).toEqual([1, 2]);
    app.remove();
    expect(app.selectedId.get()).toBe(1);
    app.remove();
    expect(new NotesApp(storage).notes.get()).toEqual([]);
    expect(app.selectedId.get()).toBeNull();
  });

  it('keeps unsaved edits and the original collection when writing fails', () => {
    const storage: NoteStorage = { read: () => undefined, write: () => { throw new Error('disk full'); } };
    const app = new NotesApp(storage);
    app.body.set('Keep this draft');
    expect(app.save()).toBe(false);
    expect(app.dirty).toBe(true);
    expect(app.body.get()).toBe('Keep this draft');
    expect(app.notes.get()[0]!.body).not.toBe('Keep this draft');
    expect(app.status.get()).toContain('disk full');
    app.discard();
    app.remove();
    expect(app.notes.get()).toHaveLength(2);
    expect(app.selectedId.get()).toBe(1);
  });

  it.each([
    '{broken', '{}', '[{"id":1,"title":"Missing body"}]',
    '[{"id":1,"title":"A","body":""},{"id":1,"title":"B","body":""}]',
    '[{"id":-1,"title":"A","body":""}]',
  ])('does not overwrite invalid saved data %s', (contents) => {
    const storage = memoryStorage(contents);
    const app = new NotesApp(storage);
    expect(app.status.get()).toContain('Could not load');
    app.title.set('New draft');
    expect(app.save()).toBe(false);
    expect(storage.read()).toBe(contents);
  });

  it('preserves read errors and disables writes after an unreadable collection', () => {
    let writes = 0;
    const app = new NotesApp({
      read: () => { throw new Error('permission denied'); },
      write: () => { writes++; },
    });
    expect(app.status.get()).toContain('permission denied');
    app.title.set('Draft');
    expect(app.save()).toBe(false);
    expect(writes).toBe(0);
  });

  it('replaces a real local notes file and leaves no temporary files behind', () => {
    const directory = mkdtempSync(join(tmpdir(), 'gef-notes-'));
    try {
      const file = join(directory, 'data', 'notes.json');
      const storage = createNoteStorage(file);
      expect(storage.read()).toBeUndefined();
      const app = new NotesApp(storage);
      app.body.set('Saved on disk');
      expect(app.save()).toBe(true);
      app.body.set('Replaced on disk');
      expect(app.save()).toBe(true);
      expect(new NotesApp(createNoteStorage(file)).body.get()).toBe('Replaced on disk');
      expect(readdirSync(join(directory, 'data'))).toEqual(['notes.json']);
      writeFileSync(file, '{invalid');
      const invalid = new NotesApp(storage);
      invalid.title.set('Draft');
      expect(invalid.save()).toBe(false);
      expect(storage.read()).toBe('{invalid');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('cleans up a temporary file if the saved collection cannot be replaced', () => {
    const directory = mkdtempSync(join(tmpdir(), 'gef-notes-error-'));
    try {
      const file = join(directory, 'notes.json');
      mkdirSync(file);
      expect(() => createNoteStorage(file).write('[]')).toThrow();
      expect(readdirSync(directory)).toEqual(['notes.json']);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
