import { resolve } from 'node:path';
import { parseGenerationOptions } from '../generation/options.js';
import { executeGenerationPlan } from '../generation/plan.js';
import type { CliIO } from '../index.js';
import { createGosWidgetFiles } from '../generation/gos-widget.js';

export async function runNew(
  [name, ...args]: readonly string[],
  io: Pick<CliIO, 'mkdir' | 'writeFile' | 'fileExists' | 'stdout' | 'stderr'>,
): Promise<number> {
    if (!name || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)) {
      io.stderr('Project name must start with a lowercase letter and use lowercase letters or digits separated by single hyphens.');
      return 2;
    }
    const options = parseGenerationOptions('new', args);
    if ('error' in options) {
      io.stderr(options.error);
      return 2;
    }
    const { projectType = 'extension', dryRun, force } = options;
    if (projectType === 'g-os-widget' && name.length > 64) {
      io.stderr('A g-os widget id is limited to 64 characters.');
      return 2;
    }
    const directory = resolve(options.directory ?? name);
    const applicationId = `com.example.${name.replaceAll('-', '.')}`;
    const applicationTitle = name.split('-').map((part) => part[0]!.toUpperCase() + part.slice(1)).join('');
    const extensionClassName = applicationTitle;
    const projectConfig = JSON.stringify({
      version: 1,
      defaultProject: name,
      projects: {
        [name]: {
          projectType,
          root: '.',
          sourceRoot: 'src',
          entryPoint: projectType === 'application' ? 'src/main.ts' : projectType === 'g-os-widget' ? 'src/widget.ts' : 'src/extension.ts',
          outputPath: 'dist',
        },
      },
    }, null, 2) + '\n';
    const files: Readonly<Record<string, string>> = projectType === 'g-os-widget' ? createGosWidgetFiles(name, applicationTitle, projectConfig) : projectType === 'extension' ? {
      'gef.json': projectConfig,
      'metadata.json': JSON.stringify({ uuid: `${name}@example.com`, name, description: `A GEF extension: ${name}`, 'shell-version': ['51'], version: 1 }, null, 2) + '\n',
      'src/extension.ts': [
        '// Do NOT upload to extensions.gnome.org unless you understand and can maintain this code.',
        "import St from 'gi://St';",
        "import Clutter from 'gi://Clutter';",
        "import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';",
        "import * as Main from 'resource:///org/gnome/shell/ui/main.js';",
        "import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';",
        "import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';",
        "import { Injector, ResourceScope, createApplicationRouter, createGtplRenderRuntime, renderRouterOutlet, createStRenderHost, mountDecoratedComponent, type StNamespace, type StClutterNamespace, type StPopupMenuNamespace, type StActor, type ApplicationRouterConfig } from 'gnome-extension-framework/runtime';",
        "import { createStUiRegistry } from 'gnome-extension-framework/ui';",
        "import AppComponent from './app/app.component.js';",
        "import renderApp from './app/app.component.view.js';",
        "import { appConfig } from './app/app.config.js';",
        '',
        'export default class ' + extensionClassName + 'Extension extends Extension {',
        '  private resources: ResourceScope | undefined;',
        '  override enable(): void {',
        '    if (this.resources) return;',
        '    const resources = new ResourceScope();',
        '    this.resources = resources;',
        '    try {',
        '      const injector = new Injector();',
        '      resources.add(() => injector.destroy());',
        '      const host = createStRenderHost(St as StNamespace, { clutter: Clutter as StClutterNamespace, popupMenu: PopupMenu as StPopupMenuNamespace });',
        '      const component = mountDecoratedComponent(AppComponent, renderApp, injector, host, {}, { components: createStUiRegistry() });',
        '      resources.add(() => component.destroy());',
        '      const router = createApplicationRouter(appConfig.router, () => component.view.node);',
        '      const outlet = renderRouterOutlet(router, createGtplRenderRuntime(host));',
        "      const panelButton = new PanelMenu.Button(0, '" + name + "');",
        '      panelButton.add_child(outlet);',
        '      resources.add(() => panelButton.destroy());',
        '      resources.add(() => host.destroy(outlet));',
        "      Main.panel.addToStatusArea('" + name + "', panelButton);",
        '    } catch (error) {',
        '      resources.dispose();',
        '      this.resources = undefined;',
        '      throw error;',
        '    }',
        '  }',
        '  override disable(): void {',
        '    const resources = this.resources;',
        '    this.resources = undefined;',
        '    resources?.dispose();',
        '  }',
        '}',
      ].join('\n') + '\n',
      'src/gjs.d.ts': `declare module 'gi://St' { const St: any; export default St; }\ndeclare module 'gi://Clutter' { const Clutter: any; export default Clutter; }\ndeclare module 'gi://Gio' { const Gio: any; export default Gio; }\ndeclare module 'gi://GLib' { const GLib: any; export default GLib; }\ndeclare module 'gi://GObject' { const GObject: any; export default GObject; }\ndeclare module 'gi://Meta' { const Meta: any; export default Meta; }\ndeclare module 'gi://Shell' { const Shell: any; export default Shell; }\ndeclare module 'resource:///org/gnome/shell/ui/main.js' { export const panel: any; }\ndeclare module 'resource:///org/gnome/shell/ui/popupMenu.js' { export class PopupMenu { constructor(source: any, alignment: number, side: number); actor: any; addMenuItem(item: any): void; removeAll(): void; open(options?: { animate?: boolean }): void; close(options?: { animate?: boolean }): void; } export class PopupMenuItem { constructor(label: string); connect(signal: string, callback: (...args: any[]) => unknown): number; disconnect(id: number): void; set_property(name: string, value: unknown): void; destroy(): void; } export class PopupMenuManager { constructor(source: any); addMenu(menu: PopupMenu): void; removeMenu(menu: PopupMenu): void; } export const uiGroup: any; export const sideTop: number; }\ndeclare module 'resource:///org/gnome/shell/ui/panelMenu.js' { export class Button { constructor(alignment: number, name: string); add_child(child: any): void; destroy(): void; } }\ndeclare module 'resource:///org/gnome/shell/extensions/extension.js' { export class Extension { enable(): void; disable(): void; } }\n`,
      'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', experimentalDecorators: true, useDefineForClassFields: false, strict: true, skipLibCheck: true, allowJs: true, rootDir: 'src', outDir: 'dist', types: [] }, include: ['src/**/*.ts', 'src/**/*.d.ts', 'src/**/*.js'], exclude: ['node_modules', 'dist'] }, null, 2) + '\n',
      'package.json': JSON.stringify({ name, version: '1.0.0', private: true, type: 'module', scripts: { build: 'gef compile src/app/app.component.gtpl src/app/app.component.view.js && gef compile-ts --project tsconfig.json', package: 'npm run build && node scripts/package.mjs' }, dependencies: { 'gnome-extension-framework': '^0.1.0-alpha.3' }, devDependencies: { typescript: '^5.9.3' } }, null, 2) + '\n',
      'src/app/app.component.ts': `import { Component } from 'gnome-extension-framework/runtime';\n\n@Component({ selector: 'app-root', templateUrl: './app.component.gtpl' })\nexport default class AppComponent {\n  readonly title = '${name}';\n}\n`,
      'src/app/app.component.gtpl': '<GefButton label="Hello from GEF and GNOME Shell" />\n',
      'src/app/app.config.ts': "import type { ApplicationRouterConfig, StActor } from 'gnome-extension-framework/runtime';\n\nexport const appConfig = Object.freeze({\n  shellVersion: '51',\n  router: { initialUrl: '/', routes: [{ path: '/' }] } satisfies ApplicationRouterConfig<StActor>,\n});\n",
      'README.md': `# ${name}\n\nA GNOME Shell 51 extension generated by GEF.\n\nThe router is configured in \`src/app/app.config.ts\`; its outlet is mounted into the panel status area and released with the extension lifecycle. The starter registers the GEF St UI components, including the injected GNOME Shell PopupMenu API for \`GefSelect\`.\n\nInstall dependencies with \`npm install\`, build with \`gef build\`, then package on Linux with \`gef package\`. The decorated root component and GTPL template live in \`src/app/\`; \`src/extension.ts\` adapts them to the GNOME Shell lifecycle. Review and test the generated code on your target Shell version before distributing it.\n`,
      'scripts/package.mjs': "import { packageShellExtension } from 'gnome-extension-framework/scripts/package-shell.mjs';\nawait packageShellExtension();\n",
    } : {
      'gef.json': projectConfig,
      'package.json': JSON.stringify({
        name, version: '1.0.0', private: true, type: 'module', main: 'dist/main.js',
        bundle: { name: applicationTitle, id: applicationId, entry: 'dist/main.js', gtk: 4 },
        scripts: {
          build: 'gef compile src/app/app.component.gtpl src/app/app.component.view.js && gef compile-ts --project tsconfig.json',
          start: 'node --import node-gtk/register dist/main.js',
          test: 'node --test',
          package: 'npm run build && node scripts/package.mjs',
        },
        dependencies: { 'gnome-extension-framework': '^0.1.0-alpha.3', 'node-gtk': '^4.1.1' },
        devDependencies: { typescript: '^5.9.3' },
      }, null, 2) + '\n',
      'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, skipLibCheck: true, allowJs: true, sourceMap: true, rootDir: 'src', outDir: 'dist', types: [] }, include: ['src/**/*.ts', 'src/**/*.d.ts', 'src/**/*.js'], exclude: ['node_modules', 'dist'] }, null, 2) + '\n',
      'src/main.ts': `import Gtk from 'gi:Gtk-4.0';\nimport Adw from 'gi:Adw-1';\nimport { Injector, createApplicationRouter, createGtplRenderRuntime, createGtkRenderHost, mountDecoratedComponent, renderRouterOutlet } from 'gnome-extension-framework/runtime';\nimport AppComponent from './app/app.component.js';\nimport renderApp from './app/app.component.view.js';\nimport { appConfig } from './app/app.config.js';\n\nconst app = new Adw.Application(appConfig.applicationId, 0);\n\napp.on('activate', () => {\n  const host = createGtkRenderHost(Gtk, { api: 'node-gtk' });\n  const injector = new Injector();\n  const component = mountDecoratedComponent(AppComponent, renderApp, injector, host);\n  const router = createApplicationRouter(appConfig.router, () => component.view.node);\n  const outlet = renderRouterOutlet(router, createGtplRenderRuntime(host));\n  const window = new Adw.ApplicationWindow(app);\n  window.setTitle('${name}');\n  window.setDefaultSize(appConfig.window.width, appConfig.window.height);\n  window.setContent(outlet);\n  window.on('close-request', () => {\n    window.setContent(null);\n    host.destroy(outlet);\n    component.destroy();\n    injector.destroy();\n    return false;\n  });\n  window.present();\n});\n\napp.run([]);\n`,
      'src/app/app.component.ts': `import { Component } from 'gnome-extension-framework/runtime';\n\n@Component({ selector: 'app-root', templateUrl: './app.component.gtpl' })\nexport default class AppComponent {\n  readonly title = '${applicationTitle}';\n}\n`,
      'src/app/app.component.gtpl': '<GtkLabel label="Hello from GEF and node-gtk!" />\n',
      'src/app/app.config.ts': `import type { ApplicationRouterConfig, GtkActor } from 'gnome-extension-framework/runtime';\n\nexport const appConfig = Object.freeze({\n  applicationId: '${applicationId}',\n  window: Object.freeze({ width: 640, height: 480 }),\n  router: { initialUrl: '/', routes: [{ path: '/' }] } satisfies ApplicationRouterConfig<GtkActor>,\n});\n`,
      'src/app/app.component.css': '/* Root component styles. */\n',
      'src/node-gtk.d.ts': `declare module 'gi:Gtk-4.0' { const Gtk: any; export default Gtk; }\ndeclare module 'gi:Adw-1' { const Adw: any; export default Adw; }\n`,
      'scripts/package.mjs': "import 'gnome-extension-framework/scripts/package-app.mjs';\n",
      'README.md': `# ${name}\n\nA native GTK4/libadwaita application for Node.js, generated by GEF and powered by node-gtk 4.\n\nInstall Node.js 22 or newer and the GTK4/libadwaita libraries for your platform. Run npm install, npm run build and npm start. Use npm run package on the target OS: Linux builds a tarball and AppImage with tar and linuxdeploy, Windows creates a ZIP, and macOS creates an .app and .dmg.\n\nThe packages include Node.js and the installed modules. Linux targets hosts with compatible GTK4/libadwaita libraries and typelibs. macOS packages are unsigned and require signing and notarization for public distribution. The application ID is ${applicationId}.\n`,
    };
    try {
      await executeGenerationPlan(io, directory, files, {
        title: `Generation plan for ${projectType} project ${directory}`,
        target: 'project files',
        dryRun,
        force,
        directories: projectType === 'g-os-widget'
          ? ['scripts', 'src', 'src/app', 'assets']
          : ['scripts', 'src', 'src/app', 'src/components', 'src/directives', 'src/pipes', 'src/services', 'src/models', 'src/assets', 'src/styles'],
      });
    } catch (error) {
      io.stderr(`Unable to generate project: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }
    if (!dryRun) io.stdout(`Created ${projectType} project: ${directory}`);
    return 0;
}
