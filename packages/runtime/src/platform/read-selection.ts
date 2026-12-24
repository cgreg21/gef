import { gioCall } from './gio-call.js';

/**
 * Reads what an application copied or drags, as one type: null when it is gone, empty or larger than `limit` bytes.
 * `selection` is `global.display.get_selection()`, and `kind` a `Meta.SelectionType`.
 */
export async function readSelection<Bytes = any>(Gio: any, selection: any, kind: number, type: string, limit: number, cancellable: any): Promise<Bytes | null> {
  const output = Gio.MemoryOutputStream.new_resizable();
  try {
    // One byte more than the limit tells a content that is too large from one that just fits.
    await gioCall((done) => selection.transfer_async(kind, type, limit + 1, output, cancellable, done),
      (source, result) => source.transfer_finish(result));
    output.close(null);
  } catch {
    return null;
  }
  const bytes = output.steal_as_bytes();
  const size = bytes.get_size();
  return cancellable.is_cancelled() || size === 0 || size > limit ? null : bytes;
}
