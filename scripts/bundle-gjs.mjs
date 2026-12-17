import { build } from 'esbuild';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

/** Imports that GNOME Shell and GJS provide at runtime: they stay external in the bundles. */
export const GJS_EXTERNALS = ['gi://*', 'resource:///*', 'system'];

/**
 * Bundles the compiled entry modules of a project (its top-level `.js` files, or all of them with `allModules`) into `stage`, with the framework
 * modules they use. Unused exports are removed (tree-shaking) and nothing is minified. Dynamic imports become
 * chunks next to the entries. Modules that no entry reaches are not written.
 */
export async function bundleCompiledEntries(compiled, stage, { allModules = false } = {}) {
  // Every compiled module is an entry when `allModules` is set (tests import single modules); otherwise only the top level.
  const entries = (await readdir(compiled, { recursive: allModules, withFileTypes: true }))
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
    treeShaking: true,
    minify: false,
    sourcemap: false,
    legalComments: 'none',
    external: GJS_EXTERNALS,
    logLevel: 'silent',
  });
  await stripModulePathComments(stage);
}

/**
 * esbuild writes a `// <module path>` line above each module of a non-minified bundle. Those lines only
 * expose the build layout, so the lines that hold nothing but a module path are removed from the bundles.
 */
async function stripModulePathComments(stage) {
  for (const entry of await readdir(stage, { withFileTypes: true })) {
    if (!entry.isFile() || extname(entry.name) !== '.js') continue;
    const file = join(stage, entry.name);
    const source = await readFile(file, 'utf8');
    const kept = source.split('\n').filter((line) => !/^\/\/ \S+\.(?:js|mjs|ts)$/.test(line)).join('\n');
    if (kept !== source) await writeFile(file, kept);
  }
}

/** Copies the compiled project's non-script files (schemas, locales, assets) into `stage`. */
export async function copyCompiledAssets(compiled, stage) {
  await cp(compiled, stage, {
    recursive: true,
    filter: (path) => !['.js', '.map', '.ts'].includes(extname(path)),
  });
}
