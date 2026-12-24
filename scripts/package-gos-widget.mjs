import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleCompiledEntries, copyCompiledAssets, readBuildSettings } from './bundle-gjs.mjs';
import {
  GOS_WIDGET_PACKAGE_LIMITS,
  validateGosWidgetManifest,
} from '../dist/runtime/src/widgets/gos-widget-manifest.js';

/**
 * Checks a staged g-os widget package directory against the g-os importer rules: manifest, entry and
 * assets present, no links or special files, at most 512 entries and 32 MiB, manifest under 1 MiB.
 * Returns a list of problems, empty when the package can be imported.
 */
export async function checkGosWidgetPackage(directory) {
  const errors = [];
  let manifest;
  try {
    const manifestPath = join(directory, 'widget.json');
    if ((await lstat(manifestPath)).size > GOS_WIDGET_PACKAGE_LIMITS.maxManifestBytes) errors.push('widget.json is larger than 1 MiB.');
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    return [`Unable to read widget.json: ${error instanceof Error ? error.message : String(error)}`];
  }
  errors.push(...validateGosWidgetManifest(manifest).map((message) => `widget.json: ${message}`));

  let entries = 0;
  let bytes = 0;
  const files = new Set();
  const walk = async (current) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      const name = relative(directory, path).split(sep).join('/');
      entries += 1;
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) {
        bytes += (await lstat(path)).size;
        files.add(name);
      } else errors.push(`${name}: links and special files are refused by g-os.`);
    }
  };
  await walk(directory);
  if (entries > GOS_WIDGET_PACKAGE_LIMITS.maxEntries) errors.push(`The package has ${entries} files and directories; g-os accepts at most ${GOS_WIDGET_PACKAGE_LIMITS.maxEntries}.`);
  if (bytes > GOS_WIDGET_PACKAGE_LIMITS.maxTotalBytes) errors.push('The package is larger than 32 MiB.');
  // g-os loads the entry alone (its framework imports are resolved by name): a widget is one file.
  const modules = [...files].filter((name) => name.endsWith('.js') && name !== manifest?.entry);
  if (modules.length > 0) errors.push(`The package has other modules than the entry: ${modules.join(', ')}. Bundle them into the entry.`);
  for (const field of ['entry', 'preview', 'css']) {
    const path = manifest?.[field];
    if (typeof path === 'string' && !files.has(path)) errors.push(`widget.json ${field} "${path}" is missing from the package.`);
  }
  return errors;
}

/**
 * Stages a GEF g-os widget project as an importable package folder:
 * widget.json, the compiled `widget.js` and its modules, the declared CSS, preview and `assets/`,
 * and its imports of the framework as `gef:runtime` and `gef:ui`: g-os provides the framework and resolves them when it
 * loads the widget. The result goes to `dist-widget/<id>/` unless `output` is given.
 */
export async function packageGosWidget({ project = process.cwd(), output } = {}) {
  const manifest = JSON.parse(await readFile(join(project, 'widget.json'), 'utf8'));
  const manifestErrors = validateGosWidgetManifest(manifest);
  if (manifestErrors.length > 0) throw new Error(`Invalid widget.json:\n- ${manifestErrors.join('\n- ')}`);
  const stage = resolve(output ?? join(project, 'dist-widget', manifest.id));
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await copyCompiledAssets(join(project, 'dist'), stage);
  // Only the manifest's entry is a module of the widget: other compiled files left in dist/ by an earlier build are not.
  // A widget always imports the framework by marker: g-os resolves it. The `framework` setting does not apply here.
  await bundleCompiledEntries(join(project, 'dist'), stage, { ...(await readBuildSettings(project)), framework: 'marker', entries: [manifest.entry] });
  await cp(join(project, 'widget.json'), join(stage, 'widget.json'));
  for (const asset of [manifest.preview, manifest.css]) {
    if (typeof asset === 'string') await cp(join(project, asset), join(stage, asset));
  }
  try {
    await cp(join(project, 'assets'), join(stage, 'assets'), { recursive: true });
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const errors = await checkGosWidgetPackage(stage);
  if (errors.length > 0) throw new Error(`The staged widget cannot be imported by g-os:\n- ${errors.join('\n- ')}`);
  process.stdout.write(`g-os widget package ready: ${relative(project, stage) || stage}\nImport this folder from the g-os widget manager.\n`);
  return stage;
}

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

/**
 * Zips the staged package `dist-widget/<id>/` as `dist-widget/<id>-<version>.zip`, to attach to the release of the widget,
 * and prints its SHA-256 with the entry for the `widgets.lock.json` of g-os. The repository of the entry is the one of
 * package.json (`"repository": "github:owner/name"`).
 */
export async function releaseGosWidget({ project = process.cwd() } = {}) {
  const { id, version } = await readJson(join(project, 'widget.json'));
  const { version: packageVersion, repository } = await readJson(join(project, 'package.json'));
  if (version !== packageVersion) throw new Error(`widget.json (${version}) and package.json (${packageVersion}) have different versions.`);
  if (typeof repository !== 'string') throw new Error('package.json needs "repository": "github:owner/name".');
  const stage = join(project, 'dist-widget');
  const errors = await checkGosWidgetPackage(join(stage, id));
  if (errors.length > 0) throw new Error(`Run gef package first:\n- ${errors.join('\n- ')}`);
  const archive = join(stage, `${id}-${version}.zip`);
  await rm(archive, { force: true });
  execFileSync('zip', ['-qrX', archive, id], { cwd: stage });
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
  const entry = { [id]: { repository: repository.replace(/^github:/, ''), version, sha256 } };
  process.stdout.write(`${archive}\nsha256 ${sha256}\n\nwidgets.lock.json:\n${JSON.stringify(entry, null, 2)}\n`);
  return { archive, entry };
}

/** The tests every g-os widget has in common, for `node --test` after a build: `testGosWidget(new URL('..', import.meta.url))`. */
export async function testGosWidget(project) {
  const { test } = await import('node:test');
  const directory = fileURLToPath(project);
  const read = (name) => readJson(join(directory, name));

  test('package.json and widget.json have the same version', async () => {
    assert.equal((await read('widget.json')).version, (await read('package.json')).version);
  });

  test('widget.json declares the g-os versions it supports', async () => {
    assert.match((await read('widget.json')).requires['g-os'], /\d+\.\d+\.\d+/);
  });

  test('the compiled module exports create(context) and imports nothing from outside', async () => {
    const source = await readFile(join(directory, 'dist/widget.js'), 'utf8');
    assert.match(source, /export const create = /);
    assert.doesNotMatch(source, /from '\.\.\//);
  });

  test('the staged package can be imported by g-os', async () => {
    assert.deepEqual(await checkGosWidgetPackage(await packageGosWidget({ project: directory })), []);
  });
}
