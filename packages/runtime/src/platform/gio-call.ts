/** `Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS` and `GLib.PRIORITY_DEFAULT`: this module imports no `gi://`. */
const NOFOLLOW_SYMLINKS = 1;
const PRIORITY_DEFAULT = 0;
const BATCH = 64;

/**
 * Wraps a Gio `_async`/`_finish` pair in a promise:
 * `gioCall((done) => file.load_contents_async(null, done), (source, result) => source.load_contents_finish(result))`.
 */
export function gioCall<T>(
  start: (done: (source: any, result: any) => void) => void,
  finish: (source: any, result: any) => T,
): Promise<T> {
  return new Promise((resolve, reject) => start((source, result) => {
    try { resolve(finish(source, result)); } catch (error) { reject(error as Error); }
  }));
}

/** Reads a folder in batches, so that a large one never blocks the program. The enumerator is always closed. */
export async function* folderBatches<FileInfo = any>(folder: any, attributes: string, cancellable: any = null): AsyncGenerator<FileInfo[], void> {
  const enumerator = await gioCall<any>(
    (done) => folder.enumerate_children_async(attributes, NOFOLLOW_SYMLINKS, PRIORITY_DEFAULT, cancellable, done),
    (source, result) => source.enumerate_children_finish(result));
  try {
    while (true) {
      const batch = await gioCall<FileInfo[]>(
        (done) => enumerator.next_files_async(BATCH, PRIORITY_DEFAULT, cancellable, done),
        (source, result) => source.next_files_finish(result));
      if (batch.length === 0) return;
      yield batch;
    }
  } finally {
    await gioCall((done) => enumerator.close_async(PRIORITY_DEFAULT, null, done), (source, result) => source.close_finish(result)).catch(() => {});
  }
}
