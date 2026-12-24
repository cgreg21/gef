import type { ResourceScope } from '../resources/resource-scope.js';
import { gioCall } from './gio-call.js';

/** Reads a `Gio.File` in the background. */
export function readBytes(file: any, cancellable: any = null): Promise<Uint8Array> {
  return gioCall((done) => file.load_contents_async(cancellable, done), (source, result) => source.load_contents_finish(result)[1]);
}

/** Reads a text file in the background. */
export async function readText(file: any, cancellable: any = null): Promise<string> {
  return new TextDecoder().decode(await readBytes(file, cancellable));
}

/** Reads a small copy of a picture, in the background, that fits in this size. */
export async function readPicture<Pixbuf = any>(GdkPixbuf: any, file: any, width: number, height: number, cancellable: any = null): Promise<Pixbuf> {
  const stream = await gioCall<any>((done) => file.read_async(0, cancellable, done), (source, result) => source.read_finish(result));
  return gioCall<Pixbuf>((done) => GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, width, height, true, cancellable, done),
    (_source, result) => GdkPixbuf.Pixbuf.new_from_stream_finish(result));
}

/** The file that changed, and the other one of a move. */
export type FileChanged = (file: any, other: any) => void;

function watch(start: () => any, changed: FileChanged, scope: ResourceScope): boolean {
  let monitor: any;
  try {
    monitor = start();
  } catch {
    return false;
  }
  scope.add(() => monitor.cancel());
  scope.connect(monitor, 'changed', (_monitor, file, other) => changed(file, other));
  return true;
}

/** Follows a `Gio.File` until the scope is disposed. `flags` are `Gio.FileMonitorFlags`. False when it cannot be followed. */
export const watchFile = (file: any, changed: FileChanged, scope: ResourceScope, flags = 0): boolean =>
  watch(() => file.monitor_file(flags, null), changed, scope);

/** Follows what is in a folder, as `watchFile` does for a file. */
export const watchFolder = (folder: any, changed: FileChanged, scope: ResourceScope, flags = 0): boolean =>
  watch(() => folder.monitor_directory(flags, null), changed, scope);
