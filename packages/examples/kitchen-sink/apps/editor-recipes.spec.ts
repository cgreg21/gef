import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TextEditorApp, type TextFiles } from './text-editor.js';
import { createTextFiles } from './text-files.js';
import { RecipesApp } from './recipes.js';

function memoryFiles(): TextFiles & { contents: Map<string, string> } {
  const contents = new Map([['/sample.txt', 'A saved document\nSecond line']]);
  return {
    contents,
    read(path) {
      if (!contents.has(path)) throw new Error('File not found');
      return contents.get(path)!;
    },
    write(path, text, previous) {
      if (contents.get(path) !== previous) throw new Error('File already exists or changed');
      contents.set(path, text);
    },
  };
}

describe('Kitchen Sink text editor', () => {
  it('opens, edits, saves, saves a copy and creates a new document', () => {
    const files = memoryFiles();
    const app = new TextEditorApp(files);
    expect(app.dirty).toBe(false);
    app.path.set('/sample.txt');
    expect(app.open()).toBe(true);
    expect(app.summary).toBe('28 characters / 2 lines');
    app.text.set('Updated\n');
    expect(app.dirty).toBe(true);
    expect(app.save()).toBe(true);
    expect(files.read('/sample.txt')).toBe('Updated\n');
    expect(app.dirty).toBe(false);
    app.path.set('/copy.txt');
    expect(app.save()).toBe(true);
    expect(app.openedPath.get()).toBe('/copy.txt');
    expect(files.read('/copy.txt')).toBe('Updated\n');
    app.create();
    expect(app.text.get()).toBe('');
    expect(app.path.get()).toBe('');
    expect(app.openedPath.get()).toBe('');
    expect(app.dirty).toBe(false);
  });

  it('protects edits from open/new and restores the saved version on discard', () => {
    const app = new TextEditorApp(memoryFiles());
    app.path.set('/sample.txt');
    app.open();
    app.text.set('Keep my draft');
    app.path.set('/missing.txt');
    expect(app.open()).toBe(false);
    app.create();
    expect(app.text.get()).toBe('Keep my draft');
    expect(app.openedPath.get()).toBe('/sample.txt');
    app.discard();
    expect(app.text.get()).toBe('A saved document\nSecond line');
    expect(app.dirty).toBe(false);
    expect(app.open()).toBe(false);
    expect(app.status.get()).toContain('File not found');
    expect(app.openedPath.get()).toBe('/sample.txt');
  });

  it('keeps the draft and saved baseline when writing fails or a target exists', () => {
    const files = memoryFiles();
    const app = new TextEditorApp(files);
    app.path.set('/sample.txt');
    app.text.set('Do not overwrite');
    expect(app.save()).toBe(false);
    expect(files.read('/sample.txt')).toBe('A saved document\nSecond line');
    expect(app.dirty).toBe(true);
    app.path.set('/new.txt');
    expect(app.save()).toBe(true);
    app.text.set('Unsaved version');
    files.contents.set('/new.txt', 'External edit');
    expect(app.save()).toBe(false);
    expect(app.text.get()).toBe('Unsaved version');
    expect(app.dirty).toBe(true);
    app.discard();
    expect(app.text.get()).toBe('Do not overwrite');
    expect(files.read('/new.txt')).toBe('External edit');
  });

  it('requires a path for opening and saving', () => {
    const app = new TextEditorApp(memoryFiles());
    app.path.set('   ');
    expect(app.open()).toBe(false);
    expect(app.save()).toBe(false);
    expect(app.status.get()).toContain('Enter a file path');
  });

  it('preserves edits when the filesystem denies a write', () => {
    const app = new TextEditorApp({ read: () => 'Original', write: () => { throw new Error('disk full'); } });
    app.path.set('/document.txt');
    app.open();
    app.text.set('Draft');
    expect(app.save()).toBe(false);
    expect(app.status.get()).toContain('disk full');
    expect(app.dirty).toBe(true);
    app.discard();
    expect(app.text.get()).toBe('Original');
  });
});

