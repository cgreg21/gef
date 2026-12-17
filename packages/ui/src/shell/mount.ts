import { ComponentRegistry } from '../../../runtime/src/components/component-registry.js';
import { mountComponent, mountDecoratedComponent, type ComponentDefinition, type ComponentRef } from '../../../runtime/src/components/component-ref.js';
import { Injector } from '../../../runtime/src/di/injector.js';
import type { GtplRenderHost } from '../../../runtime/src/rendering/gtpl-runtime.js';
import { createShellHost } from './shell-host.js';
import type { ShellModules } from './shell-modules.js';

type Type<Instance> = new (...args: any[]) => Instance;

/** Components registered by selector. Registration needs no Shell, so it can run when a module loads. */
const components = new ComponentRegistry<any>();
const injector = new Injector();
let shell: { readonly modules: ShellModules; readonly host: GtplRenderHost<any> } | null = null;

/**
 * Gives GEF the Shell modules before the first Shell component is mounted, typically at the start of
 * `enable()`. Calling it again with the same modules is harmless.
 */
export function configureShell(modules: ShellModules): void {
  if (shell) {
    // A new object holding the same GI modules (enable() runs again after disable()) keeps the first configuration:
    // its GObject classes are registered once per process.
    const same = Object.keys(modules).every((key) => (shell!.modules as any)[key] === (modules as any)[key])
      && Object.keys(shell.modules).length === Object.keys(modules).length;
    if (!same)
      throw new Error('GEF Shell modules are already configured with other modules.');
    return;
  }
  shell = { modules, host: createShellHost(modules) };
}

/** The Shell modules given to `configureShell`, for the Shell helpers that run after it. */
export function shellModules(): ShellModules {
  if (!shell)
    throw new Error('configureShell(modules) must run before the GEF Shell helpers are used.');
  return shell.modules;
}

function currentHost(): GtplRenderHost<any> {
  if (!shell)
    throw new Error('configureShell(modules) must run before a Shell component is mounted.');
  return shell.host;
}

/** Types already in the registry: a type is registered once, whether by hand or by its first mount. */
const registeredTypes = new WeakSet<Type<unknown>>();

/**
 * Makes a component usable by selector (`<g-os-text-button>`) in the Shell templates. Optional: mounting a
 * component registers it automatically, and calling this again for the same type does nothing.
 */
export function registerShellComponent<Instance>(type: Type<Instance>): void {
  if (registeredTypes.has(type)) return;
  components.registerType(type, undefined as unknown as never, { components });
  registeredTypes.add(type);
}

/**
 * Mounts a Shell component (a decorated class and its compiled template). Add `ref.view.node` where it belongs:
 * destroying that actor destroys the component, and `ref.destroy()` may still be called first.
 */
export function mountShellView<Instance>(type: Type<Instance>, inputs: Record<string, unknown> = {}): ComponentRef<Instance, any> {
  registerShellComponent(type);
  const ref = mountDecoratedComponent(type, injector, currentHost(), inputs, { components }) as ComponentRef<Instance, any>;
  ref.view.node.connect('destroy', () => ref.destroy());
  return ref;
}

/** Mounts a component from an explicit definition (a class with a render function, no decorator). */
export function mountShellComponent<Instance>(definition: ComponentDefinition<Instance, any>, inputs: Record<string, unknown> = {}): ComponentRef<Instance, any> {
  const ref = mountComponent(definition, injector, currentHost(), inputs);
  ref.view.node.connect('destroy', () => ref.destroy());
  return ref;
}

/** Mounts a component and returns its actor, for callers that never need the component instance. */
export function mountActor<T = any>(type: Type<unknown>, inputs: Record<string, unknown> = {}): T {
  return mountShellView(type, inputs).view.node as T;
}
