import { describe, expect, it } from 'vitest';
import { join, resolve } from 'node:path';
import * as ts from 'typescript';
import { runCli, type CliIO } from '../index.js';
import { checkGtpl } from '../../../compiler/src/index.js';
import { validateGosWidgetManifest } from '../../../runtime/src/widgets/gos-widget-manifest.js';

function createIO(files: Record<string, string> = {}) {
  const output: string[] = [];
  const errors: string[] = [];
  const writes: Array<{ path: string; content: string }> = [];
  const directories: string[] = [];
  const io: CliIO = {
    readFile: async (path) => {
      const content = files[path];
      if (content === undefined) throw Object.assign(new Error(`missing ${path}`), { code: 'ENOENT' });
      return content;
    },
    writeFile: async (path, content) => { writes.push({ path, content }); },
    mkdir: async (path) => { directories.push(path); },
    listFiles: async (directory) => Object.keys(files).filter((path) => path.startsWith(directory)),
    fileExists: async () => false,
    run: () => ({ status: 0, output: '' }),
    stdout: (message) => output.push(message),
    stderr: (message) => errors.push(message),
  };
  return { io, output, errors, writes, directories };
}

const manifest = {
  apiVersion: 1, id: 'demo', name: 'Demo', entry: 'widget.js', preview: 'preview.svg', css: 'widget.css', targets: ['desktop'],
};

describe('g-os widget projects', () => {
  it('creates a g-os widget project whose manifest and sources are valid', async () => {
    const { io, output, writes, directories } = createIO();
    expect(await runCli(['new', 'my-clock', 'out', '--type', 'g-os-widget'], io)).toBe(0);
    const file = (path: string) => writes.find((item) => item.path === resolve('out', path))?.content ?? '';

    const widgetManifest = JSON.parse(file('widget.json')) as Record<string, unknown>;
    expect(validateGosWidgetManifest(widgetManifest)).toEqual([]);
    expect(widgetManifest).toMatchObject({ id: 'my-clock', name: 'MyClock', entry: 'widget.js', targets: ['desktop', 'dock'] });

    const config = JSON.parse(file('gef.json')) as { projects: Record<string, unknown> };
    expect(config.projects['my-clock']).toMatchObject({ projectType: 'g-os-widget', entryPoint: 'src/widget.ts' });
    expect(file(join('src', 'widget.ts'))).toContain('export const create = bootstrapGosWidget(WidgetComponent, { St: St as StNamespace, clutter: Clutter as StClutterNamespace });');
    expect(file(join('src', 'app', 'widget.component.ts'))).toContain('@Input() context!: GosWidgetContext<WidgetConfig, WidgetState>;');
    expect(file(join('scripts', 'package.mjs'))).toContain('gnome-extension-framework/scripts/package-gos-widget.mjs');
    expect(JSON.parse(file('package.json'))).toMatchObject({ scripts: { check: 'gef widget-check' } });
    expect(file('widget.css')).toContain('.my-clock {');
    expect(file('preview.svg')).toContain('<svg');

    const template = checkGtpl(file(join('src', 'app', 'widget.component.gtpl')));
    expect(template.diagnostics ?? []).toEqual([]);

    for (const source of writes.filter((item) => item.path.endsWith('.ts') && !item.path.endsWith('.d.ts'))) {
      const result = ts.transpileModule(source.content, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, experimentalDecorators: true },
        fileName: source.path,
        reportDiagnostics: true,
      });
      expect((result.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error), source.path).toHaveLength(0);
    }
    expect(directories).toContain(resolve('out/assets'));
    expect(directories).not.toContain(resolve('out/src/services'));
    expect(output[0]).toContain('Created g-os-widget project');
  });

  it('refuses widget ids longer than g-os accepts', async () => {
    const { io, errors } = createIO();
    expect(await runCli(['new', `w${'a'.repeat(64)}`, '--type', 'g-os-widget'], io)).toBe(2);
    expect(errors[0]).toContain('64 characters');
  });

  it('validates a widget project and a staged package with widget-check', async () => {
    const project = resolve('widget');
    const valid = createIO({
      [join(project, 'widget.json')]: JSON.stringify(manifest),
      [join(project, 'preview.svg')]: '<svg/>',
      [join(project, 'widget.css')]: '',
      [join(project, 'src', 'widget.ts')]: '',
    });
    expect(await runCli(['widget-check', 'widget'], valid.io)).toBe(0);
    expect(valid.output[0]).toBe('g-os widget "demo" is valid.');

    const staged = createIO({
      [join(project, 'widget.json')]: JSON.stringify(manifest),
      [join(project, 'widget.js')]: '',
      [join(project, 'preview.svg')]: '<svg/>',
      [join(project, 'widget.css')]: '',
    });
    expect(await runCli(['widget-check', 'widget'], staged.io)).toBe(0);
    expect(staged.output[0]).toBe('g-os widget "demo" is valid and ready to import.');
  });

  it('reports manifest errors and missing files', async () => {
    const project = resolve('broken');
    const { io, errors } = createIO({
      [join(project, 'widget.json')]: JSON.stringify({ ...manifest, id: 'Bad', configuration: [{ key: 'shadow', title: 'x', type: 'switch' }] }),
    });
    expect(await runCli(['widget-check', 'broken'], io)).toBe(1);
    expect(errors).toEqual([
      'widget.json: id must start with a lowercase letter, then use up to 63 lowercase letters, digits or dashes.',
      'widget.json: configuration[0].key "shadow" is reserved by g-os.',
      'widget.json preview "preview.svg" does not exist.',
      'widget.json css "widget.css" does not exist.',
      'No widget.js package entry or src/widget.ts project entry was found.',
    ]);

    const unreadable = createIO();
    expect(await runCli(['widget-check', 'missing'], unreadable.io)).toBe(2);
    expect(await runCli(['widget-check', '--force'], unreadable.io)).toBe(2);
  });
});
