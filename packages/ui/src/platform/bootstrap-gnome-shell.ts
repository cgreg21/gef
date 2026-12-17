import { bootstrapApplication, type ApplicationConfig, type ApplicationRef } from '../../../runtime/src/application/bootstrap.js';
import { ResourceScope } from '../../../runtime/src/resources/resource-scope.js';
import {
  createStRenderHost, type StActor, type StClutterNamespace, type StNamespace, type StPopupMenuNamespace,
} from '../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import { defineGosWidget, type GosWidgetDefinition } from '../../../runtime/src/widgets/gos-widget.js';
// Imported through the package index so a packaged extension reaches every embedded ui module
// (extensions.gnome.org rejects JavaScript files that no entry point imports).
import { createStUiRegistry } from '../index.js';

/** GNOME Shell modules imported by the extension entry point (`gi://` and `resource:///` imports). */
export interface ShellPlatformModules {
  readonly St: unknown;
  readonly Clutter?: unknown;
  /** `resource:///org/gnome/shell/ui/popupMenu.js`, needed by GefSelect. */
  readonly PopupMenu?: unknown;
  /** `resource:///org/gnome/shell/ui/panelMenu.js` (uses `PanelMenu.Button`). */
  readonly PanelMenu: unknown;
  /** `resource:///org/gnome/shell/ui/main.js` (uses `Main.panel.addToStatusArea`). */
  readonly Main: unknown;
}

interface ShellPanelButton {
  add_child(child: StActor): void;
  destroy(): void;
}

interface ShellPanelModules {
  readonly PanelMenu: { readonly Button: new (alignment: number, name: string) => ShellPanelButton };
  readonly Main: { readonly panel: { addToStatusArea(role: string, indicator: ShellPanelButton, position?: number, box?: string): unknown } };
}

/** Configuration of {@link bootstrapShellExtension}: the application config plus the Shell modules. */
export interface ShellExtensionConfig extends Omit<ApplicationConfig<StActor>, 'host'> {
  readonly shell: ShellPlatformModules;
  /** Panel indicator placement; the indicator is named after the extension metadata. */
  readonly indicator?: { readonly position?: number; readonly box?: 'left' | 'center' | 'right' };
}

interface ExtensionInstance {
  enable(): void;
  disable(): void;
  readonly uuid?: string;
  readonly metadata?: { readonly uuid?: string; readonly name?: string };
}

/** An application mounted in a panel indicator while its extension is enabled. */
export interface ShellApplication<Instance> {
  /** Creates the renderer, registers the GEF UI components, bootstraps and mounts the application. Idempotent. */
  enable(extension?: object): void;
  /** Destroys the application and its panel indicator in reverse order. Idempotent. */
  disable(): void;
  /** The running application while enabled. */
  readonly current: ApplicationRef<Instance, StActor> | undefined;
}

/**
 * Prepares a root component for GNOME Shell, the counterpart of Angular's `bootstrapApplication`
 * for the Shell platform. Nothing is created before `enable()`; then the St renderer, the GEF UI
 * components, the application and its panel indicator are set up automatically:
 *
 * ```ts
 * export default class MyExtension extends Extension {
 *   private readonly app = createShellApplication(AppComponent, { ...appConfig, shell: { St, Clutter, PopupMenu, PanelMenu, Main } });
 *   override enable(): void { this.app.enable(this); }
 *   override disable(): void { this.app.disable(); }
 * }
 * ```
 */
export function createShellApplication<Instance>(
  rootComponent: new (...dependencies: any[]) => Instance,
  config: ShellExtensionConfig,
): ShellApplication<Instance> {
  const { shell, indicator, ...application } = config;
  let resources: ResourceScope | undefined;
  let current: ApplicationRef<Instance, StActor> | undefined;
  return {
    get current() { return current; },
    enable(extension) {
      if (resources) return;
      const scope = new ResourceScope();
      resources = scope;
      try {
        const host = createStRenderHost(shell.St as StNamespace, {
          ...(shell.Clutter ? { clutter: shell.Clutter as StClutterNamespace } : {}),
          ...(shell.PopupMenu ? { popupMenu: shell.PopupMenu as StPopupMenuNamespace } : {}),
        });
        const identity = extension as { readonly uuid?: string; readonly metadata?: { readonly uuid?: string; readonly name?: string } } | undefined;
        const uuid = identity?.uuid ?? identity?.metadata?.uuid;
        const name = identity?.metadata?.name ?? uuid ?? 'gef';
        const { PanelMenu, Main } = shell as ShellPanelModules;
        const button = new PanelMenu.Button(0, name);
        scope.add(() => button.destroy());
        const app = bootstrapApplication(rootComponent, { ...application, host, components: application.components ?? createStUiRegistry() });
        scope.add(() => app.destroy());
        current = app;
        scope.add(() => { current = undefined; });
        button.add_child(app.node);
        Main.panel.addToStatusArea(uuid ?? name, button, indicator?.position, indicator?.box);
      } catch (error) {
        resources = undefined;
        scope.dispose();
        throw error;
      }
    },
    disable() {
      const scope = resources;
      resources = undefined;
      scope?.dispose();
    },
  };
}

/**
 * Returns an extension class whose `enable()` / `disable()` call {@link createShellApplication}:
 * `export default class MyExtension extends bootstrapShellExtension(Extension, AppComponent, config) {}`.
 */
export function bootstrapShellExtension<Base extends abstract new (...args: any[]) => ExtensionInstance, Instance>(
  Extension: Base,
  rootComponent: new (...dependencies: any[]) => Instance,
  config: ShellExtensionConfig,
): Base {
  abstract class GefShellExtension extends Extension {
    readonly gefApplication = createShellApplication(rootComponent, config);
    override enable(): void { this.gefApplication.enable(this); }
    override disable(): void { this.gefApplication.disable(); }
  }
  return GefShellExtension as unknown as Base;
}

/**
 * `defineGosWidget` with the GEF St UI components registered automatically:
 * `export const create = bootstrapGosWidget(WidgetComponent, { St, clutter: Clutter });`
 */
export function bootstrapGosWidget<Instance>(
  component: new (...dependencies: any[]) => Instance,
  options: Omit<GosWidgetDefinition<Instance>, 'component'>,
): ReturnType<typeof defineGosWidget<Instance>> {
  return defineGosWidget({ components: createStUiRegistry, ...options, component });
}
