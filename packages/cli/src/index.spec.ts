import { describe, expect, it, vi } from 'vitest';
import { join, resolve } from 'node:path';
import { runCli, type CliIO } from './index.js';
import * as ts from 'typescript';

function createIO(source: string, commandStatus = 0) {
  const output: string[] = [];
  const errors: string[] = [];
  const writes: Array<{ path: string; content: string }> = [];
  const directories: string[] = [];
  const commands: Array<{ command: string; args: readonly string[] }> = [];
  const io: CliIO = {
    readFile: async (path) => {
      if (path.endsWith('gef.json')) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      return source;
    },
    writeFile: async (path, content) => { writes.push({ path, content }); },
    mkdir: async (path) => { directories.push(path); },
    listFiles: async () => [],
    fileExists: async () => false,
    run: (command, args) => { commands.push({ command, args }); return { status: commandStatus, output: '' }; },
    stdout: (message) => output.push(message),
    stderr: (message) => errors.push(message),
  };
  return { io, output, errors, writes, commands, directories };
}

describe('GEF CLI', () => {
  it('prints help without reading a file', async () => {
    const { io, output } = createIO('');
    expect(await runCli(['--help'], io)).toBe(0);
    expect(output[0]).toContain('gef check');
    expect(output[0]).toContain('gef ego-check <staged-extension-directory>');
  });

  it('prints doctor and ego-check as separate help commands', async () => {
    const { io, output } = createIO('');
    expect(await runCli(['--help'], io)).toBe(0);
    expect(output[0]).toMatch(/^\s+doctor\s+Check Node\.js, Sass and native GNOME prerequisites\.\n\s+ego-check\s+Validate a staged extension against basic EGO requirements\./m);
  });

  it('prints a concise EGO validation summary for a clean staged extension', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo { enable() {} disable() {} }',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.output[0]).toBe('EGO validation passed: 2 files, 1 JavaScript file, 0 warnings.');
    expect(base.errors).toHaveLength(0);
  });


  it('uses plural JavaScript wording when multiple modules are packaged', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/helper.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('extension.js')
          ? "import './helper.js'; export default class Demo { enable() {} disable() {} }"
          : 'export const value = 1;',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.output[0]).toBe('EGO validation passed: 3 files, 2 JavaScript files, 0 warnings.');
  });

  it('reports EGO error and warning totals when validation fails', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/unused.png')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo {}',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('EGO validation failed: 2 errors, 1 warning.');
  });

  it('validates a GTPL file', async () => {
    const { io, output, errors } = createIO('<StLabel>Hello</StLabel>');
    expect(await runCli(['check', 'view.gtpl'], io)).toBe(0);
    expect(output[0]).toContain('validation passed');
    expect(errors).toHaveLength(0);
  });

  it('reports compiler diagnostics and does not emit invalid templates', async () => {
    const { io, errors, writes } = createIO('<StLabel *for="let item in items" />');
    expect(await runCli(['compile', 'view.gtpl'], io)).toBe(1);
    expect(errors.join('\n')).toContain('GTPL4203');
    expect(writes).toHaveLength(0);
  });

  it('prints source context and a caret for diagnostics', async () => {
    const source = '<StLabel *for="let item in items" />';
    const { io, errors } = createIO(source);
    expect(await runCli(['check', 'view.gtpl'], io)).toBe(1);
    expect(errors.join('\n')).toContain('view.gtpl:1:');
    expect(errors.join('\n')).toContain('| <StLabel');
    expect(errors.join('\n')).toContain('^');
  });

  it('prints the correct source line for standalone CR line endings', async () => {
    const source = '<StLabel />\r<StLabel *for="let item in items" />';
    const { io, errors } = createIO(source);
    expect(await runCli(['check', 'view.gtpl'], io)).toBe(1);
    expect(errors.join('\n')).toContain('view.gtpl:2:');
    expect(errors.join('\n')).toContain('| <StLabel *for="let item in items" />');
  });

  it('emits a JavaScript render module', async () => {
    const { io, output, writes } = createIO('<StLabel>Hello {{name}}</StLabel>');
    expect(await runCli(['compile', 'view.gtpl', 'view.js'], io)).toBe(0);
    expect(writes).toHaveLength(2);
    const module = writes.find((item) => item.path.endsWith('view.js'))?.content ?? '';
    const map = writes.find((item) => item.path.endsWith('view.js.map'));
    expect(module).toContain('export default\n(ctx, runtime) =>');
    expect(module).toContain('runtime.bind');
    expect(module).toContain('sourceMappingURL=view.js.map');
    expect(JSON.parse(map?.content ?? '{}')).toMatchObject({
      version: 3,
      file: 'view.js',
      sourcesContent: ['<StLabel>Hello {{name}}</StLabel>'],
    });
    expect(JSON.parse(map?.content ?? '{}').mappings).toMatch(/^;;.+/);
    expect(output[0]).toContain('Generated:');
  });

  it('creates parent directories for compiled output files', async () => {
    const { io, directories, writes } = createIO('<StLabel>Hello</StLabel>');
    expect(await runCli(['compile', 'view.gtpl', 'dist/generated/view.js'], io)).toBe(0);
    expect(directories).toContain(resolve('dist/generated'));
    expect(writes.some((item) => item.path.endsWith(resolve('dist/generated/view.js')))).toBe(true);
    expect(writes.some((item) => item.path.endsWith(resolve('dist/generated/view.js.map')))).toBe(true);
  });

  it.each([
    [['new', 'Invalid_Name'], 'Project name'],
    [['new', 'demo--app'], 'Project name'],
    [['new', 'demo-'], 'Project name'],
    [['new', 'demo', '--type'], '--type expects application, extension or g-os-widget'],
    [['new', 'demo', '--type', 'desktop'], '--type expects application, extension or g-os-widget'],
    [['new', 'demo', '--type', '--force'], '--type expects application, extension or g-os-widget'],
    [['new', 'demo', '--type', 'application', '--type', 'extension'], 'Duplicate option: --type'],
    [['generate', 'pipe', 'Truncate', '--type', 'application'], 'Unexpected argument: --type'],
    ...[['new', 'demo'], ['generate', 'service', 'User']].flatMap((command) => [
      [[...command, '--unknown'], 'Unexpected argument: --unknown'],
      [[...command, 'one', 'two'], 'Unexpected argument: two'],
      [[...command, ''], 'Output directory must not be empty'],
      [[...command, '--dry-run', '--dry-run'], 'Duplicate option: --dry-run'],
      [[...command, '--force', '--force'], 'Duplicate option: --force'],
    ] as const),
  ] as const)('rejects invalid generator arguments before checking or writing files: %j', async (args, message) => {
    const base = createIO('');
    const fileExists = vi.fn(async () => false);
    expect(await runCli(args, { ...base.io, fileExists })).toBe(2);
    expect(base.errors[0]).toContain(message);
    expect(fileExists).not.toHaveBeenCalled();
    expect(base.output).toHaveLength(0);
    expect(base.writes).toHaveLength(0);
    expect(base.directories).toHaveLength(0);
  });

  it('creates a minimal extension project', async () => {
    const { io, output, writes, directories } = createIO('');
    expect(await runCli(['new', 'hello-world', 'out'], io)).toBe(0);
    expect(writes.map((item) => item.path)).toEqual(expect.arrayContaining([expect.stringContaining('gef.json'), expect.stringContaining('metadata.json'), expect.stringContaining(join('src', 'extension.ts')), expect.stringContaining('package.json'), expect.stringContaining('tsconfig.json'), expect.stringContaining('gef.json')]));
    const extension = writes.find((item) => item.path.endsWith(join('src', 'extension.ts')))?.content ?? '';
    expect(extension).toContain('export default class HelloWorldExtension extends Extension');
    expect(extension).toContain('defineShellApplication(AppComponent)');
    expect(extension).toContain('override enable(): void');
    expect(extension).not.toContain('.view.js');
    expect(extension).toContain("import { Extension, defineShellApplication } from 'gnome-extension-framework/platform-gnome-shell-extension';");
    expect(extension).not.toContain('resource:///');
    expect(extension).not.toContain('gi://');
    expect(writes.some((item) => item.path.endsWith(join('src', 'app', 'app.config.ts')) || item.path.endsWith(join('scripts', 'package.mjs')))).toBe(false);
    expect(extension).not.toContain('node-gtk');
    const projectPackage = JSON.parse(writes.find((item) => item.path.endsWith('package.json'))?.content ?? '{}') as { dependencies?: Record<string, string> };
    expect(projectPackage.dependencies?.['gnome-extension-framework']).toBe('^0.1.0-alpha.11');
    const config = JSON.parse(writes.find((item) => item.path.endsWith('gef.json'))?.content ?? '{}') as { projects: Record<string, { projectType: string }> };
    expect(config.projects['hello-world']).toMatchObject({ projectType: 'extension', sourceRoot: 'src', entryPoint: 'src/extension.ts' });
    expect(writes.find((item) => item.path.endsWith(join('src', 'app', 'app.component.gtpl')))?.content).toContain('<GefButton');
    const extensionPackage = JSON.parse(writes.find((item) => item.path.endsWith('package.json'))?.content ?? '{}') as { scripts?: Record<string, string> };
    expect(extensionPackage.scripts?.package).toBe('gef package');
    expect(extension).toContain('Do NOT upload to extensions.gnome.org');
    expect(directories).toContain(resolve('out/src'));
    expect(directories).toContain(resolve('out/src/app'));
    expect(output[0]).toContain('Created extension project');
  });

  it('creates a Node-GTK application project with Angular-style project metadata', async () => {
    const { io, output, writes, directories } = createIO('');
    expect(await runCli(['new', 'desktop-app', 'out', '--type', 'application'], io)).toBe(0);
    const config = JSON.parse(writes.find((item) => item.path.endsWith('gef.json'))?.content ?? '{}') as {
      defaultProject: string;
      projects: Record<string, { projectType: string; entryPoint: string }>;
    };
    expect(config.defaultProject).toBe('desktop-app');
    expect(config.projects['desktop-app']).toMatchObject({ projectType: 'application', entryPoint: 'src/main.ts' });
    const app = writes.find((item) => item.path.endsWith(join('src', 'main.ts')))?.content ?? '';
    expect(app).toContain("import Gtk from 'gi:Gtk-4.0'");
    expect(app).toContain("import Adw from 'gi:Adw-1'");
    expect(app).toContain('bootstrapGtkApplication(AppComponent, { ...appConfig, gtk: { Gtk, Adw } });');
    expect(app).not.toContain('getComponentMetadata');
    expect(app).not.toContain('createGtkRenderHost');
    expect(app).not.toContain('.view.js');
    const component = writes.find((item) => item.path.endsWith(join('src', 'app', 'app.component.ts')))?.content ?? '';
    expect(component).toContain("selector: 'app-root'");
    expect(component).toContain("templateUrl: './app.component.gtpl'");
    const template = writes.find((item) => item.path.endsWith(join('src', 'app', 'app.component.gtpl')))?.content ?? '';
    expect(template).toContain('<GtkLabel label="Hello from GEF and node-gtk!" />');
    const projectPackage = JSON.parse(writes.find((item) => item.path.endsWith('package.json'))?.content ?? '{}') as {
      dependencies?: Record<string, string>;
      scripts?: Record<string, string>;
      bundle?: { name: string; id: string; entry: string; gtk: number };
    };
    expect(projectPackage.dependencies?.['node-gtk']).toBe('^4.1.1');
    expect(projectPackage.dependencies?.['gnome-extension-framework']).toBe('^0.1.0-alpha.11');
    expect(projectPackage.scripts?.build).toBe('gef build');
    expect(projectPackage.scripts?.start).toContain('--import node-gtk/register');
    expect(projectPackage.scripts?.package).toBe('npm run build && node scripts/package.mjs');
    expect(writes.find((item) => item.path.endsWith(join('scripts', 'package.mjs')))?.content).toContain("gnome-extension-framework/scripts/package-app.mjs");
    expect(projectPackage.bundle).toEqual({ name: 'DesktopApp', id: 'com.example.desktop.app', entry: 'dist/main.js', gtk: 4 });
    expect(directories).toContain(resolve('out/src'));
    expect(directories).toContain(resolve('out/src/app'));
    expect(directories).toContain(resolve('out/src/components'));
    expect(directories).toContain(resolve('out/src/services'));
    expect(directories).toContain(resolve('out/scripts'));
    expect(output[0]).toContain('Created application project');
  });

  it('generates TypeScript sources with valid syntax for both project types', async () => {
    for (const projectType of ['extension', 'application'] as const) {
      const { io, writes } = createIO('');
      const args = projectType === 'extension' ? ['new', 'syntax-check'] : ['new', 'syntax-check', '--type', 'application'];
      expect(await runCli(args, io)).toBe(0);
      for (const source of writes.filter((item) => item.path.endsWith('.ts'))) {
        const parsed = ts.createSourceFile(source.path, source.content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
        expect((parsed as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics, source.path).toHaveLength(0);
        if (source.path.endsWith('.d.ts')) continue;
        const result = ts.transpileModule(source.content, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, experimentalDecorators: true }, fileName: source.path, reportDiagnostics: true });
        const errors = (result.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error);
        expect(errors, source.path).toHaveLength(0);
      }
    }
  });

  it('runs npm build, test and watch scripts without gef.json', async () => {
    for (const command of ['build', 'test', 'watch'] as const) {
      const base = createIO('');
      expect(await runCli([command], base.io)).toBe(0);
      expect(base.commands).toEqual([{ command: 'npm', args: ['run', command === 'watch' ? 'dev:watch' : command] }]);
    }
  });

  it('rejects workspace commands when gef.json is invalid', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      readFile: async (path) => path.endsWith('gef.json') ? '{"invalid": true}' : '',
    };
    expect(await runCli(['build'], io)).toBe(2);
    expect(base.commands).toHaveLength(0);
    expect(base.errors[0]).toContain('Invalid project configuration');
  });

  it('runs the package script declared by a Node-GTK project', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      readFile: async (path) => path.endsWith('gef.json')
        ? JSON.stringify({ version: 1, defaultProject: 'app', projects: { app: { projectType: 'application', root: '.', sourceRoot: 'src', entryPoint: 'src/main.ts', outputPath: 'dist' } } })
        : path.endsWith('package.json')
          ? JSON.stringify({ scripts: { package: 'npm run build && node scripts/package.mjs' } })
          : '',
    };
    expect(await runCli(['package'], io)).toBe(0);
    expect(base.commands).toEqual([{ command: 'npm', args: ['run', 'package'] }]);
  });

  it.each([
    [['new', 'planned-project', '--type', 'application'], 'application project', 'package.json', 'gef.json'],
    [['generate', 'component', 'UserCard'], 'component UserCard', join('user-card', 'user-card.component.ts'), join('user-card', 'user-card.component.gtpl')],
  ] as const)('previews creates and overwrites without reporting success or writing: %j', async (command, title, existing, missing) => {
    const base = createIO('');
    const directory = 'output with spaces';
    const io: CliIO = { ...base.io, fileExists: async (path) => path === resolve(directory, existing) };
    expect(await runCli([...command, '--force', directory, '--dry-run'], io)).toBe(0);
    expect(base.output).toHaveLength(1);
    expect(base.output[0]).toContain(`Generation plan for ${title}`);
    expect(base.output[0]).toContain(`overwrite ${resolve(directory, existing)}`);
    expect(base.output[0]).toContain(`create ${resolve(directory, missing)}`);
    expect(base.directories).toHaveLength(0);
    expect(base.writes).toHaveLength(0);
  });

  it('replaces existing project files with force', async () => {
    const base = createIO('');
    const io: CliIO = { ...base.io, fileExists: async (path) => path.endsWith('package.json') };
    expect(await runCli(['new', 'existing-project', '--force'], io)).toBe(0);
    expect(base.writes.length).toBeGreaterThan(0);
  });

  it('replaces existing component files with force', async () => {
    const base = createIO('');
    const io: CliIO = { ...base.io, fileExists: async (path) => path.endsWith('user-card.component.ts') };
    expect(await runCli(['generate', 'component', 'UserCard', 'src/components', '--force'], io)).toBe(0);
    expect(base.writes).toHaveLength(2);
  });

  it('refuses to overwrite existing project files before creating directories', async () => {
    const base = createIO('');
    const io: CliIO = { ...base.io, fileExists: async (path) => path.endsWith('package.json') };
    expect(await runCli(['new', 'existing-project'], io)).toBe(2);
    expect(base.writes).toHaveLength(0);
    expect(base.directories).toHaveLength(0);
    expect(base.errors.join('\\n')).toContain('use --force to overwrite');
  });

  it('refuses to overwrite existing generated files before creating directories', async () => {
    const base = createIO('');
    const io: CliIO = { ...base.io, fileExists: async (path) => path.endsWith('user-card.component.gtpl') };
    expect(await runCli(['generate', 'component', 'UserCard', 'src/components'], io)).toBe(2);
    expect(base.writes).toHaveLength(0);
    expect(base.directories).toHaveLength(0);
    expect(base.errors.join('\\n')).toContain('use --force to overwrite');
  });

  it('generates a component class and template', async () => {
    const { io, writes } = createIO('');
    expect(await runCli(['generate', 'component', 'UserCard', 'src/components'], io)).toBe(0);
    expect(writes.map((item) => item.path)).toEqual(expect.arrayContaining([expect.stringContaining(join('user-card', 'user-card.component.ts')), expect.stringContaining(join('user-card', 'user-card.component.gtpl'))]));
    const component = writes.find((item) => item.path.endsWith('user-card.component.ts'))?.content ?? '';
    const template = writes.find((item) => item.path.endsWith('user-card.component.gtpl'))?.content ?? '';
    expect(component).toContain("import { Component, Input } from 'gnome-extension-framework/runtime'");
    expect(component).toContain("templateUrl: './user-card.component.gtpl'");
    expect(component).toContain("selector: 'app-user-card'");
    expect(component).toContain('imports: []');
    expect(component).toContain('export class UserCard');
    expect(component).toContain("@Input() title = 'UserCard'");
    expect(template).toContain('<StLabel>{{ title }}</StLabel>');
  });

  it('compiles and validates SCSS output', async () => {
    const { io, output, commands } = createIO('.panel { padding: 4px; }');
    expect(await runCli(['styles', 'panel.scss', 'panel.css'], io)).toBe(0);
    expect(commands[0]).toMatchObject({ command: 'npx', args: ['sass', '--no-source-map', expect.stringContaining('panel.scss'), expect.stringContaining('panel.css')] });
    expect(output[0]).toContain('Compiled and validated');
  });

  it('fails style compilation when browser-only layout is present', async () => {
    const { io, errors } = createIO('.panel { display: grid; }');
    expect(await runCli(['styles', 'panel.scss'], io)).toBe(1);
    expect(errors.join('\n')).toContain('GEFCSS1003');
  });

  it('prints source context and a caret for stylesheet diagnostics', async () => {
    const source = '.panel {\n  display: flex;\n}';
    const { io, errors } = createIO(source);
    expect(await runCli(['styles', 'panel.scss'], io)).toBe(1);
    expect(errors.join('\n')).toContain('panel.css:2:3: GEFCSS1003');
    expect(errors.join('\n')).toContain('|   display: flex;');
    expect(errors.join('\n')).toContain('^');
  });

  it('validates staged extension metadata and rejects development files', async () => {
    const base = createIO(JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] }));
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/src.ts')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo {}',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\n')).toContain('development-only file: src.ts');
  });

  it('rejects duplicate Shell versions and invalid optional metadata versions', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json')],
      readFile: async () => JSON.stringify({
        uuid: 'demo@example.com',
        name: 'Demo',
        description: 'A demo',
        'shell-version': ['51', '51'],
        version: '1',
      }),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('shell-version must not contain duplicate');
    expect(base.errors.join('\\n')).toContain('version must be a positive integer');
  });

  it('rejects JavaScript files that are not reachable from either entry point', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/orphan.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo { enable() {} disable() {} }',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('not imported by either extension entry point: orphan.js');
  });

  it('rejects malformed extension UUIDs and a missing Shell entry point', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json')],
      readFile: async () => JSON.stringify({ uuid: 'demo@@example..com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] }),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('invalid or missing uuid');
    expect(base.errors.join('\\n')).toContain('missing the required extension.js entry point');
  });

  it('rejects a Shell entry point without lifecycle hooks', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo {}',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('extension class must implement enable()');
    expect(base.errors.join('\\n')).toContain('extension class must implement disable()');
  });

  it('warns when the extension constructor creates GNOME resources or connects signals', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : "import St from 'gi://St';\\nexport default class Demo { constructor() { this.button = new St.Button(); this.button.connect('clicked', () => {}); } enable() {} disable() {} }",
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\\n')).toContain('constructor contains GNOME resource or signal side effects');
    expect(base.output.join('\\n')).toContain('EGO validation passed:');
  });


  it('detects constructor side effects after nested blocks', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : [
          "import St from 'gi://St';",
          'export default class Demo {',
          '  constructor() {',
          '    if (true) {',
          '      this.ready = true;',
          '    }',
          '    this.button = new St.Button();',
          '  }',
          '  enable() {}',
          '  disable() {}',
          '}',
        ].join('\n'),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\\n')).toContain('constructor contains GNOME resource or signal side effects');
  });

  it('warns about GNOME side effects executed at module load time', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : [
          "import St from 'gi://St';",
          'const button = new St.Button();',
          'export default class Demo { enable() {} disable() {} }',
        ].join('\n'),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\n')).toContain('module-level code may create GNOME resources');
  });

  it('warns when enable creates resources without an obvious disable cleanup', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : [
          "import St from 'gi://St';",
          'export default class Demo {',
          '  enable() {',
          '    this.button = new St.Button();',
          '  }',
          '  disable() {}',
          '}',
        ].join('\n'),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\n')).toContain('enable() creates GNOME resources');
  });

  it('accepts an obvious resource cleanup in disable', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : [
          "import St from 'gi://St';",
          'export default class Demo {',
          '  enable() { this.button = new St.Button(); }',
          '  disable() { this.button.destroy(); }',
          '}',
        ].join('\n'),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\n')).not.toContain('no obvious cleanup call');
  });

  it('recognizes GObject disconnectObject and GLib source_remove cleanup', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : [
          "import GLib from 'gi://GLib';",
          'export default class Demo {',
          '  enable() {',
          '    this._settings.connectObject("changed", () => {}, this);',
          '    this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => GLib.SOURCE_CONTINUE);',
          '  }',
          '  disable() {',
          '    this._settings.disconnectObject(this);',
          '    GLib.source_remove(this._timer);',
          '  }',
          '}',
        ].join('\n'),
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\n')).not.toContain('no obvious cleanup call');
  });
  it('warns about console.debug calls without failing the EGO check', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/helper.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('extension.js')
          ? "import './helper.js'; export default class Demo { enable() {} disable() {} }"
          : "console.debug('temporary diagnostic');",
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\\n')).toContain('helper.js: contains console.debug() logging');
    expect(base.output[0]).toContain('1 warning.');
  });

  it('rejects Shell imports from preferences code', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/prefs.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : "import St from 'gi://St';",
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\n')).toContain('preferences code must not import Shell-only libraries');
  });

  it('rejects Shell imports in transitive preferences dependencies', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/prefs.js'), resolve('/tmp/demo/lib/prefs-helper.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('prefs.js') ? "import './lib/prefs-helper.js';"
          : path.endsWith('prefs-helper.js') ? "import St from 'gi://St';" : '',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('preferences dependency imports a Shell-only library');
  });

  it('rejects GTK imports in transitive Shell dependencies', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/lib/shell-helper.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('extension.js') ? "import './lib/shell-helper.js';"
          : "import Gtk from 'gi://Gtk?version=4.0';",
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('Shell dependency imports GTK or libadwaita');
  });

  it('rejects malformed GSettings schema IDs', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/schemas/demo.gschema.xml')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'], 'settings-schema': 'org..demo' })
        : '<schemalist><schema id="org..demo" path="/org/demo/"></schema></schemalist>',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('settings-schema must be a valid dotted GSettings schema ID');
  });

  it('matches settings-schema only against schema element IDs', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/schemas/demo.gschema.xml')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'], 'settings-schema': 'org.example.demo-extension' })
        : '<schemalist><schema id="org.example.other" path="/org/example/other/"><key name="note" type="s"><default>"org.example.demo-extension"</default></key></schema></schemalist>',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('does not match a packaged GSettings schema');
  });

  it('rejects a declared settings schema that is not packaged', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'], 'settings-schema': 'org.example.demo-extension' })
        : '',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\\n')).toContain('no GSettings schema is packaged');
  });

  it('accepts a matching packaged settings schema', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/schemas/org.example.demo-extension.gschema.xml')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'], 'settings-schema': 'org.example.demo-extension' })
        : path.endsWith('.gschema.xml') ? '<schemalist><schema id="org.example.demo-extension" path="/org/example/demo/"></schema></schemalist>' : 'export default class Demo { enable() {} disable() {} }',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io), base.errors.join('\n')).toBe(0);
  });

  it('rejects stylesheet references to missing local assets', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/stylesheet.css')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('stylesheet.css')
          ? ".icon { background-image: url('icons/missing.svg'); }"
          : 'export default class Demo { enable() {} disable() {} }',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(1);
    expect(base.errors.join('\n')).toContain('stylesheet references missing asset "icons/missing.svg"');
  });

  it('warns about unreferenced assets without failing the EGO check', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/stylesheet.css'), resolve('/tmp/demo/icons/unused.png'), resolve('/tmp/demo/icons/used.svg')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : path.endsWith('extension.js')
          ? "export default class Demo { enable() { this.icon = 'icons/used.svg'; } disable() {} }"
          : path.endsWith('stylesheet.css') ? ".icon { background-image: url('icons/used.svg'); }" : '',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.errors.join('\\n')).toContain('Possibly unused package resource: icons/unused.png');
    expect(base.errors.join('\\n')).not.toContain('icons/used.svg');
    expect(base.output[0]).toContain('EGO validation passed:');
  });

  it('accepts a clean staged extension', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      listFiles: async () => [resolve('/tmp/demo/metadata.json'), resolve('/tmp/demo/extension.js'), resolve('/tmp/demo/stylesheet.css')],
      readFile: async (path) => path.endsWith('metadata.json')
        ? JSON.stringify({ uuid: 'demo@example.com', name: 'Demo', description: 'A demo', 'shell-version': ['51'] })
        : 'export default class Demo { enable() {} disable() {} }',
    };
    expect(await runCli(['ego-check', '/tmp/demo'], io)).toBe(0);
    expect(base.output[0]).toContain('EGO validation passed:');
  });

  it('checks compiler and native GNOME prerequisites', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      run: (command, args) => {
        const output = command === 'gnome-shell' ? 'GNOME Shell 51.2'
          : command === 'npx' ? '1.89.0'
          : command === 'gjs' ? 'gjs 1.86.0'
          : command === 'pkg-config' ? (args[0] === '--modversion' ? '4.0.0' : '')
          : '2.80.0';
        return { status: 0, output };
      },
    };
    expect(await runCli(['doctor'], io)).toBe(0);
    expect(base.output[0]).toContain('GNOME Shell 51: GNOME Shell 51.2');
    expect(base.output[0]).toContain('GSettings schema compiler');
  });

  it('fails doctor when a required native tool is missing', async () => {
    const base = createIO('');
    const io: CliIO = {
      ...base.io,
      run: (command) => ({ status: command === 'gnome-shell' ? 1 : 0, output: '' }),
    };
    expect(await runCli(['doctor'], io)).toBe(1);
    expect(base.output[0]).toContain('MISSING  GNOME Shell 51');
  });

  it.each([
    ['invalid JSON', '{'],
    ['unsupported version', JSON.stringify({ version: 2, projects: { demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' } } })],
    ['empty projects', JSON.stringify({ version: 1, projects: {} })],
    ['invalid project type', JSON.stringify({ version: 1, projects: { demo: { projectType: 'library', root: '.', sourceRoot: 'src', entryPoint: 'src/main.ts', outputPath: 'dist' } } })],
    ['parent traversal', JSON.stringify({ version: 1, projects: { demo: { projectType: 'extension', root: '.', sourceRoot: '../src', entryPoint: 'src/extension.ts', outputPath: 'dist' } } })],
    ['unknown default project', JSON.stringify({ version: 1, defaultProject: 'missing', projects: { demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' } } })],
    ['missing default with multiple projects', JSON.stringify({ version: 1, projects: {
      demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' },
      desktop: { projectType: 'application', root: '.', sourceRoot: 'src', entryPoint: 'src/main.ts', outputPath: 'dist' },
    } })],
  ])('rejects invalid gef.json: %s', async (_label, config) => {
    const base = createIO('');
    const io: CliIO = { ...base.io, readFile: async (path) => path.endsWith('gef.json') ? config : '' };
    expect(await runCli(['build'], io)).toBe(2);
    expect(base.errors[0]).toContain('Invalid project configuration:');
    expect(base.commands).toHaveLength(0);
  });

  it('accepts a valid single-project workspace without defaultProject', async () => {
    const base = createIO('');
    const config = JSON.stringify({ version: 1, projects: {
      demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' },
    } });
    const compiled: unknown[] = [];
    const io: CliIO = {
      ...base.io,
      readFile: async (path) => path.endsWith('gef.json') ? config : '',
      compileTypeScript: (options) => { compiled.push(options); return { success: true, emittedFiles: ['dist/main.js'], compiledComponents: 1, diagnostics: [] }; },
    };
    expect(await runCli(['build'], io)).toBe(0);
    expect(base.commands).toEqual([]);
    expect(compiled).toEqual([{ configFilePath: resolve('tsconfig.json'), outDir: resolve('dist'), aot: true }]);
    expect(base.output.join('\n')).toContain('1 component templates compiled (AOT)');
  });

  it('builds styles and assets declared in gef.json, like the Angular application builder', async () => {
    const base = createIO('');
    const config = JSON.stringify({ version: 1, defaultProject: 'demo', projects: {
      demo: { projectType: 'application', root: '.', sourceRoot: 'src', entryPoint: 'src/main.ts', outputPath: 'dist', tsConfig: 'tsconfig.app.json', styles: ['src/styles.scss'], assets: ['src/assets'] },
    } });
    const copies: Array<[string, string]> = [];
    const compiled: Array<{ configFilePath?: string }> = [];
    const io: CliIO = {
      ...base.io,
      readFile: async (path) => path.endsWith('gef.json') ? config : '.app { color: red; }\n',
      listFiles: async (path) => path === resolve('src/assets') ? [resolve('src/assets/icon.svg')] : [],
      copyFile: async (source, target) => { copies.push([source, target]); },
      compileTypeScript: (options) => { compiled.push(options); return { success: true, emittedFiles: [], diagnostics: [] }; },
    };
    expect(await runCli(['build', 'demo'], io)).toBe(0);
    expect(compiled[0]?.configFilePath).toBe(resolve('tsconfig.app.json'));
    expect(base.commands).toEqual([{ command: 'npx', args: ['sass', '--no-source-map', resolve('src/styles.scss'), resolve('dist/styles.css')] }]);
    expect(copies).toEqual([[resolve('src/assets/icon.svg'), resolve('dist/assets/icon.svg')]]);
  });

  it('stops the build on TypeScript or template errors', async () => {
    const base = createIO('');
    const config = JSON.stringify({ version: 1, projects: {
      demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' },
    } });
    const io: CliIO = {
      ...base.io,
      readFile: async (path) => path.endsWith('gef.json') ? config : '',
      compileTypeScript: () => ({ success: false, emittedFiles: [], diagnostics: [{ category: 1, code: 99002, file: undefined, start: undefined, length: undefined, messageText: 'GTPL4103: bad output' }] }),
    };
    expect(await runCli(['build'], io)).toBe(1);
    expect(base.errors.join('\n')).toContain('GTPL4103: bad output');
  });

  it('rejects an unknown build project', async () => {
    const base = createIO('');
    const config = JSON.stringify({ version: 1, projects: {
      demo: { projectType: 'extension', root: '.', sourceRoot: 'src', entryPoint: 'src/extension.ts', outputPath: 'dist' },
    } });
    const io: CliIO = { ...base.io, readFile: async (path) => path.endsWith('gef.json') ? config : '' };
    expect(await runCli(['build', 'other'], io)).toBe(2);
    expect(base.errors[0]).toContain('Unknown project "other"');
  });

  it('runs the build command', async () => {
    const { io, commands } = createIO('');
    expect(await runCli(['build'], io)).toBe(0);
    expect(commands[0]).toEqual({ command: 'npm', args: ['run', 'build'] });
  });

  it('runs the package workflow', async () => {
    const { io, commands } = createIO('');
    expect(await runCli(['package'], io)).toBe(0);
    expect(commands).toEqual([
      { command: 'npm', args: ['run', 'build'] },
      { command: 'npm', args: ['run', 'package:example'] },
    ]);
  });

  it('reports missing files', async () => {
    const base = createIO('');
    const io: CliIO = { ...base.io, readFile: async () => { throw new Error('missing'); } };
    expect(await runCli(['check', 'missing.gtpl'], io)).toBe(2);
    expect(base.errors.join()).toContain('Unable to read');
  });
});
