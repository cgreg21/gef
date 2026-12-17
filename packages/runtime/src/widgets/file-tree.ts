/** The file operations a tree copy needs. Paths are absolute and use `/`. */
export interface FileTreeOperations {
  makeDirectory(path: string): void;
  /** Lists a directory without following links. */
  list(path: string): readonly { readonly name: string; readonly type: 'file' | 'directory' | 'other' }[];
  copyFile(source: string, destination: string): void;
}

/** Copies a directory tree: its folders are created, its files copied, and links or special files skipped. */
export function copyFileTree(fs: FileTreeOperations, source: string, destination: string): void {
  fs.makeDirectory(destination);
  for (const entry of fs.list(source)) {
    const from = `${source}/${entry.name}`.replace(/\/{2,}/g, '/');
    const to = `${destination}/${entry.name}`.replace(/\/{2,}/g, '/');
    if (entry.type === 'directory') copyFileTree(fs, from, to);
    else if (entry.type === 'file') fs.copyFile(from, to);
  }
}
