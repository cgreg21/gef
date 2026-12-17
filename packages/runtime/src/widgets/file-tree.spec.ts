import { describe, expect, it } from 'vitest';
import { copyFileTree, type FileTreeOperations } from './file-tree.js';

function memoryFileSystem(tree: Record<string, { type: 'file' | 'directory' | 'other' }>) {
  const made: string[] = [];
  const copied: [string, string][] = [];
  const fs: FileTreeOperations = {
    makeDirectory: path => { made.push(path); },
    list: directory => Object.entries(tree)
      .filter(([path]) => path.startsWith(directory + '/') && !path.slice(directory.length + 1).includes('/'))
      .map(([path, entry]) => ({ name: path.slice(directory.length + 1), type: entry.type })),
    copyFile: (source, destination) => { copied.push([source, destination]); },
  };
  return { fs, made, copied };
}

describe('copyFileTree', () => {
  it('creates folders and copies files, skipping other entries', () => {
    const { fs, made, copied } = memoryFileSystem({
      '/src/a.js': { type: 'file' },
      '/src/assets': { type: 'directory' },
      '/src/assets/icon.svg': { type: 'file' },
      '/src/link': { type: 'other' },
    });
    copyFileTree(fs, '/src', '/dst');
    expect(made).toEqual(['/dst', '/dst/assets']);
    expect(copied).toEqual([['/src/a.js', '/dst/a.js'], ['/src/assets/icon.svg', '/dst/assets/icon.svg']]);
  });
});
