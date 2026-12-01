import { randomUUID } from 'node:crypto';
import { linkSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { TextFiles } from './text-editor.js';

function readText(path: string): string {
  if (!lstatSync(path).isFile()) throw new Error('Choose a regular file, not a directory or symbolic link.');
  const contents = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path));
  if (contents.includes('\0')) throw new Error('Binary files are not supported.');
  return contents;
}

/** Local Node adapter. The model has no filesystem or GTK dependency. */
export function createTextFiles(): TextFiles {
  return {
    read: readText,
    write(path, contents, previous) {
      const target = resolve(path);
      if (previous !== undefined && readText(target) !== previous) {
        throw new Error('The file changed on disk. Save to a new path or reopen it before replacing it.');
      }
      const mode = previous === undefined ? 0o600 : lstatSync(target).mode & 0o777;
      const temporaryPath = `${target}.${randomUUID()}.tmp`;
      try {
        writeFileSync(temporaryPath, contents, { encoding: 'utf8', mode, flag: 'wx' });
        if (previous === undefined) {
          // Publishing a new file must never replace a file already at this path.
          linkSync(temporaryPath, target);
        } else {
          if (readText(target) !== previous) throw new Error('The file changed while saving. Try a new path.');
          renameSync(temporaryPath, target);
        }
      } finally {
        rmSync(temporaryPath, { force: true });
      }
    },
  };
}
