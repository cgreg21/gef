import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

/** The packager reads the compiled framework: there is nothing to test before a build, nor without `zip`. */
const ready = existsSync(resolve('dist/runtime/src/widgets/gos-widget-manifest.js')) && spawnSync('zip', ['-v']).status === 0;
const { releaseGosWidget } = ready ? await import('../../../../scripts/package-gos-widget.mjs') : { releaseGosWidget: null! };

let project: string;
const manifest = { apiVersion: 1, id: 'demo', name: 'Demo', version: '1.2.0', entry: 'widget.js', preview: 'preview.svg', targets: ['desktop'] };
const write = (name: string, value: unknown): Promise<void> => writeFile(join(project, name), typeof value === 'string' ? value : JSON.stringify(value));

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'gef-widget-'));
  await mkdir(join(project, 'dist-widget/demo'), { recursive: true });
  await write('widget.json', manifest);
  await write('dist-widget/demo/widget.json', manifest);
  await write('dist-widget/demo/widget.js', 'export const create = () => {};\n');
  await write('dist-widget/demo/preview.svg', '<svg/>');
  await write('package.json', { version: '1.2.0', repository: 'github:someone/demo' });
});
afterEach(() => rm(project, { recursive: true, force: true }));

it.skipIf(!ready)('zips the staged widget and gives its entry of widgets.lock.json', async () => {
  const { archive, entry } = await releaseGosWidget({ project });
  expect(archive).toBe(join(project, 'dist-widget', 'demo-1.2.0.zip'));
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
  expect(entry).toEqual({ demo: { repository: 'someone/demo', version: '1.2.0', sha256 } });
});

it.skipIf(!ready)('refuses two versions, a package without its repository, and a widget that is not packaged', async () => {
  await write('package.json', { version: '1.1.0', repository: 'github:someone/demo' });
  await expect(releaseGosWidget({ project })).rejects.toThrow('different versions');
  await write('package.json', { version: '1.2.0' });
  await expect(releaseGosWidget({ project })).rejects.toThrow('repository');
  await write('package.json', { version: '1.2.0', repository: 'github:someone/demo' });
  await rm(join(project, 'dist-widget/demo/widget.js'));
  await expect(releaseGosWidget({ project })).rejects.toThrow('gef package');
});
