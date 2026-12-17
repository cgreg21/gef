import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { compileTypeScriptProject } from './project.js';

const directories: string[] = [];

async function createProject(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'gef-specifiers-'));
  directories.push(directory);
  await writeFile(join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
  await writeFile(join(directory, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'ES2022', module: 'ES2022', moduleResolution: 'bundler', strict: true, rootDir: 'src', outDir: 'dist' },
    include: ['src/**/*.ts'],
  }));
  for (const [path, source] of Object.entries(files)) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), source);
  }
  return directory;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('extensionless relative imports', () => {
  it('emits runnable ESM with the output extension or index file appended', async () => {
    const directory = await createProject({
      'src/main.ts': [
        "import { title } from './app/app.config';",
        "import { shout } from './shared';",
        "export { title } from './app/app.config';",
        "export type { Config } from './app/app.config';",
        "export const loaded = () => import('./app/app.config');",
        "export const message = shout(title);",
      ].join('\n'),
      'src/app/app.config.ts': "export interface Config { title: string }\nexport const title = 'gef';\n",
      'src/shared/index.ts': "export const shout = (value: string) => value.toUpperCase();\n",
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json') });
    expect(result.diagnostics).toEqual([]);
    expect(result.success).toBe(true);

    const main = await readFile(join(directory, 'dist', 'main.js'), 'utf8');
    expect(main).toContain("from './app/app.config.js'");
    expect(main).toContain("from './shared/index.js'");
    expect(main).toContain("import('./app/app.config.js')");
    const module = await import(pathToFileURL(join(directory, 'dist', 'main.js')).href) as { message: string; loaded: () => Promise<{ title: string }> };
    expect(module.message).toBe('GEF');
    expect((await module.loaded()).title).toBe('gef');
  });

  it('leaves package, gi:// and already-suffixed specifiers unchanged', async () => {
    const directory = await createProject({
      'src/main.ts': [
        "import { value } from './value.js';",
        "export const load = () => import('gi://St');",
        "export const path = import.meta.url;",
        "export { value };",
      ].join('\n'),
      'src/value.ts': 'export const value = 1;\n',
      'src/gi.d.ts': "declare module 'gi://St' { const St: unknown; export default St; }\n",
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json') });
    expect(result.success).toBe(true);
    const main = await readFile(join(directory, 'dist', 'main.js'), 'utf8');
    expect(main).toContain("from './value.js'");
    expect(main).not.toContain('value.js.js');
    expect(main).toContain("import('gi://St')");
  });

  it('can be disabled', async () => {
    const directory = await createProject({
      'src/main.ts': "export { title } from './config';\n",
      'src/config.ts': "export const title = 'gef';\n",
    });
    expect(compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json'), rewriteRelativeImports: false }).success).toBe(true);
    expect(await readFile(join(directory, 'dist', 'main.js'), 'utf8')).toContain("from './config'");
  });
});
