import { relative, resolve } from 'node:path';
import type { CliIO } from '../index.js';
import { GOS_WIDGET_PACKAGE_LIMITS, validateGosWidgetManifest } from '../../../runtime/src/widgets/gos-widget-manifest.js';

/**
 * `gef widget-check [directory]`: validates a g-os widget project or staged package. The manifest is checked
 * against the g-os rules; the files it names must exist, and a staged package must stay within the importer
 * limits (512 entries, 32 MiB is checked again by `npm run package`).
 */
export async function runWidgetCheck(
  inputArg: string | undefined,
  io: Pick<CliIO, 'readFile' | 'listFiles' | 'stdout' | 'stderr'>,
): Promise<number> {
  if (inputArg?.startsWith('-')) {
    io.stderr(`Unexpected argument: ${inputArg}`);
    return 2;
  }
  const directory = resolve(inputArg ?? '.');
  let manifest: unknown;
  let files: string[];
  try {
    const source = await io.readFile(resolve(directory, 'widget.json'));
    if (Buffer.byteLength(source) > GOS_WIDGET_PACKAGE_LIMITS.maxManifestBytes) {
      io.stderr('widget.json is larger than 1 MiB.');
      return 1;
    }
    manifest = JSON.parse(source);
    files = (await io.listFiles(directory)).map((file) => relative(directory, file).replaceAll('\\', '/'));
  } catch (error) {
    io.stderr(`Unable to inspect g-os widget: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }

  const errors = validateGosWidgetManifest(manifest).map((message) => `widget.json: ${message}`);
  const record = manifest as Record<string, unknown>;
  const staged = files.includes('widget.js');
  for (const field of ['preview', 'css'] as const) {
    const path = record[field];
    if (typeof path === 'string' && !files.includes(path)) errors.push(`widget.json ${field} "${path}" does not exist.`);
  }
  if (staged && files.length > GOS_WIDGET_PACKAGE_LIMITS.maxEntries) {
    errors.push(`The package has ${files.length} files; g-os accepts at most ${GOS_WIDGET_PACKAGE_LIMITS.maxEntries} files and directories.`);
  }
  if (!staged && !files.includes('src/widget.ts') && !files.includes('src/widget.js')) {
    errors.push('No widget.js package entry or src/widget.ts project entry was found.');
  }

  if (errors.length > 0) {
    for (const error of errors) io.stderr(error);
    return 1;
  }
  io.stdout(`g-os widget "${String(record.id)}" is valid${staged ? ' and ready to import' : ''}.`);
  return 0;
}
