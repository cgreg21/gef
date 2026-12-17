import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const framework = fileURLToPath(new URL('../dist/', import.meta.url));
const skipGenerated = (path) => !/\.(?:map|d\.ts)$/.test(path);
// Framework entry points imported by generated projects, and the framework
// packages embedded next to them (ui depends on runtime and shared).
const frameworkEntries = {
  'gnome-extension-framework/runtime': 'runtime/src/index.js',
  'gnome-extension-framework/ui': 'ui/src/index.js',
  'gnome-extension-framework/platform-gnome-shell': 'ui/src/platform/bootstrap-gnome-shell.js',
  'gnome-extension-framework/platform-gnome-shell-extension': 'ui/src/platform/gnome-shell-extension.js',
};
export const frameworkParts = ['runtime', 'shared', 'ui'];

/** Copies a project's compiled output into `stage`, leaving out source maps and declarations. */
export async function copyCompiledOutput(compiled, stage) {
  await cp(compiled, stage, { recursive: true, filter: (path) => skipGenerated(path) && !frameworkParts.includes(relative(compiled, path)) });
}

/**
 * Rewrites `gnome-extension-framework/*` imports in every staged JavaScript file to relative paths, then
 * embeds the framework runtime, shared and ui modules in the stage, so GJS can load them without npm.
 */
export async function embedFramework(stage) {
  for (const file of await readdir(stage, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.js')) continue;
    const path = join(file.parentPath, file.name);
    const source = await readFile(path, 'utf8');
    let updated = source;
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source);
    for (const ref of ts.preProcessFile(source, true, true).importedFiles.reverse()) {
      const entry = frameworkEntries[ref.fileName];
      if (!entry) continue;
      const specifier = relative(dirname(path), join(stage, entry)).split(sep).join('/');
      scanner.setTextPos(ref.pos);
      scanner.scan();
      updated = updated.slice(0, ref.pos) + JSON.stringify(specifier.startsWith('.') ? specifier : './' + specifier) + updated.slice(scanner.getTextPos());
    }
    if (updated !== source) await writeFile(path, updated);
  }
  for (const part of frameworkParts) {
    await mkdir(join(stage, part), { recursive: true });
    await cp(join(framework, part, 'src'), join(stage, part, 'src'), { recursive: true, filter: skipGenerated });
  }
}

export async function stageShellExtension(project, stage) {
  await copyCompiledOutput(join(project, 'dist'), stage);
  await cp(join(project, 'metadata.json'), join(stage, 'metadata.json'));
  await embedFramework(stage);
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
