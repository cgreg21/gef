import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleCompiledEntries, bundleFramework, copyCompiledAssets, readBuildSettings } from './bundle-gjs.mjs';

/**
 * Stages a compiled project into `stage`: its entry modules bundled with the framework modules they use
 * (tree-shaken, and minified only when `gef.json` asks for it), its other files (schemas, locales, styles) copied, and its metadata.
 * With `framework: 'shared'`, the framework is staged once in `gef/` and the bundles import that copy.
 */
export async function stageShellExtension(project, stage, options = {}) {
  const compiled = join(project, 'dist');
  const settings = { ...(await readBuildSettings(project)), ...options };
  await copyCompiledAssets(compiled, stage);
  if (settings.framework === 'shared') await bundleFramework(join(stage, 'gef'), settings);
  await bundleCompiledEntries(compiled, stage, settings);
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