describe('Text file adapter', () => {
  function withDirectory(run: (directory: string) => void): void {
    const directory = mkdtempSync(join(tmpdir(), 'gef-editor-'));
    try { run(directory); }
    finally { rmSync(directory, { recursive: true, force: true }); }
  }

  it('creates and replaces real UTF-8 files, preserving BOM and line endings', () => {
    withDirectory((directory) => {
      const path = join(directory, 'document.txt');
      const files = createTextFiles();
      const original = '\uFEFFBonjour à tous\r\n日本語\r\n';
      files.write(path, original, undefined);
      expect(files.read(path)).toBe(original);
      files.write(path, 'Edited\n', original);
      expect(readFileSync(path, 'utf8')).toBe('Edited\n');
      expect(readdirSync(directory)).toEqual(['document.txt']);
    });
  });

  it('refuses existing save-as targets and concurrent changes, and cleans temporary files', () => {
    withDirectory((directory) => {
      const path = join(directory, 'document.txt');
      const files = createTextFiles();
      writeFileSync(path, 'Original');
      expect(() => files.write(path, 'Overwrite', undefined)).toThrow();
      expect(files.read(path)).toBe('Original');
      writeFileSync(path, 'Changed by another application');
      expect(() => files.write(path, 'Overwrite', 'Original')).toThrow('changed on disk');
      expect(files.read(path)).toBe('Changed by another application');
      expect(readdirSync(directory)).toEqual(['document.txt']);
    });
  });

  it('rejects directories, binary data and malformed UTF-8 without changing the open document', () => {
    withDirectory((directory) => {
      const path = join(directory, 'document.txt');
      const app = new TextEditorApp(createTextFiles());
      const sample = app.text.get();
      for (const data of [Buffer.from([0xc3, 0x28]), Buffer.from('binary\0data')]) {
        writeFileSync(path, data);
        app.path.set(path);
        expect(app.open()).toBe(false);
        expect(app.text.get()).toBe(sample);
        expect(app.openedPath.get()).toBe('');
      }
      app.path.set(directory);
      expect(app.open()).toBe(false);
      expect(app.status.get()).toContain('regular file');
    });
  });

  it('does not silently recreate a loaded file that was deleted externally', () => {
    withDirectory((directory) => {
      const path = join(directory, 'document.txt');
      writeFileSync(path, 'Original');
      const app = new TextEditorApp(createTextFiles());
      app.path.set(path);
      app.open();
      app.text.set('Draft');
      rmSync(path);
      expect(app.save()).toBe(false);
      expect(app.dirty).toBe(true);
      expect(readdirSync(directory)).toEqual([]);
    });
  });
});

describe('Kitchen Sink recipes', () => {
  it('shows complete recipes and searches titles, ingredients and categories', () => {
    const app = new RecipesApp();
    expect(app.filteredRecipes).toHaveLength(3);
    for (const recipe of app.recipes) {
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      expect(recipe.steps.length).toBeGreaterThan(0);
      expect(recipe.minutes).toBeGreaterThan(0);
      expect(recipe.servings).toBeGreaterThan(0);
    }
    app.query.set('  CINNAMON  ');
    expect(app.filteredRecipes.map((recipe) => recipe.id)).toEqual(['apple-crumble']);
    expect(app.selected?.title).toBe('Apple crumble');
    app.query.set('lentil');
    expect(app.selected?.id).toBe('lentil-soup');
    app.query.set('vegan');
    expect(app.filteredRecipes.map((recipe) => recipe.id)).toEqual(['lentil-soup']);
  });

  it('combines category and search, handles empty results and retains the chosen recipe', () => {
    const app = new RecipesApp();
    app.select('apple-crumble');
    app.category.set('Vegan');
    expect(app.selected?.id).toBe('lentil-soup');
    app.query.set('apple');
    expect(app.filteredRecipes).toEqual([]);
    expect(app.selected).toBeUndefined();
    app.select('unknown');
    expect(app.selectedId.get()).toBe('apple-crumble');
    app.category.set('All');
    app.query.set('');
    expect(app.selected?.id).toBe('apple-crumble');
  });
});
