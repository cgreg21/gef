import { Injector, createInjectable, type Provider, type Token } from '../di/injector.js';
import { mountGtplTemplate, type GtplRenderFunction, type GtplRenderHost, type GtplRenderView } from '../rendering/gtpl-runtime.js';
import { ResourceScope } from '../resources/resource-scope.js';
import type { PipeRegistry } from '../pipes/pipe-registry.js';
import type { DirectiveRegistry } from '../directives/directive-registry.js';
import type { ComponentRegistry } from './component-registry.js';
import { effect, isSignal, untracked } from '../reactivity/signal.js';
import { connectMembers } from './signal-io.js';
import { connectViewQueries } from './view-queries.js';
import type { EventEmitter } from '../../../shared/src/events/event-emitter.js';
import { getComponentMetadata } from '../../../shared/src/components/metadata.js';
import { createStandaloneScope, getCompiledRender } from './standalone.js';

export interface ComponentLifecycle {
  onInit?(): void;
  /** Runs once the template is rendered: `viewChild` queries are set. */
  onViewInit?(): void;
  onDestroy?(): void;
  /** Angular-compatible name for `onInit`. */
  ngOnInit?(): void;
  /** Angular-compatible name for `onViewInit`. */
  ngAfterViewInit?(): void;
  /** Angular-compatible name for `onDestroy`. */
  ngOnDestroy?(): void;
}

export interface ComponentInput {
  readonly publicName: string;
  readonly member: string;
}

export interface ComponentHostBinding {
  readonly member: string;
  readonly property: string;
}

export interface ComponentOutput {
  readonly publicName: string;
  readonly member: string;
}

export interface ComponentDefinition<Instance, Node> {
  readonly inputs?: readonly ComponentInput[];
  readonly outputs?: readonly ComponentOutput[];
  readonly hostBindings?: readonly ComponentHostBinding[];
  readonly create: (injector: Injector) => Instance;
  readonly render: GtplRenderFunction<Instance, Node>;
  readonly providers?: readonly Provider[];
  readonly pipes?: PipeRegistry;
  readonly directives?: DirectiveRegistry<Node>;
  readonly components?: ComponentRegistry<Node>;
  readonly dispose?: (instance: Instance) => void;
}

export interface ComponentRef<Instance, Node> {
  readonly instance: Instance;
  readonly injector: Injector;
  readonly view: GtplRenderView<Node>;
  readonly outputs: Readonly<Record<string, EventEmitter<unknown>>>;
  /**
   * The elements the template marks with `#name`, by name, as they are now (the first one of a repeated name): what
   * the caller of a mounted component updates in place. Not reactive; `viewChild` is, inside the component.
   */
  refs<Refs extends object = Record<string, unknown>>(): Refs;
  /** Gives an input a new value, as Angular's `ComponentRef.setInput`: for the code that mounted the component. */
  setInput(name: string, value: unknown): void;
  onDestroy(callback: () => void): void;
  destroy(): void;
}

/**
 * Creates a component instance in a child injector and owns its view, instance
 * cleanup and injector lifetime in one deterministic scope.
 * `content` is what the template shows at `<ng-content />`; it is destroyed with the view.
 */
export function mountComponent<Instance, Node>(
  definition: ComponentDefinition<Instance, Node>,
  parentInjector: Injector,
  host: GtplRenderHost<Node>,
  inputs: Readonly<Record<string, unknown>> = {},
  content?: Node,
): ComponentRef<Instance, Node> {
  // Creating a component or directive must not subscribe the enclosing template block
  // (an @if or @for effect) to signals read by its constructor, inputs or onInit.
  return untracked(() => mountComponentUntracked(definition, parentInjector, host, inputs, content));
}

