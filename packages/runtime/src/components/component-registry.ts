import { getComponentMetadata } from '../../../shared/src/components/metadata.js';
import type { ComponentDefinition, ComponentInput, ComponentOutput } from './component-ref.js';
import type { GtplRenderFunction } from '../rendering/gtpl-runtime.js';
import { createInjectable, type Provider, type Token } from '../di/injector.js';

export class ComponentRegistry<Node> {
  readonly #entries: Array<{ selector: string; definition: ComponentDefinition<object, Node> }> = [];
  readonly #parent: ComponentRegistry<Node> | undefined;

  /** A parent registry is consulted when no selector matches here (standalone `imports` scopes). */
  constructor(parent?: ComponentRegistry<Node>) {
    this.#parent = parent;
  }

  register<Instance>(selector: string, definition: ComponentDefinition<Instance, Node>): this {
    if (!selector.trim()) throw new TypeError('A component selector cannot be empty.');
    if (this.#entries.some((entry) => entry.selector === selector)) {
      throw new TypeError('Duplicate component selector "' + selector + '".');
    }
    this.#entries.push({ selector, definition: definition as unknown as ComponentDefinition<object, Node> });
    return this;
  }

  registerType<Instance>(
    type: new (...dependencies: any[]) => Instance,
    render: GtplRenderFunction<Instance, Node>,
    options: Omit<ComponentDefinition<Instance, Node>, 'create' | 'render' | 'inputs' | 'outputs' | 'hostBindings'> = {},
  ): this {
    const metadata = getComponentMetadata(type);
    if (!metadata) throw new TypeError('Cannot register a component without @Component metadata.');
    return this.registerMetadata(metadata, {
      ...options,
      providers: [...(metadata.providers as readonly Provider[]), ...(options.providers ?? [])],
      create: (injector) => createInjectable(type, injector, metadata.deps as readonly Token[]),
      render,
    });
  }

  registerMetadata<Instance>(
    metadata: { readonly selector: string; readonly inputBindings: readonly ComponentInput[]; readonly outputBindings: readonly ComponentOutput[]; readonly hostBindings?: readonly { readonly member: string; readonly property: string }[] },
    definition: Omit<ComponentDefinition<Instance, Node>, 'inputs' | 'outputs' | 'hostBindings'>,
  ): this {
    return this.register(metadata.selector, {
      ...definition,
      inputs: metadata.inputBindings,
      outputs: metadata.outputBindings,
      ...(metadata.hostBindings ? { hostBindings: metadata.hostBindings } : {}),
    });
  }

  match(element: string, attributes: Readonly<Record<string, unknown>>): ComponentDefinition<object, Node> | undefined {
    const entry = this.#entries.find(({ selector }) => {
      if (selector === element) return true;
      const attribute = /^\[([\w-]+)\]$/.exec(selector);
      return Boolean(attribute && attribute[1]! in attributes);
    });
    return entry?.definition ?? this.#parent?.match(element, attributes);
  }
}
