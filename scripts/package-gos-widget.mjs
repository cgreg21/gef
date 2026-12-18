import { cp, lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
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
