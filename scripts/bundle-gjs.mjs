import { build } from 'esbuild';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Imports that GNOME Shell and GJS provide at runtime: they stay external in the bundles. */
export const GJS_EXTERNALS = ['gi://*', 'resource:///*', 'system', 'cairo'];

/** The build settings a project sets in its `gef.json` entry; `DEFAULT_SETTINGS` applies when the file or the setting is absent. */
export const BUILD_SETTINGS = ['treeShaking', 'minify', 'sourcemap', 'framework'];
const DEFAULT_SETTINGS = { treeShaking: true, minify: false, sourcemap: false, framework: 'bundle' };

/**
 * Reads the build settings of the project's default entry in `gef.json`: `treeShaking` drops the framework
 * exports a bundle does not use (on by default), `minify` shortens the bundled code (off by default:
 * extensions.gnome.org refuses minified code).
 */
export async function readBuildSettings(project) {
  const settings = { ...DEFAULT_SETTINGS };
  let config;
  try {
    config = JSON.parse(await readFile(join(project, 'gef.json'), 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return settings;
    throw error;
  }
  const name = config.defaultProject ?? Object.keys(config.projects ?? {})[0];
  for (const key of BUILD_SETTINGS) {
    const value = config.projects?.[name]?.[key];
    if (value === undefined) continue;
    if (key === 'framework') {
      if (!FRAMEWORK_MODES.includes(value)) throw new Error(`gef.json framework of "${name}" must be one of: ${FRAMEWORK_MODES.join(', ')}.`);
    } else if (typeof value !== 'boolean') throw new Error(`gef.json ${key} of "${name}" must be true or false.`);
    settings[key] = value;
  }
  return settings;
}

/**
 * The framework entries a shared install provides as one copy: `gnome-extension-framework/<name>` in the
 * compiled code. Their names are the files of the shared folder (`gef/runtime.js`, `gef/ui.js`).
 */
export const FRAMEWORK_NAMES = ['runtime', 'ui'];
const FRAMEWORK_IMPORT = /^gnome-extension-framework\/(runtime|ui)$/;

/**
 * How the framework imports of a bundle are resolved:
 * - `bundle` (default): the framework modules are bundled into the code that uses them;
 * - `shared`: the bundle imports the one shared copy in `<stage>/gef/`, by a relative path;
 * - `marker`: the bundle imports `gef:runtime` or `gef:ui`, which the host replaces with the URI of its shared copy
 *   when it loads the module (a widget lives in a folder the host does not know in advance).
 */
export const FRAMEWORK_MODES = ['bundle', 'shared', 'marker'];

// Every framework import becomes the marker `gef:<name>`: esbuild cannot give the relative path, because a shared
// chunk is written at the root of the output while the module that first needs it may sit in a folder.
const frameworkPlugin = {
  name: 'gef-framework',
  setup(build) {
    build.onResolve({ filter: FRAMEWORK_IMPORT }, (args) => ({ path: `gef:${args.path.split('/')[1]}`, external: true }));
  },
};

/** Replaces each `gef:<name>` marker of the staged files by the relative path of the shared copy in `<stage>/gef/`. */
async function resolveSharedFramework(stage, folder = stage) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) await resolveSharedFramework(stage, file);
    else if (entry.isFile() && extname(entry.name) === '.js') {
      const source = await readFile(file, 'utf8');
      if (!source.includes('gef:')) continue;
      const resolved = source.replace(/(["'])gef:(runtime|ui)\1/g, (_match, quote, name) => {
        const path = relative(dirname(file), join(stage, 'gef', `${name}.js`)).split('\\').join('/');
        return `${quote}${path.startsWith('.') ? path : `./${path}`}${quote}`;
      });
      await writeFile(file, resolved);
    }
  }
}

