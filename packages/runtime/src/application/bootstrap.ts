import { mountDecoratedComponent, type ComponentRef } from '../components/component-ref.js';
import type { ComponentRegistry } from '../components/component-registry.js';
import { Injector, type Provider } from '../di/injector.js';
import type { DirectiveRegistry } from '../directives/directive-registry.js';
import type { PipeRegistry } from '../pipes/pipe-registry.js';
import { createGtplRenderRuntime, type GtplRenderHost } from '../rendering/gtpl-runtime.js';
import { ResourceScope } from '../resources/resource-scope.js';
import { createApplicationRouter, renderRouterOutlet, type ApplicationRouterConfig, type Router } from '../router/router.js';

/** Application configuration, the GEF counterpart of Angular's `ApplicationConfig`. */
export interface ApplicationConfig<Node> {
  /** Native renderer host: `createStRenderHost(...)` in GNOME Shell, `createGtkRenderHost(...)` for GTK. */
  readonly host: GtplRenderHost<Node>;
  /** Root providers, registered in the application injector. */
  readonly providers?: readonly Provider[];
  /** Routes; when set, the returned node is the router outlet. */
  readonly router?: ApplicationRouterConfig<Node>;
  /** Application-wide registries available to every template, in addition to each component's `imports`. */
  readonly components?: ComponentRegistry<Node>;
  readonly directives?: DirectiveRegistry<Node>;
  readonly pipes?: PipeRegistry;
  /** Parent injector, for example a platform injector shared by several applications. */
  readonly injector?: Injector;
}

/** A running application, the GEF counterpart of Angular's `ApplicationRef`. */
export interface ApplicationRef<Instance, Node> {
  readonly injector: Injector;
  readonly component: ComponentRef<Instance, Node>;
  readonly router: Router<Node> | undefined;
  /** Native root node to attach to a window, panel button or other platform container. */
  readonly node: Node;
  /** Destroys the root view, router outlet, component and injector, in reverse order. Idempotent. */
  destroy(): void;
}

/**
 * Creates the root injector, mounts the root standalone component and, when routes are
 * configured, its router outlet. Mirrors Angular's `bootstrapApplication(App, appConfig)`.
 *
 * The root component's template must have been compiled by `gef build` (AOT).
 */
export function bootstrapApplication<Instance, Node>(
  rootComponent: new (...dependencies: any[]) => Instance,
  config: ApplicationConfig<Node>,
): ApplicationRef<Instance, Node> {
  const resources = new ResourceScope();
  try {
    const injector = config.injector ? config.injector.createChild(config.providers ?? []) : new Injector(config.providers ?? []);
    resources.add(() => injector.destroy());
    const component = mountDecoratedComponent(rootComponent, injector, config.host, {}, {
      ...(config.components ? { components: config.components } : {}),
      ...(config.directives ? { directives: config.directives } : {}),
      ...(config.pipes ? { pipes: config.pipes } : {}),
    });
    resources.add(() => component.destroy());
    let router: Router<Node> | undefined;
    let node = component.view.node;
    if (config.router) {
      router = createApplicationRouter(config.router, () => component.view.node);
      node = renderRouterOutlet(router, createGtplRenderRuntime(config.host, config.pipes, config.directives, injector, config.components));
      const outlet = node;
      resources.add(() => config.host.destroy(outlet));
    }
    return { injector, component, router, node, destroy: () => resources.dispose() };
  } catch (error) {
    try { resources.dispose(); } catch { /* Preserve the bootstrap failure. */ }
    throw error;
  }
}
