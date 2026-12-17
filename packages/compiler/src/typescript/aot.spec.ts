import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { compileTypeScriptProject } from './project.js';

const directories: string[] = [];

const decorators = `
export function Component(_options: { selector: string; template?: string; templateUrl?: string; imports?: unknown[] }): ClassDecorator { return () => undefined; }
export function Input(): PropertyDecorator { return () => undefined; }
export function Output(): PropertyDecorator { return () => undefined; }
`;

async function createProject(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'gef-aot-'));
  directories.push(directory);
  await writeFile(join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
  await writeFile(join(directory, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true,
      experimentalDecorators: true, useDefineForClassFields: false, rootDir: 'src', outDir: 'dist',
    },
    include: ['src/**/*.ts'],
  }));
  for (const [path, source] of Object.entries({ 'src/core.ts': decorators, ...files })) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), source);
  }
  return directory;
}

function format(diagnostics: readonly ts.Diagnostic[]): string {
  return ts.formatDiagnostics(diagnostics, { getCanonicalFileName: (name) => name, getCurrentDirectory: () => '/', getNewLine: () => '\n' });
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('AOT component compilation', () => {
  it('compiles templateUrl and inline templates into the emitted component classes', async () => {
    const directory = await createProject({
      'src/app/child.component.ts': `import { Component, Input, Output } from '../core.js';
@Component({ selector: 'app-child', template: '<Label [text]="name" />' })
export class ChildComponent { @Input() name = ''; @Output() clicked = { emit(): void {} }; }
`,
      'src/app/app.component.ts': `import { Component } from '../core.js';
import { ChildComponent } from './child.component.js';
class Base { protected greeting = 'hello'; }
@Component({ selector: 'app-root', templateUrl: './app.component.gtpl', imports: [ChildComponent] })
export class AppComponent extends Base { title = 'GEF'; save(): void {} }
`,
      'src/app/app.component.gtpl': '<Box><Label [text]="greeting + title" /><app-child [name]="title" (clicked)="save()" /></Box>\n',
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json') });

    expect(format(result.diagnostics)).toBe('');
    expect(result.success).toBe(true);
    expect(result.compiledComponents).toBe(2);
    const app = await readFile(join(directory, 'dist', 'app', 'app.component.js'), 'utf8');
    expect(app).toContain('ɵrender: (ctx, runtime) =>');
    expect(app).toContain('ctx.greeting');
    expect(app).toContain('runtime.element("app-child"');
    expect(app).not.toContain('.view.js');
    const child = await readFile(join(directory, 'dist', 'app', 'child.component.js'), 'utf8');
    expect(child).toContain('ɵrender: (ctx, runtime) =>');
    expect(child).toContain('ctx.name');
  });

  it('reports template errors against the template file and emits nothing', async () => {
    const directory = await createProject({
      'src/app/child.component.ts': `import { Component, Input } from '../core.js';
@Component({ selector: 'app-child', template: '<Label />' })
export class ChildComponent { @Input() name = ''; }
`,
      'src/app/app.component.ts': `import { Component } from '../core.js';
@Component({ selector: 'app-root', templateUrl: './app.component.gtpl' })
export class AppComponent { title = 'GEF'; }
`,
      'src/app/app.component.gtpl': '<app-child [missing]="title" />\n',
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json') });

    expect(result.success).toBe(false);
    expect(result.emittedFiles).toEqual([]);
    expect(format(result.diagnostics)).toContain('app.component.gtpl(1,');
    expect(format(result.diagnostics)).toContain('missing');
  });

  it('reports a missing template file', async () => {
    const directory = await createProject({
      'src/app.component.ts': `import { Component } from './core.js';
@Component({ selector: 'app-root', templateUrl: './missing.gtpl' })
export class AppComponent {}
`,
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json') });

    expect(result.success).toBe(false);
    expect(format(result.diagnostics)).toContain('Template file "./missing.gtpl" of component "app-root" was not found');
  });

  it('can be disabled to emit plain TypeScript output', async () => {
    const directory = await createProject({
      'src/app.component.ts': `import { Component } from './core.js';
@Component({ selector: 'app-root', template: '<Label />' })
export class AppComponent {}
`,
    });
    const result = compileTypeScriptProject({ configFilePath: join(directory, 'tsconfig.json'), aot: false });

    expect(result.success).toBe(true);
    expect(await readFile(join(directory, 'dist', 'app.component.js'), 'utf8')).not.toContain('ɵrender');
  });
});
