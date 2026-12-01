import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export async function stageShellExtension(project, stage) {
  const compiled = join(project, 'dist');
  const framework = fileURLToPath(new URL('../dist/', import.meta.url));
  const filter = (path) => !/\.(?:map|d\.ts)$/.test(path);
  await cp(compiled, stage, { recursive: true, filter: (path) => filter(path) && !['runtime', 'shared'].includes(relative(compiled, path)) });
  await cp(join(project, 'metadata.json'), join(stage, 'metadata.json'));
  const entry = join(stage, 'runtime/src/index.js');
  for (const file of await readdir(stage, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.js')) continue;
    const path = join(file.parentPath, file.name);
    const source = await readFile(path, 'utf8');
    const specifier = relative(dirname(path), entry).split(sep).join('/');
    let updated = source;
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source);
    for (const ref of ts.preProcessFile(source, true, true).importedFiles.reverse()) {
      if (ref.fileName !== 'gnome-extension-framework/runtime') continue;
      scanner.setTextPos(ref.pos);
      scanner.scan();
      updated = updated.slice(0, ref.pos) + JSON.stringify(specifier.startsWith('.') ? specifier : './' + specifier) + updated.slice(scanner.getTextPos());
    }
    if (updated !== source) await writeFile(path, updated);
  }
  for (const part of ['runtime', 'shared']) {
    await mkdir(join(stage, part), { recursive: true });
    await cp(join(framework, part, 'src'), join(stage, part, 'src'), { recursive: true, filter });
  }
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
