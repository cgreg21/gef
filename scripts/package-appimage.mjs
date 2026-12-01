import { execFileSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, open, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

if (process.platform !== 'linux') throw new Error('AppImages must be built on Linux.');
const root = process.cwd();
const { bundle, version } = JSON.parse(await readFile('package.json', 'utf8'));
if (![bundle?.name, bundle?.id, version].every((part) => typeof part === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(part))) {
  throw new Error('Expected bundle.name, bundle.id and version usable as filenames.');
}
const output = resolve('dist');
const entry = typeof bundle.entry === 'string' && bundle.entry ? relative(output, resolve(bundle.entry)) : '';
if (!entry || entry.startsWith('../') || entry === '..' || isAbsolute(entry)) throw new Error('bundle.entry must point to a compiled file inside dist.');
await access(join(output, entry));
const base = `${bundle.name}-linux-${process.arch}`;
const imageName = `${bundle.name}-${version}-linux-${process.arch}.AppImage`;
const scratch = await mkdtemp(join(tmpdir(), 'gef-appimage-'));
try {
  const appDir = join(scratch, 'AppDir');
  const lib = join(appDir, 'usr/lib');
  const payload = join(lib, base);
  const app = join(payload, 'app');
  const bin = join(appDir, 'usr/bin');
  await mkdir(join(app, 'dist'), { recursive: true });
  await mkdir(bin, { recursive: true });
  for (const item of await readdir(output)) {
    if (item === base || item.endsWith('.AppDir') || /\.(?:AppImage|tar\.gz|zip|dmg|app)$/i.test(item)) continue;
    await cp(join(output, item), join(app, 'dist', item), { recursive: true });
  }
  await cp('node_modules', join(app, 'node_modules'), { recursive: true, dereference: true });
  await cp('package.json', join(app, 'package.json'));
  try { await cp('assets', join(app, 'assets'), { recursive: true }); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await cp(process.execPath, join(payload, 'node'));
  await writeFile(join(payload, bundle.name), [
    '#!/bin/sh', 'set -eu', 'HERE="$(dirname "$(readlink -f "$0")")"', 'cd "$HERE/app"',
    `exec "$HERE/node" --import node-gtk/register './dist/${entry.replaceAll("'", "'\\''")}' "$@"`, '',
  ].join('\n'), { mode: 0o755 });
  const tarball = `${base}.tar.gz`;
  execFileSync('tar', ['-czf', join(scratch, tarball), '-C', lib, base], { stdio: 'inherit' });
  await symlink(`../lib/${base}/${bundle.name}`, join(bin, bundle.name));
  await symlink(`usr/bin/${bundle.name}`, join(appDir, 'AppRun'));
  const desktop = join(scratch, `${bundle.id}.desktop`);
  await writeFile(desktop, `[Desktop Entry]\nType=Application\nName=${bundle.name}\nExec=${bundle.name}\nIcon=${bundle.id}\nTerminal=false\nCategories=Development;\n`);
  const icon = join(scratch, `${bundle.id}${bundle.icon ? extname(bundle.icon) : '.svg'}`);
  if (bundle.icon) await cp(resolve(root, bundle.icon), icon);
  else await writeFile(icon, '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="24" fill="#3584e4"/></svg>\n');

  const tool = process.env.LINUXDEPLOY;
  execFileSync(tool?.includes('/') ? resolve(root, tool) : tool || 'linuxdeploy', [
    '--appdir', appDir, '--desktop-file', desktop, '--icon-file', icon, '--output', 'appimage',
  ], { cwd: scratch, stdio: 'inherit', env: { ...process.env, OUTPUT: join(scratch, imageName), APPIMAGE_EXTRACT_AND_RUN: '1' } });
  const images = (await readdir(scratch)).filter((name) => name.endsWith('.AppImage'));
  if (images.length !== 1) throw new Error(`Expected one generated AppImage; found ${images.length}.`);
  const image = join(scratch, images[0]);
  const file = await open(image, 'r');
  try {
    const header = Buffer.alloc(4);
    await file.read(header, 0, header.length, 0);
    if (!header.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) throw new Error('Generated AppImage is not ELF.');
  } finally { await file.close(); }
  await cp(image, join(output, imageName));
  await cp(join(scratch, tarball), join(output, tarball));
  console.log(`Created ${join(output, tarball)} and ${join(output, imageName)}`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
