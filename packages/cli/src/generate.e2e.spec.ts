import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as ts from 'typescript';
import { runCli } from './index.js';

describe('generated project smoke tests', () => {
  it.each([
    ['application', 'desktop-smoke'],
    ['extension', 'shell-smoke'],
  ] as const)('creates and compiles a real %s project', async (projectType, name) => {
    const root = await mkdtemp(join(tmpdir(), 'gef-generated-'));
    const project = join(root, name);
    try {
      expect(await runCli(['new', name, project, '--type', projectType])).toBe(0);

      const config = JSON.parse(await readFile(join(project, 'gef.json'), 'utf8')) as {
        defaultProject: string;
        projects: Record<string, { projectType: string; entryPoint: string }>;
      };
      expect(config.defaultProject).toBe(name);
      expect(config.projects[name]).toMatchObject({ projectType, sourceRoot: 'src' });
      const generatedPackage = JSON.parse(await readFile(join(project, 'package.json'), 'utf8')) as {
        scripts: { build: string };
      };
      expect(generatedPackage.scripts.build).toBe('gef build');

      const template = join(project, 'src/app/app.component.gtpl');
      expect(await runCli(['check', template])).toBe(0);

      const sourceFiles = async (directory: string): Promise<string[]> => {
        const entries = await readdir(directory, { withFileTypes: true });
        const nested = await Promise.all(entries.map((entry) => {
          const path = join(directory, entry.name);
          return entry.isDirectory() ? sourceFiles(path) : path.endsWith('.ts') && !path.endsWith('.d.ts') ? [path] : [];
        }));
        return nested.flat();
      };
      for (const file of await sourceFiles(join(project, 'src'))) {
        const source = await readFile(file, 'utf8');
        const result = ts.transpileModule(source, {
          fileName: file,
          reportDiagnostics: true,
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            experimentalDecorators: true,
            useDefineForClassFields: false,
          },
        });
        expect(result.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error), file).toEqual([]);
      }

      if (projectType === 'extension') {
        const config = await readFile(join(project, 'src/app/app.config.ts'), 'utf8');
        expect(config).toContain("satisfies Omit<ApplicationConfig<StActor>, 'host'>");
        const extension = await readFile(join(project, 'src/extension.ts'), 'utf8');
        expect(extension).toContain('bootstrapApplication(AppComponent, { ...appConfig, host, components: createStUiRegistry() })');
        expect(extension).not.toContain('.view.js');
        expect(extension).toContain("import St from 'gi://St'");
        const gjsDeclarations = await readFile(join(project, 'src/gjs.d.ts'), 'utf8');
        expect(gjsDeclarations).toContain("declare module 'gi://Gio'");
        expect(gjsDeclarations).toContain("declare module 'gi://GLib'");
        expect(gjsDeclarations).toContain("declare module 'gi://Meta'");
        expect(gjsDeclarations).toContain("declare module 'gi://Shell'");
        expect(extension).toContain("import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js'");
        expect(extension).toContain('popupMenu: PopupMenu as StPopupMenuNamespace');
        expect(extension).toContain("import { createStUiRegistry } from 'gnome-extension-framework/ui'");
        expect(extension).not.toContain('gi:Gtk-4.0');
        expect(extension).not.toContain('node-gtk');
        expect(extension).toContain('if (this.resources) return;');
        expect(extension).toContain('resources.add(() => panelButton.destroy());');
        expect(extension).toContain('resources.add(() => app.destroy());');
        expect(extension).toContain('resources.dispose();');
        expect(extension).toContain('this.resources = undefined;');
        expect(extension).toContain('resources?.dispose();');
        expect(extension.indexOf('this.resources = undefined;', extension.indexOf('override disable(): void'))).toBeLessThan(
          extension.indexOf('resources?.dispose();', extension.indexOf('override disable(): void')),
        );
        expect(extension).toContain('catch (error)');
        expect(await readFile(join(project, 'src/app/app.component.gtpl'), 'utf8'))
          .toContain('<GefButton label="Hello from GEF and GNOME Shell" />');

        const frameworkBuild = spawnSync(process.execPath, [
          resolve(process.cwd(), 'node_modules/typescript/bin/tsc'),
          '-p',
          resolve(process.cwd(), 'tsconfig.build.json'),
        ], { cwd: process.cwd(), encoding: 'utf8' });
        expect(frameworkBuild.status, frameworkBuild.stdout + frameworkBuild.stderr).toBe(0);

        const frameworkPackage = join(project, 'node_modules/gnome-extension-framework');
        await mkdir(frameworkPackage, { recursive: true });
        await cp(resolve(process.cwd(), 'package.json'), join(frameworkPackage, 'package.json'));
        await cp(resolve(process.cwd(), 'dist'), join(frameworkPackage, 'dist'), { recursive: true });

        // `gef build`: integrated builder with ahead-of-time template compilation, like `ng build`.
        const build = spawnSync(process.execPath, [
          resolve(process.cwd(), 'dist/cli/src/index.js'),
          'build',
        ], { cwd: project, encoding: 'utf8' });
        expect(build.status, build.stdout + build.stderr).toBe(0);
        expect(build.stdout).toContain('1 component templates compiled (AOT)');
        const compiledComponent = await readFile(join(project, 'dist/app/app.component.js'), 'utf8');
        expect(compiledComponent).toContain('ɵrender: (ctx, runtime) =>');
        expect(compiledComponent).toContain('runtime.element("GefButton"');
        // Sources import local files without extension, like Angular; the build adds `.js` for GJS.
        expect(extension).toContain("import { AppComponent } from './app/app.component';");
        expect(await readFile(join(project, 'dist/extension.js'), 'utf8')).toContain("from './app/app.component.js'");

        const staged = join(root, 'staged extension');
        const { stageShellExtension } = await import(pathToFileURL(resolve('scripts/package-shell.mjs')).href);
        await stageShellExtension(project, staged);
        expect(await readFile(join(staged, 'extension.js'), 'utf8')).toMatch(/from ['"]\.\/runtime\/src\/index\.js['"]/);
        expect(await readFile(join(staged, 'app/app.component.js'), 'utf8')).toMatch(/from ['"]\.\.\/runtime\/src\/index\.js['"]/);
        expect(await readFile(join(staged, 'extension.js'), 'utf8')).toMatch(/from ['"]\.\/ui\/src\/index\.js['"]/);
        expect(await readFile(join(staged, 'ui/src/index.js'), 'utf8')).toContain('platform/gnome-shell.js');
        expect(await readFile(join(project, 'dist/extension.js'), 'utf8')).toContain('gnome-extension-framework/runtime');
        expect(await runCli(['ego-check', staged])).toBe(0);
      }

      if (projectType === 'application') {
        const source = await readFile(join(project, 'src/app/app.config.ts'), 'utf8');
        const main = await readFile(join(project, 'src/main.ts'), 'utf8');
        expect(main).toContain("bootstrapApplication(AppComponent, { ...appConfig, host: createGtkRenderHost(Gtk, { api: 'node-gtk' }) })");
        expect(main).not.toContain('.view.js');
        expect(main).toContain("import { AppComponent } from './app/app.component';");
        const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
        const configModule = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`) as {
          appConfig: { applicationId: string; window: { width: number; height: number }; router: { initialUrl: string; routes: { path: string }[] } };
        };
        expect(configModule.appConfig).toMatchObject({
          applicationId: 'com.example.desktop.smoke',
          window: { width: 640, height: 480 },
          router: { initialUrl: '/', routes: [{ path: '/' }] },
        });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
  it('generates a component folder with a matching GTPL template', async () => {
    const root = await mkdtemp(join(tmpdir(), 'gef-component-'));
    try {
      const output = join(root, 'src', 'components');
      expect(await runCli(['generate', 'component', 'UserProfile', output])).toBe(0);

      const componentPath = join(output, 'user-profile', 'user-profile.component.ts');
      const templatePath = join(output, 'user-profile', 'user-profile.component.gtpl');
      const component = await readFile(componentPath, 'utf8');
      const template = await readFile(templatePath, 'utf8');

      expect(component).toContain("import { Component, Input } from 'gnome-extension-framework/runtime'");
      expect(component).toContain("selector: 'app-user-profile'");
      expect(component).toContain("templateUrl: './user-profile.component.gtpl'");
      expect(component).toContain('imports: []');
      expect(component).toContain('@Input() title =');
      expect(template).toContain('{{ title }}');

      const parsed = ts.createSourceFile(componentPath, component, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
      expect((parsed as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics).toHaveLength(0);
      const result = ts.transpileModule(component, {
        fileName: componentPath,
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          experimentalDecorators: true,
          useDefineForClassFields: false,
        },
      });
      expect(result.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error)).toEqual([]);

      expect(await runCli(['check', templatePath])).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each([
    ['directive', 'Highlight', 'highlight.directive.ts'],
    ['service', 'User', 'user.service.ts'],
    ['pipe', 'Truncate', 'truncate.pipe.ts'],
  ] as const)('generates and compiles a %s with Angular-style naming', async (type, name, fileName) => {
    const root = await mkdtemp(join(tmpdir(), 'gef-generate-'));
    try {
      const output = join(root, 'src');
      expect(await runCli(['generate', type, name, output])).toBe(0);
      const source = await readFile(join(output, fileName), 'utf8');
      const parsed = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
      expect((parsed as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics).toHaveLength(0);
      const result = ts.transpileModule(source, {
        fileName,
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          experimentalDecorators: true,
          useDefineForClassFields: false,
        },
      });
      expect(result.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error)).toEqual([]);
      if (type === 'directive') expect(source).toContain("@Directive({ selector: '[appHighlight]' })");
      if (type === 'service') expect(source).toContain('export class UserService');
      if (type === 'pipe') expect(source).toContain("@Pipe({ name: 'truncate' })");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

});