function mountComponentUntracked<Instance, Node>(
  definition: ComponentDefinition<Instance, Node>,
  parentInjector: Injector,
  host: GtplRenderHost<Node>,
  inputs: Readonly<Record<string, unknown>>,
  content: Node | undefined,
): ComponentRef<Instance, Node> {
  const injector = parentInjector.createChild(definition.providers ?? []);
  const resources = new ResourceScope();
  resources.add(() => injector.destroy());

  try {
    const instance = definition.create(injector);
    if (definition.dispose) resources.add(() => definition.dispose?.(instance));
    const { outputs, setInput } = connectMembers(instance as object, definition.inputs ?? [], definition.outputs ?? [], inputs, resources, 'Component');
    if (isComponentLifecycle(instance)) {
      if (typeof instance.onDestroy === 'function') resources.add(() => instance.onDestroy?.());
      if (typeof instance.ngOnDestroy === 'function') resources.add(() => instance.ngOnDestroy?.());
      if (typeof instance.onInit === 'function') instance.onInit();
      if (typeof instance.ngOnInit === 'function') instance.ngOnInit();
    }
    const view = mountGtplTemplate(instance, definition.render, host, definition.pipes, definition.directives, injector, definition.components, content);
    resources.add(() => view.dispose());
    connectViewQueries(instance as object, view.refs);
    if ((definition.hostBindings?.length ?? 0) > 0) {
      const hostAttributes: Record<string, unknown> = {};
      for (const binding of definition.hostBindings ?? []) {
        const value = (instance as Record<string, unknown>)[binding.member];
        if (binding.property === 'class' || binding.property === 'style') {
          const attribute = isBinding(value) || isSignal(value)
            ? binding.property === 'class' ? 'classBinding' : 'styleBinding'
            : binding.property;
          hostAttributes[attribute] = isSignal(value) ? { kind: 'binding', get: value } : value;
        } else if (binding.property.startsWith('class.') || binding.property.startsWith('style.')) {
          hostAttributes[binding.property] = isSignal(value) ? { kind: 'binding', get: value } : value;
        } else {
          if (!host.setProperty) throw new Error('The renderer host does not support component host property bindings.');
          if (isBinding(value) || isSignal(value)) resources.add(effect(() => host.setProperty?.(view.node, binding.property, value.get())));
          else host.setProperty(view.node, binding.property, value);
        }
      }
      if (Object.keys(hostAttributes).length > 0) {
        if (!host.setHostAttributes) throw new Error('The renderer host does not support component host class/style bindings.');
        host.setHostAttributes(view.node, hostAttributes);
      }
    }
    if (isComponentLifecycle(instance)) {
      instance.onViewInit?.();
      instance.ngAfterViewInit?.();
    }
    return {
      instance,
      injector,
      view,
      outputs,
      setInput,
      refs: <Refs extends object>() => untracked(() => view.refs.first()) as Refs,
      onDestroy: (callback) => { resources.add(callback); },
      destroy: () => resources.dispose(),
    };
  } catch (error) {
    try {
      resources.dispose();
    } catch {
      // Preserve the construction or rendering error as the primary failure.
    }
    throw error;
  }
}

type DecoratedComponentOptions<Instance, Node> = Omit<ComponentDefinition<Instance, Node>, 'create' | 'render' | 'inputs' | 'outputs' | 'hostBindings'> & {
  /** The node shown at the `<ng-content />` of the template, as Angular's `projectableNodes`. */
  readonly content?: Node;
};

/**
 * Mounts a decorated component without repeating its @Component metadata.
 *
 * The render function is optional: by default the one emitted by the GEF AOT compiler
 * (`gef build`) is used, and the template scope is built from the component's `imports`,
 * with `options.components` / `directives` / `pipes` as application-wide fallbacks.
 */
export function mountDecoratedComponent<Instance, Node>(
  type: new (...dependencies: any[]) => Instance,
  parentInjector: Injector,
  host: GtplRenderHost<Node>,
  inputs?: Readonly<Record<string, unknown>>,
  options?: DecoratedComponentOptions<Instance, Node>,
): ComponentRef<Instance, Node>;
/** @deprecated Pass no render function: `gef build` compiles the template into the component. */
export function mountDecoratedComponent<Instance, Node>(
  type: new (...dependencies: any[]) => Instance,
  render: GtplRenderFunction<Instance, Node>,
  parentInjector: Injector,
  host: GtplRenderHost<Node>,
  inputs?: Readonly<Record<string, unknown>>,
  options?: DecoratedComponentOptions<Instance, Node>,
): ComponentRef<Instance, Node>;
export function mountDecoratedComponent<Instance, Node>(
  type: new (...dependencies: any[]) => Instance,
  ...args: unknown[]
): ComponentRef<Instance, Node> {
  const explicitRender = typeof args[0] === 'function' ? args.shift() as GtplRenderFunction<Instance, Node> : undefined;
  const [parentInjector, host, inputs = {}, { content, ...options } = {}] = args as [
    Injector, GtplRenderHost<Node>, Readonly<Record<string, unknown>> | undefined, DecoratedComponentOptions<Instance, Node> | undefined,
  ];
  const metadata = getComponentMetadata(type);
  if (!metadata) throw new TypeError('Cannot mount a component without @Component metadata.');
  const render = explicitRender ?? getCompiledRender<Instance, Node>(type, metadata);
  const scope = metadata.imports.length > 0
    ? createStandaloneScope<Node>(type, {
      ...(options.components ? { components: options.components } : {}),
      ...(options.directives ? { directives: options.directives } : {}),
      ...(options.pipes ? { pipes: options.pipes } : {}),
    })
    : undefined;
  return mountComponent({
    inputs: metadata.inputBindings,
    outputs: metadata.outputBindings,
    hostBindings: metadata.hostBindings,
    ...options,
    ...scope,
    providers: [...(metadata.providers as readonly Provider[]), ...(options.providers ?? [])],
    create: (injector) => createInjectable(type, injector, metadata.deps as readonly Token[]),
    render,
  }, parentInjector, host, inputs, content);
}
function isBinding(value: unknown): value is { get(): unknown } {
  return typeof value === 'object' && value !== null && 'kind' in value
    && value.kind === 'binding' && 'get' in value && typeof value.get === 'function';
}

function isComponentLifecycle(value: unknown): value is ComponentLifecycle {
  return typeof value === 'object' && value !== null
    && ['onInit', 'onViewInit', 'onDestroy', 'ngOnInit', 'ngAfterViewInit', 'ngOnDestroy'].some((name) =>
      typeof (value as Record<string, unknown>)[name] === 'function');
}
