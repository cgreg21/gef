import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error the bundler is a plain .mjs script shipped with the package
import { bundleCompiledEntries, bundleFramework, readBuildSettings } from '../../../scripts/bundle-gjs.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

/** A compiled project: a top-level entry and a nested one, both importing the framework. */
async function project(root: string) {
  const compiled = join(root, 'compiled');
  await mkdir(join(compiled, 'sub'), { recursive: true });
  // The framework resolves from the project, as it does in a real one.
  await mkdir(join(root, 'node_modules'), { recursive: true });
  await symlink(resolve(__dirname, '../../..'), join(root, 'node_modules', 'gnome-extension-framework'), 'dir');
  await writeFile(join(compiled, 'extension.js'), "import { Component } from 'gnome-extension-framework/runtime';\nexport const a = Component;\n");
  await writeFile(join(compiled, 'sub', 'panel.js'), "import { Component } from 'gnome-extension-framework/runtime';\nexport const b = Component;\n");
  return compiled;
}

describe('framework modes of the bundler', () => {
  let root: string;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'gef-modes-')); });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it('marker mode writes the gef:runtime marker, so a host can resolve it', async () => {
    const compiled = await project(root);
    const stage = join(root, 'widget');
    await bundleCompiledEntries(compiled, stage, { framework: 'marker' });
    const entry = await readFile(join(stage, 'extension.js'), 'utf8');
    expect(entry).toContain('"gef:runtime"');
    expect(entry).not.toContain('class Component');
  });

  it('shared mode points each file at the one shared copy, relative to its own folder', async () => {
    const compiled = await project(root);
    const stage = join(root, 'shell');
    await bundleFramework(join(stage, 'gef'));
    await bundleCompiledEntries(compiled, stage, { framework: 'shared', allModules: true });
    expect(await readFile(join(stage, 'extension.js'), 'utf8')).toContain('"./gef/runtime.js"');
    expect(await readFile(join(stage, 'sub', 'panel.js'), 'utf8')).toContain('"../gef/runtime.js"');
    expect(await readFile(join(stage, 'gef', 'runtime.js'), 'utf8')).toMatch(/export\s*\{/);
  });

  it('bundle mode keeps the framework inside the code, as before', async () => {
    const compiled = await project(root);
    const stage = join(root, 'bundled');
    await bundleCompiledEntries(compiled, stage);
    expect(await readFile(join(stage, 'extension.js'), 'utf8')).not.toContain('gef:');
  });

  it('only the named entries are bundled, so a leftover compiled file is not part of the package', async () => {
    const compiled = await project(root);
    await writeFile(join(compiled, 'stale.js'), 'export const old = 1;\n');
    const stage = join(root, 'named');
    await bundleCompiledEntries(compiled, stage, { framework: 'marker', entries: ['extension.js'] });
    expect(await readFile(join(stage, 'extension.js'), 'utf8')).toContain('"gef:runtime"');
    await expect(readFile(join(stage, 'stale.js'), 'utf8')).rejects.toThrow();
  });

  it('an unknown mode is refused', async () => {
    const compiled = await project(root);
    await expect(bundleCompiledEntries(compiled, join(root, 'x'), { framework: 'nope' })).rejects.toThrow('Unknown framework mode');
  });

  it('build settings are read from gef.json, with their defaults when absent', async () => {
    const defaults = { treeShaking: true, minify: true, sourcemap: false, framework: 'bundle' };
    expect(await readBuildSettings(root)).toEqual(defaults);
    const write = (entry: object) => writeFile(join(root, 'gef.json'), JSON.stringify({ version: 1, defaultProject: 'app', projects: { app: entry } }));
    await write({ treeShaking: false });
    expect(await readBuildSettings(root)).toEqual({ ...defaults, treeShaking: false });
    await write({ minify: false, sourcemap: true, framework: 'shared' });
    expect(await readBuildSettings(root)).toEqual({ ...defaults, minify: false, sourcemap: true, framework: 'shared' });
    await write({});
    expect(await readBuildSettings(root)).toEqual(defaults);
    await write({ minify: 'no' });
    await expect(readBuildSettings(root)).rejects.toThrow('must be true or false');
    await write({ framework: 'everything' });
    await expect(readBuildSettings(root)).rejects.toThrow('must be one of');
  });

  it('a source map is written only when sourcemap is on', async () => {
    const compiled = await project(root);
    const off = join(root, 'map-off');
    const on = join(root, 'map-on');
    await bundleCompiledEntries(compiled, off, {});
    await bundleCompiledEntries(compiled, on, { sourcemap: true });
    await expect(readFile(join(off, 'extension.js.map'), 'utf8')).rejects.toThrow();
    expect(await readFile(join(on, 'extension.js.map'), 'utf8')).toContain('"mappings"');
  });

  it('minification is on by default and turning it off keeps the code readable', async () => {
    const compiled = await project(root);
    const minified = join(root, 'minified');
    const plain = join(root, 'plain');
    await bundleCompiledEntries(compiled, minified, {});
    await bundleCompiledEntries(compiled, plain, { minify: false });
    const source = async (dir: string) => readFile(join(dir, 'extension.js'), 'utf8');
    expect(await source(plain)).toMatch(/\n {2}\S/);
    expect(await source(minified)).not.toMatch(/\n {2}\S/);
    expect((await source(plain)).length).toBeGreaterThan((await source(minified)).length);
  });

  it('turning tree-shaking off keeps the framework code that the bundle does not use', async () => {
    const compiled = await project(root);
    const shaken = join(root, 'shaken');
    const kept = join(root, 'kept');
    await bundleCompiledEntries(compiled, shaken, { treeShaking: true });
    await bundleCompiledEntries(compiled, kept, { treeShaking: false });
    const size = async (dir: string) => (await readFile(join(dir, 'extension.js'), 'utf8')).length;
    expect(await size(kept)).toBeGreaterThan((await size(shaken)) * 2);
  });
});
