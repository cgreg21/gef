import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await mkdtemp(resolve(tmpdir(), 'gef-appimage-'));
const project = resolve(root, 'project');
const dist = resolve(project, 'dist');
const bin = resolve(root, 'bin');
const packager = resolve(fileURLToPath(new URL('../../scripts/package-appimage.mjs', import.meta.url)));
const output = resolve(dist, `Demo-1.0.0-linux-${process.arch}.AppImage`);

try {
  await mkdir(dist, { recursive: true });
  await mkdir(resolve(project, 'node_modules'), { recursive: true });
  await mkdir(bin, { recursive: true });
  await writeFile(resolve(project, 'package.json'), JSON.stringify({
    name: 'demo',
    version: '1.0.0',
    bundle: { name: 'Demo', id: 'io.example.Demo', entry: 'dist/main.js' },
  }));
  await writeFile(resolve(dist, 'main.js'), 'console.log("staged app");\n');
  await writeFile(resolve(bin, 'linuxdeploy'), [
    '#!/bin/sh',
    'while [ "$#" -gt 0 ]; do',
    '  case "$1" in --appdir) APPDIR="$2"; shift 2;; --desktop-file) DESKTOP="$2"; shift 2;; *) shift;; esac',
    'done',
    'test -x "$APPDIR/AppRun" || exit 2',
    'grep -Fxq "Exec=Demo" "$DESKTOP" || exit 3',
    'grep -Fxq "Icon=io.example.Demo" "$DESKTOP" || exit 4',
    'printf "\\177ELF\\002\\001\\001\\000" > "$OUTPUT"',
    '',
  ].join('\n'));
  await chmod(resolve(bin, 'linuxdeploy'), 0o755);

  const result = spawnSync(process.execPath, [packager], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  await access(output);
  const base = `Demo-linux-${process.arch}`;
  const listing = spawnSync('tar', ['-tzf', resolve(dist, `${base}.tar.gz`)], { encoding: 'utf8' });
  assert.equal(listing.status, 0, listing.stderr);
  for (const required of ['node', 'Demo', 'app/dist/main.js', 'app/package.json']) assert.ok(listing.stdout.split('\n').includes(`${base}/${required}`));
  assert.equal((await readFile(output)).length, 8);
  process.stdout.write('AppImage staging smoke test passed.\n');
} finally {
  await rm(root, { recursive: true, force: true });
}
