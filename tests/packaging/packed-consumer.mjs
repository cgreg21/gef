import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [mode = 'build', suppliedArchive, ...extra] = process.argv.slice(2);
if (extra.length || !['exports', 'build', 'desktop', 'extension'].includes(mode)) throw new Error('Usage: npm run test:packed -- [exports|build|desktop|extension] [archive.tgz]');
if (mode === 'extension' && process.platform !== 'linux') throw new Error('The native extension check requires a Linux GNOME Shell 51 host.');
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run via npm run test:packed.');
const repo = fileURLToPath(new URL('../..', import.meta.url));
const name = 'gnome-extension-framework';
const temporary = await mkdtemp(join(tmpdir(), 'gef packed '));
const env = { ...process.env };
delete env.NODE_PATH;
const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path');
env[pathKey] = env[pathKey].split(delimiter).filter((dir) => !/[\\/]node_modules[\\/]\.bin[\\/]?$/i.test(dir)).join(delimiter);

function run(command, args, cwd, capture = false) {
  return execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'], maxBuffer: 8 * 1024 * 1024 });
}
const npm = (args, cwd, capture) => run(process.execPath, [npmCli, ...args], cwd, capture);
const gef = (args, cwd, capture) => npm(['exec', '--offline', '--', 'gef', ...args], cwd, capture);

try {
  const archive = suppliedArchive ? resolve(suppliedArchive) : join(temporary,
    JSON.parse(npm(['pack', '--json', '--pack-destination', temporary], repo, true))[0].filename);
  const integrity = 'sha512-' + createHash('sha512').update(await readFile(archive)).digest('base64');
  console.log(`Testing ${mode} with ${integrity}`);
  async function install(directory, native = false) {
    npm(['install', '--prefer-offline', '--no-audit', '--no-fund', '--save-exact', '--package-lock=true', ...(native ? [] : ['--ignore-scripts']), archive], directory);
    const installed = join(directory, 'node_modules', name);
    assert.equal(await realpath(installed), join(await realpath(directory), 'node_modules', name));
    const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'));
    assert.equal(lock.packages[`node_modules/${name}`]?.integrity, integrity, 'Consumer did not install the candidate archive');
  }
  const bootstrap = join(temporary, 'bootstrap');
  await mkdir(bootstrap);
  await writeFile(join(bootstrap, 'package.json'), '{"name":"gef-consumer","private":true,"type":"module"}\n');
  await install(bootstrap);
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { parseGtpl } from '${name}';
    import { parseGtpl as parse } from '${name}/compiler';
    import { signal } from '${name}/runtime';
    import { createGtkUiRegistry } from '${name}/ui';
    assert.equal(parse, parseGtpl);
    assert.deepEqual(parse('<GtkLabel />').diagnostics, []);
    assert.equal(signal('ready').get(), 'ready');
    assert.ok(createGtkUiRegistry().match('GefButton', {}));
  `], bootstrap);
  if (mode !== 'exports') assert.match(gef(['--help'], bootstrap, true), /Usage:[\s\S]*gef new/);
  const targets = { exports: [], build: ['application', 'extension'], desktop: ['application'], extension: ['extension'] }[mode];
  for (const type of targets) {
    const projectName = type === 'application' ? 'generated-app' : 'gef-generated-smoke';
    const project = join(temporary, projectName);
    gef(['new', projectName, project, '--type', type], bootstrap);
    await install(project, mode === 'desktop');
    gef([mode === 'build' ? 'build' : 'package'], project);
    const dist = join(project, 'dist');
    await access(join(dist, type === 'application' ? 'main.js' : 'extension.js'));
    // Templates are compiled ahead of time into the component class by `gef build`.
    assert.match(await readFile(join(dist, 'app/app.component.js'), 'utf8'), /ɵrender: \(ctx, runtime\) =>/);
    if (mode === 'extension') {
      const archive = join(project, `${projectName}@example.com.shell-extension.zip`);
      const extracted = join(temporary, 'extracted extension');
      run('unzip', ['-q', archive, '-d', extracted], project);
      gef(['ego-check', extracted], project);
      run('bash', ['scripts/test-generated-gnome-extension-51.sh', archive, join(project, 'node_modules', name, 'dist')], repo);
    } else if (mode === 'desktop') {
      const { checkDesktopPackage } = await import('./packed-desktop.mjs');
      await checkDesktopPackage({ dist, temporary, run });
    }
  }
  console.log(`Packed consumer check passed: ${mode}.`);
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 3 });
}