/**
 * Bundles the compiled entry modules of a project (its top-level `.js` files, or all of them with `allModules`) into `stage`, with the framework
 * modules they use. Unused exports are removed (tree-shaking); the code is minified only when asked. Dynamic imports become
 * chunks next to the entries. Modules that no entry reaches are not written.
 */
export async function bundleCompiledEntries(compiled, stage, { allModules = false, framework = 'bundle', entries: named, treeShaking = true, minify = false, sourcemap = false } = {}) {
  if (!FRAMEWORK_MODES.includes(framework)) throw new Error(`Unknown framework mode: ${framework}`);
  // Every compiled module is an entry when `allModules` is set (tests import single modules); otherwise only the top level.
  // `entries` names the entry modules (paths relative to `compiled`); without it, the top-level modules are the entries.
  const entries = named
    ? named.map((name) => join(compiled, name))
    : (await readdir(compiled, { recursive: allModules, withFileTypes: true }))
      .filter((entry) => entry.isFile() && extname(entry.name) === '.js')
      .map((entry) => join(entry.parentPath ?? entry.path, entry.name));
  if (entries.length === 0) throw new Error(`No compiled entry module in ${compiled}.`);
  await build({
    entryPoints: entries,
    outdir: stage,
    outbase: compiled,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    platform: 'neutral',
    splitting: true,
    treeShaking,
    minify,
    sourcemap,
    legalComments: 'none',
    external: GJS_EXTERNALS,
    plugins: framework === 'bundle' ? [] : [frameworkPlugin],
    logLevel: 'silent',
  });
  await stripModulePathComments(stage);
  if (framework === 'shared') await resolveSharedFramework(stage);
}

/**
 * Bundles the framework's runtime and UI entries into `outdir` (`runtime.js`, `ui.js` and the chunks they share),
 * the single copy that every shared bundle imports.
 */
export async function bundleFramework(outdir, { treeShaking = true, minify = false, sourcemap = false } = {}) {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  await build({
    entryPoints: { runtime: join(dist, 'runtime/src/index.js'), ui: join(dist, 'ui/src/index.js') },
    outdir,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    platform: 'neutral',
    splitting: true,
    treeShaking,
    minify,
    sourcemap,
    legalComments: 'none',
    external: GJS_EXTERNALS,
    logLevel: 'silent',
  });
  await stripModulePathComments(outdir);
}

/**
 * esbuild writes a `// <module path>` line above each module of a non-minified bundle. Those lines only
 * expose the build layout, so the lines that hold nothing but a module path are removed from the bundles,
 * and from their source maps, which describe the generated lines one by one.
 */
async function stripModulePathComments(stage) {
  for (const entry of await readdir(stage, { withFileTypes: true })) {
    if (!entry.isFile() || extname(entry.name) !== '.js') continue;
    const file = join(stage, entry.name);
    const source = await readFile(file, 'utf8');
    const lines = source.split('\n');
    const removed = new Set(lines.flatMap((line, index) => (/^\/\/ \S+\.(?:js|mjs|ts)$/.test(line) ? [index] : [])));
    if (removed.size === 0) continue;
    const withoutRemoved = (list) => list.filter((_line, index) => !removed.has(index));
    const map = await readSourceMap(`${file}.map`);
    if (map) {
      // One group of `mappings` per line. Those of the comments are empty, so the positions of the other groups,
      // relative to the ones before, stay right.
      map.mappings = withoutRemoved(map.mappings.split(';')).join(';');
      await writeFile(`${file}.map`, JSON.stringify(map));
    }
    await writeFile(file, withoutRemoved(lines).join('\n'));
  }
}

/** The source map of a bundle, or undefined when the build makes none. */
async function readSourceMap(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Copies the compiled project's non-script files (schemas, locales, assets) into `stage`. */
export async function copyCompiledAssets(compiled, stage) {
  await cp(compiled, stage, {
    recursive: true,
    filter: (path) => !['.js', '.map', '.ts'].includes(extname(path)),
  });
}
