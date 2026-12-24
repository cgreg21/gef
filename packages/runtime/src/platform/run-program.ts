import { gioCall } from './gio-call.js';

/**
 * Runs a program in the background, and returns what it wrote. `input` is a `GLib.Bytes`. Rejects with what the program
 * wrote as an error when it fails, or when it is not there. Cancelling stops it: what it wrote until then is returned.
 */
export async function runProgram(Gio: any, command: readonly string[], cancellable: any = null, input: any = null): Promise<string> {
  const { STDOUT_PIPE, STDERR_PIPE, STDIN_PIPE } = Gio.SubprocessFlags;
  const process = Gio.Subprocess.new([...command], STDOUT_PIPE | STDERR_PIPE | (input ? STDIN_PIPE : 0));
  const id = cancellable?.connect(() => process.force_exit());
  try {
    const [, output, errors] = await gioCall<[boolean, any, any]>(
      (done) => process.communicate_async(input, null, done), (_source, result) => process.communicate_finish(result));
    const text = (bytes: any): string => new TextDecoder().decode(bytes?.toArray() ?? new Uint8Array());
    if (!process.get_successful() && !cancellable?.is_cancelled()) {
      const message = text(errors).trim();
      if (message) throw new Error(message);
      // Rejects with the code of the program, in the language of the user.
      await gioCall((done) => process.wait_check_async(null, done), (_source, result) => process.wait_check_finish(result));
    }
    return text(output);
  } finally {
    if (id) cancellable.disconnect(id);
  }
}
