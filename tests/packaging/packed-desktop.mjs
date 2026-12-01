import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkDesktopPackage({ dist, temporary, run }) {
  const unpacked = join(temporary, 'unpacked');
  await mkdir(unpacked);
  function launch(command, args, cwd) {
    const probe = new URL('./packed-window-probe.mjs', import.meta.url).href;
    const env = { ...process.env, GTK_A11Y: 'none', NODE_OPTIONS: `--import=${probe}` };
    delete env.NODE_PATH;
    const output = execFileSync(command, args, { cwd, env, timeout: 30000, windowsHide: true, encoding: 'utf8' });
    assert.match(output, /Packed window displayed: generated-app/);
  }
  if (process.platform === 'win32') {
    const base = `GeneratedApp-windows-${process.arch}`;
    run('tar.exe', ['-xf', join(dist, `${base}.zip`), '-C', unpacked], temporary);
    await rename(join(dist, '..'), join(temporary, 'moved-project'));
    launch(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'GeneratedApp.cmd'], join(unpacked, base));
  } else if (process.platform === 'linux') {
    const base = `GeneratedApp-linux-${process.arch}`;
    run('tar', ['-xzf', join(dist, `${base}.tar.gz`), '-C', unpacked], temporary);
    const image = join(dist, `GeneratedApp-1.0.0-linux-${process.arch}.AppImage`);
    run(image, ['--appimage-extract'], unpacked, true);
    await rename(join(dist, '..'), join(temporary, 'moved-project'));
    launch(join(unpacked, base, 'GeneratedApp'), [], unpacked);
    launch(join(unpacked, 'squashfs-root/AppRun'), [], unpacked);
  } else if (process.platform === 'darwin') {
    const image = join(dist, `GeneratedApp-macos-${process.arch}.dmg`);
    await access(image);
    run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', unpacked, image], temporary);
    try { launch(join(unpacked, 'GeneratedApp.app/Contents/MacOS/GeneratedApp'), [], temporary); }
    finally { run('hdiutil', ['detach', unpacked], temporary); }
  } else throw new Error(`Unsupported desktop platform: ${process.platform}`);
}
