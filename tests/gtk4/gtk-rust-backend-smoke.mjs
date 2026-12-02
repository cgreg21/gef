import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileGtplToUiIr, emitGtkRust } from '../../dist/compiler/src/index.js';

if (!['linux', 'win32'].includes(process.platform)) {
  process.stdout.write(`GTK4 Rust native smoke test is unsupported on ${process.platform}; skipped.\n`);
  process.exit(0);
}

const template = `
  <GtkBox orientation="vertical" spacing="8" marginTop="12" halign="center">
    <GtkLabel label="GEF native Rust smoke test" marginStart="4" />
    <GtkButton label="Compile" visible="true" (clicked)="this.save()" />
    <GtkEntry text="Ada" placeholderText="Name" editable="false" />
    <GtkCheckButton label="Enabled" active="true" />\n    <GtkSeparator orientation="horizontal" />\n    <GtkScrolledWindow minContentWidth="240" minContentHeight="120">\n      <GtkLabel label="Scrollable content" />\n    </GtkScrolledWindow>
    <GtkGrid>
      <GtkLabel label="Grid" row="0" column="0" />
      <GtkEntry text="Native" row="0" column="1" />
    </GtkGrid>
  </GtkBox>
`;
const ir = compileGtplToUiIr(template);
assert.equal(ir.success, true, 'The GTK template must compile to UI IR.');

const generated = emitGtkRust(ir.nodes, { callbacks: { save: 'gef_on_save' } });
assert.equal(generated.success, true, generated.diagnostics.join('\n'));
assert.match(generated.source, /^use std::os::raw/m, 'The native GTK backend must emit Rust source.');

const directory = await mkdtemp(join(tmpdir(), 'gef-gtk-rust-'));
try {
  const callbackPath = join(directory, 'callbacks.c');
  const requestedBinaryPath = join(directory, 'gef-generated');
  const binaryPath = process.platform === 'win32' ? `${requestedBinaryPath}.exe` : requestedBinaryPath;
  await writeFile(callbackPath, [
    '#include <gtk/gtk.h>',
    'void gef_on_save(GtkButton *button, gpointer user_data) {',
    '  (void) button;',
    '  (void) user_data;',
    '}',
    '',
  ].join('\n'), 'utf8');

  const templatePath = join(directory, 'view.gtpl');
  await writeFile(templatePath, template, 'utf8');
  const cli = spawnSync(process.execPath, [
    'dist/cli/src/index.js', 'compile-native', templatePath, requestedBinaryPath,
    '--native-source', callbackPath, '--callback', 'save=gef_on_save',
  ], { encoding: 'utf8' });
  assert.ifError(cli.error);
  assert.equal(cli.status, 0, cli.stderr || cli.stdout);

  const binary = await readFile(binaryPath);
  const symbols = spawnSync('nm', ['-g', binaryPath], { encoding: 'utf8' });
  if (symbols.error || symbols.status !== 0) {
    throw new Error(symbols.error?.message ?? symbols.stderr ?? 'Could not inspect linked GTK4 executable symbols.');
  }
  assert.match(symbols.stdout, /\bT gef_on_save\b/, 'The native callback implementation must be linked into the executable.');
  if (process.platform === 'win32') {
    assert.deepEqual([...binary.subarray(0, 2)], [0x4d, 0x5a], 'The output must be a Windows PE executable.');
    process.stdout.write('GTK4 Rust backend linked a native button callback into a valid Windows executable.\n');
  } else {
    assert.deepEqual([...binary.subarray(0, 4)], [0x7f, 0x45, 0x4c, 0x46], 'The output must be an ELF executable.');
    process.stdout.write('GTK4 Rust backend linked a native button callback into a valid ELF executable.\n');
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
