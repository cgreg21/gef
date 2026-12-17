import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleCompiledEntries, copyCompiledAssets } from './bundle-gjs.mjs';

/**
 * Stages a compiled project into `stage`: its entry modules bundled with the framework modules they use
 * (tree-shaken, not minified), its other files (schemas, locales, styles) copied, and its metadata.
 */
export async function stageShellExtension(project, stage, options = {}) {
  const compiled = join(project, 'dist');
  await copyCompiledAssets(compiled, stage);
  await bundleCompiledEntries(compiled, stage, options);
  await cp(join(project, 'metadata.json'), join(stage, 'metadata.json'));
}

export async function packageShellExtension() {
  if (process.platform !== 'linux') throw new Error('GNOME Shell extension packages must be built on Linux.');
  const project = process.cwd();
  const stage = await mkdtemp(join(tmpdir(), 'gef-shell-'));
  try {
    await stageShellExtension(project, stage);
    const standard = new Set(['extension.js', 'metadata.json', 'prefs.js', 'stylesheet.css', 'schemas', 'locale']);
    const extras = (await readdir(stage)).filter((name) => !standard.has(name));
    execFileSync('gnome-extensions', ['pack', '--force', '--out-dir', project, ...extras.flatMap((name) => ['--extra-source', name]), stage], { stdio: 'inherit' });
  } finally { await rm(stage, { recursive: true, force: true }); }
}
