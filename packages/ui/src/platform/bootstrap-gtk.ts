import { bootstrapApplication, type ApplicationConfig, type ApplicationRef } from '../../../runtime/src/application/bootstrap.js';
import { createGtkRenderHost, type AdwNamespace, type GtkActor, type GtkNamespace } from '../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { createGtkUiRegistry } from './gtk.js';

/** Configuration of {@link bootstrapGtkApplication}. */
export interface GtkApplicationConfig extends Omit<ApplicationConfig<GtkActor>, 'host'> {
  /** `gi:Gtk-4.0` / `gi:Adw-1` (node-gtk) or `gi://Gtk?version=4.0` / `gi://Adw?version=1` (GJS). */
  readonly gtk: { readonly Gtk: unknown; readonly Adw: unknown };
  readonly applicationId: string;
  readonly window?: { readonly title?: string; readonly width?: number; readonly height?: number };
  /** Binding flavour of the GTK modules; defaults to node-gtk. */
  readonly api?: 'node-gtk' | 'gjs';
  /** Start the GLib main loop immediately (default true). */
  readonly run?: boolean;
  /** Arguments for `application.run()`; defaults to none. */
  readonly argv?: readonly string[];
}

/** The libadwaita application created by {@link bootstrapGtkApplication}. */
export interface GtkApplicationRef<Instance> {
  readonly application: unknown;
  /** The mounted application while its window is open. */
  readonly current: ApplicationRef<Instance, GtkActor> | undefined;
  run(argv?: readonly string[]): unknown;
}

type Dynamic = Record<string, (...args: unknown[]) => unknown>;

function call(target: unknown, camel: string, snake: string, ...args: unknown[]): unknown {
  const object = target as Dynamic;
  return typeof object[camel] === 'function' ? object[camel]!(...args) : object[snake]!(...args);
}

function on(target: unknown, signal: string, handler: (...args: unknown[]) => unknown): void {
  const object = target as Dynamic;
  if (typeof object.on === 'function') object.on(signal, handler);
  else object.connect!(signal, handler);
}

/**
 * Creates and runs a libadwaita application whose window shows the root component, the
 * counterpart of Angular's `bootstrapApplication` for the GTK platform. The renderer, the GEF
 * UI components, the window and the cleanup on close are set up automatically:
 *
 * ```ts
 * bootstrapGtkApplication(AppComponent, { ...appConfig, gtk: { Gtk, Adw } });
 * ```
 */
export function bootstrapGtkApplication<Instance>(
  rootComponent: new (...dependencies: any[]) => Instance,
  config: GtkApplicationConfig,
): GtkApplicationRef<Instance> {
  const { gtk, applicationId, window: windowOptions, api = 'node-gtk', run = true, argv = [], ...application } = config;
  const Adw = gtk.Adw as { Application: new (...args: unknown[]) => unknown; ApplicationWindow: new (...args: unknown[]) => unknown };
  const app = api === 'gjs'
    ? new Adw.Application({ application_id: applicationId })
    : new Adw.Application(applicationId, 0);
  let current: ApplicationRef<Instance, GtkActor> | undefined;
  on(app, 'activate', () => {
    if (current) return;
    const mounted = bootstrapApplication(rootComponent, {
      ...application,
      host: createGtkRenderHost(gtk.Gtk as GtkNamespace, { api, adw: gtk.Adw as AdwNamespace }),
      components: application.components ?? createGtkUiRegistry(),
    });
    current = mounted;
    const window = api === 'gjs' ? new Adw.ApplicationWindow({ application: app }) : new Adw.ApplicationWindow(app);
    call(window, 'setTitle', 'set_title', windowOptions?.title ?? applicationId);
    call(window, 'setDefaultSize', 'set_default_size', windowOptions?.width ?? 640, windowOptions?.height ?? 480);
    call(window, 'setContent', 'set_content', mounted.node);
    on(window, 'close-request', () => {
      call(window, 'setContent', 'set_content', null);
      current = undefined;
      mounted.destroy();
      return false;
    });
    call(window, 'present', 'present');
  });
  const ref: GtkApplicationRef<Instance> = {
    application: app,
    get current() { return current; },
    run: (args = argv) => call(app, 'run', 'run', [...args]),
  };
  if (run) ref.run();
  return ref;
}
