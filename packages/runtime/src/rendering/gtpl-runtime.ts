import { PipeRegistry } from '../pipes/pipe-registry.js';
import { ResourceScope } from '../resources/resource-scope.js';
import { Injector } from '../di/injector.js';
import { mountDirective } from '../directives/directive-ref.js';
import { DirectiveRegistry } from '../directives/directive-registry.js';
import { mountComponent } from '../components/component-ref.js';
import { ComponentRegistry } from '../components/component-registry.js';
import { batch, effect, isSignal, memo, signal, untracked, type Signal } from '../reactivity/signal.js';
import type { Router } from '../router/router.js';
import { TemplateRefs } from './template-refs.js';

export interface GtplRepeatItem<Node> {
  readonly key: unknown;
  readonly index: number;
  readonly value?: unknown;
  readonly node?: Node;
  readonly render?: () => Node;
  readonly update?: (value: unknown, index: number, count: number) => void;
}

export interface GtplBinding<T> {
  readonly kind: 'binding';
  readonly get: () => T;
}

export function isGtplBinding(value: unknown): value is GtplBinding<unknown> {
  return typeof value === 'object' && value !== null
    && 'kind' in value && value.kind === 'binding'
    && 'get' in value && typeof value.get === 'function';
}

export interface GtplRepeatState<Node> {
  readonly items: readonly GtplRepeatItem<Node>[];
  readonly empty?: Node;
}

export interface GtplRenderHost<Node> {
  destroy(node: Node): void;
  setProperty?(node: Node, property: string, value: unknown): void;
  /** Applies component host layout, class and style attributes to its single native root node. */
  setHostAttributes?(node: Node, attributes: Readonly<Record<string, unknown>>): void;
  listen?(node: Node, event: string, handler: (...args: unknown[]) => unknown): () => void;
  onDestroy?(node: Node, callback: () => void): void;
  element(name: string, attributes: Readonly<Record<string, unknown>>, children: Node | undefined): Node;
  text(value: string | GtplBinding<string>): Node;
  fragment(children: readonly Node[]): Node;
  repeat(state: GtplBinding<GtplRepeatState<Node>>): Node;
  /**
   * Optional virtualized list for `@for (...; virtual)`: creates rows with `render()` only
   * while they are visible and destroys them when they scroll away. Hosts without it use `repeat`.
   */
  virtualRepeat?(state: GtplBinding<GtplRepeatState<Node>>): Node;
  conditional<T>(condition: GtplBinding<T>, render: (value: T) => Node, fallback: () => Node): Node;
  switch(value: GtplBinding<unknown>, cases: readonly GtplSwitchCase<Node>[], renderDefault?: (() => Node) | undefined): Node;
}

export interface GtplRenderView<Node> {
  readonly node: Node;
  /** Template reference variables (`#name`) of the view. */
  readonly refs: TemplateRefs;
  dispose(): void;
}

export type GtplRenderFunction<Context, Node> = (context: Context, runtime: GtplRenderRuntime<Node>) => Node;

export interface GtplSwitchCase<Node> {
  readonly values: readonly unknown[];
  readonly render: () => Node;
}

/** Runtime surface targeted by JavaScript emitted by emitGtplTemplate. */
export interface GtplRenderRuntime<Node> {
  pipe(name: string, value: unknown, ...args: unknown[]): unknown;
  pipe(site: object, siteId: string | number, name: string, value: unknown, ...args: unknown[]): unknown;
  bind<T>(get: () => T): GtplBinding<T>;
  element(name: string, attributes: Readonly<Record<string, unknown>>, children: Node | undefined): Node;
  setRouter(router: Router<Node>): void;
  text(value: string | GtplBinding<string>): Node;
  fragment(children: readonly Node[]): Node;
  /** `<ng-content />`: the children written inside the component's element, or nothing. */
  content(): Node;
  if<T>(condition: T | GtplBinding<T>, render: (value: T) => Node, fallback?: () => Node): Node;
  for<T>(
    collection: Iterable<T> | GtplBinding<Iterable<T> | null | undefined> | null | undefined,
    renderItem: (item: T, index: number, count: number, registerUpdate: (update: (item: T, index: number, count: number) => void) => void) => Node,
    trackBy: (item: T, index: number, count: number) => unknown,
    renderEmpty: () => Node,
    options?: GtplForOptions,
  ): Node;
  switch(
    value: unknown | GtplBinding<unknown>,
    cases: readonly GtplSwitchCase<Node>[],
    renderDefault?: (() => Node) | undefined,
  ): Node;
  /** `@defer`: renders the placeholder, then the content once the trigger fires. */
  defer(trigger: GtplDeferTrigger, render: () => Node, placeholder?: () => Node): Node;
}

export interface GtplForOptions {
  /** Create only the visible rows, when the renderer supports it (GTK). */
  readonly virtual?: boolean;
}

/** When a `@defer` block creates its content. `idle` (the default) waits for the next turn of the main loop. */
export interface GtplDeferTrigger {
  readonly idle?: boolean;
  readonly immediate?: boolean;
  /** Milliseconds to wait. */
  readonly timer?: number;
  /** Renders once this becomes truthy; later changes are ignored, as in Angular. */
  readonly when?: GtplBinding<unknown>;
}

/**
 * Creates the renderer-independent runtime used by generated GTPL functions.
 * A platform host owns native widget creation and keyed-list reconciliation.
 */
export function createGtplRenderRuntime<Node>(
  host: GtplRenderHost<Node>,
  pipes: PipeRegistry = new PipeRegistry(),
  directives: DirectiveRegistry<Node> = new DirectiveRegistry<Node>(),
  injector: Injector = new Injector(),
  components: ComponentRegistry<Node> = new ComponentRegistry<Node>(),
  createdNodes?: Node[],
  onNodeCreated?: (node: Node) => void,
  refs: TemplateRefs = new TemplateRefs(),
  content?: () => Node,
): GtplRenderRuntime<Node> {
  const track = (node: Node): Node => {
    createdNodes?.push(node);
    onNodeCreated?.(node);
    return node;
  };
  let router: Router<Node> | undefined;
  const attachRouterLink = (node: Node, value: unknown): void => {
    if (value === undefined || value === null) return;
    if (!router || !host.listen || !host.onDestroy) {
      throw new Error('The renderer host and RouterOutlet are required for routerLink.');
    }
    const getUrl = (): unknown => isGtplBinding(value) ? value.get() : value;
    const initialUrl = getUrl();
    if (initialUrl !== null && typeof initialUrl !== 'string') {
      throw new TypeError('GTPL routerLink must resolve to a URL string or null.');
    }
    const disconnect = host.listen(node, 'clicked', () => {
      const url = getUrl();
      if (url !== null && typeof url !== 'string') {
        throw new TypeError('GTPL routerLink must resolve to a URL string or null.');
      }
      if (url !== null) router!.navigate(url);
    });
    host.onDestroy(node, disconnect);
  };
  const activeContexts: Signal<number>[] = [];
  const captureContexts = (): Signal<number>[] => [...activeContexts];
  const withContexts = <T>(contexts: readonly Signal<number>[], callback: () => T): T => {
    activeContexts.push(...contexts);
    try { return callback(); }
    finally { activeContexts.length -= contexts.length; }
  };
  /** Builds a branch or a row. Untracked: a signal read meanwhile (by a `[ref]`, by a child component) must not build it again. */
  const build = <T>(contexts: readonly Signal<number>[], render: () => T): T => untracked(() => withContexts(contexts, render));
  const bind = <T>(get: () => T): GtplBinding<T> => {
    const contexts = captureContexts();
    return {
      kind: 'binding',
      get: () => withContexts(contexts, () => {
        for (const context of contexts) context.get();
        return get();
      }),
    };
  };
  const pipe = (nameOrSite: string | object, valueOrSiteId: unknown, ...args: unknown[]): unknown => {
    if (typeof nameOrSite === 'string') return pipes.transform(nameOrSite, valueOrSiteId, ...args);
    if ((typeof valueOrSiteId !== 'number' && typeof valueOrSiteId !== 'string') || typeof args[0] !== 'string') {
      throw new TypeError('Invalid GTPL pipe expression site.');
    }
    return pipes.transformAt(nameOrSite, valueOrSiteId as string | number, args[0], args[1], ...args.slice(2));
  };
  const createElement = (
    name: string,
    rawAttributes: Readonly<Record<string, unknown>>,
    children: Node | undefined,
    onRef?: (value: unknown, node: Node) => void,
  ): Node => {
    const attributes = batchHandlers(rawAttributes);
      const linkValue = attributes.routerLink;
      const elementAttributes = Object.hasOwn(attributes, 'routerLink')
        ? Object.fromEntries(Object.entries(attributes).filter(([key]) => key !== 'routerLink'))
        : attributes;
      const component = components.match(name, elementAttributes);
      if (component) {
        const ref = mountComponent(component, injector, host, elementAttributes, children);
        const hostAttributes = Object.fromEntries(Object.entries(elementAttributes).filter(([name]) =>
          ((name === 'grow' || name === 'slot') && !component.inputs?.some(input => input.publicName === name))
          || name === 'class' || name === 'className' || name === 'classBinding' || name.startsWith('class.')
          || name === 'style' || name === 'styleBinding' || name.startsWith('style.')));
        try {
          if (Object.keys(hostAttributes).length > 0) {
            if (!host.setHostAttributes) throw new Error('The renderer host does not support component host attributes.');
            host.setHostAttributes(ref.view.node, hostAttributes);
          }
        } catch (error) {
          ref.destroy();
          throw error;
        }
        for (const [output, emitter] of Object.entries(ref.outputs)) {
          const handler = elementAttributes[output];
          if (typeof handler === 'function') {
            const subscription = emitter.subscribe(handler as (value: unknown) => void);
            ref.onDestroy(() => subscription.unsubscribe());
          }
        }
        if (!host.onDestroy) {
          ref.destroy();
          throw new Error('The renderer host does not support component lifecycle cleanup.');
        }
        host.onDestroy(ref.view.node, () => ref.destroy());
        try {
          attachRouterLink(ref.view.node, linkValue);
        } catch (error) {
          ref.destroy();
          throw error;
        }
        onRef?.(ref.instance, ref.view.node);
        return track(ref.view.node);
      }
      const node = host.element(name, elementAttributes, children);
      try {
        attachRouterLink(node, linkValue);
      } catch (error) {
        host.destroy(node);
        throw error;
      }
      const matches = directives.match(name, elementAttributes);
      if (matches.length === 0) {
        onRef?.(node, node);
        return track(node);
      }
      if (!host.setProperty || !host.listen || !host.onDestroy) {
        host.destroy(node);
        throw new Error('The renderer host does not support directive host bindings and listeners.');
      }
      try {
        for (const match of matches) {
          const ref = mountDirective(match.definition, injector, {
          setProperty: host.setProperty.bind(host),
          listen: host.listen.bind(host),
          }, node, match.inputs);
          for (const [output, emitter] of Object.entries(ref.outputs)) {
            const handler = attributes[output];
            if (typeof handler === 'function') {
              const subscription = emitter.subscribe(handler as (value: unknown) => void);
              ref.onDestroy(() => subscription.unsubscribe());
            }
          }
          host.onDestroy(node, () => ref.destroy());
        }
      } catch (error) {
        host.destroy(node);
        throw error;
      }
      onRef?.(node, node);
      return track(node);
  };
  return {
    pipe,
    bind,
    setRouter: (value) => { router = value; },
    element: (name, rawAttributes, children) => {
      const refNames = referenceNames(rawAttributes);
      if (refNames.length === 0) return createElement(name, rawAttributes, children);
      const attributes = Object.fromEntries(Object.entries(rawAttributes).filter(([key]) => !key.startsWith('#')));
      return createElement(name, attributes, children, (value, node) => {
        for (const refName of refNames) {
          const remove = refs.add(refName, value);
          host.onDestroy?.(node, remove);
        }
      });
    },
    text: (value) => track(host.text(value)),
    fragment: (children) => track(host.fragment(children)),
    // Projected content belongs to the template that wrote it, which already tracks it.
    content: () => content?.() ?? track(host.fragment([])),
    if: (condition, render, fallback) => {
      const contexts = captureContexts();
      const renderBranch = (value: unknown): Node => build(contexts, () => render(value as never));
      const renderFallback = (): Node => build(contexts, () => fallback?.() ?? track(host.fragment([])));
      if (!isGtplBinding(condition)) return condition ? renderBranch(condition) : renderFallback();
      // Re-render only when the branch changes: `@if (count() > 0)` keeps its widgets while
      // count goes from 1 to 2. With `as alias`, the branch also re-renders for a new value.
      const selected = memo(() => {
        const value = condition.get();
        return render.length === 0 ? Boolean(value) : value;
      });
      const selectedBinding: GtplBinding<unknown> = { kind: 'binding', get: selected };
      return track(host.conditional(
        selectedBinding,
        renderBranch,
        renderFallback,
      ));
    },
    for: (collection, renderItem, trackBy, renderEmpty, options) => {
      const contexts = captureContexts();
      const getCollection = isGtplBinding(collection) ? collection.get : () => collection;
      const repeat = options?.virtual && host.virtualRepeat ? host.virtualRepeat.bind(host) : host.repeat.bind(host);
      return track(repeat(bind(() => {
        const values = Array.from(withContexts(contexts, getCollection) ?? []);
        const count = values.length;
        const keys = new Set<unknown>();
        const entries = values.map((value, index) => {
          const key = withContexts(contexts, () => trackBy(value, index, count));
          if (keys.has(key)) throw new Error('Duplicate GTPL @for track key.');
          keys.add(key);
          return { key, value, index };
        });
        if (entries.length === 0) return { items: [], empty: withContexts(contexts, renderEmpty) };
        return {
          items: entries.map(({ key, value, index }) => {
            let rowRevision: Signal<number> | undefined;
            let updateRow: ((item: unknown, index: number, count: number) => void) | undefined;
            let currentValue: unknown = value;
            let currentIndex = index;
            let currentCount = count;
            return {
              key,
              index,
              value,
              render: () => build(contexts, () => {
                const revision = signal(0);
                rowRevision = revision;
                activeContexts.push(revision);
                try {
                  return renderItem(value, index, count, (update) => { updateRow = update as (item: unknown, index: number, count: number) => void; });
                } finally {
                  activeContexts.pop();
                }
              }),
              update: (nextValue: unknown, nextIndex: number, nextCount: number) => {
                if (!rowRevision || (Object.is(currentValue, nextValue)
                  && currentIndex === nextIndex && currentCount === nextCount)) return;
                currentValue = nextValue;
                currentIndex = nextIndex;
                currentCount = nextCount;
                withContexts([...contexts, rowRevision], () => {
                  updateRow?.(currentValue, currentIndex, currentCount);
                  rowRevision!.update((revision) => revision + 1);
                });
              },
            };
          }),
        };
      })));
    },
    defer: (trigger, render, placeholder) => {
      const contexts = captureContexts();
      const renderContent = (): Node => withContexts(contexts, render);
      const renderPlaceholder = (): Node => withContexts(contexts, () => placeholder?.() ?? track(host.fragment([])));
      const schedule = globalThis.setTimeout as ((callback: () => void, milliseconds: number) => unknown) | undefined;
      if (trigger.immediate || (!trigger.when && !schedule)) return renderContent();
      const ready = signal(false);
      const node = track(host.conditional({ kind: 'binding', get: ready }, renderContent, renderPlaceholder));
      let cancel: (() => void) | undefined;
      if (trigger.when) {
        const condition = trigger.when;
        let fired = false;
        // One-time trigger: once fired, the effect reads nothing more and is released.
        cancel = effect(() => {
          if (fired || !condition.get()) return;
          fired = true;
          untracked(() => ready.set(true));
        });
      } else {
        const handle = schedule!(() => ready.set(true), trigger.timer ?? 0);
        cancel = () => (globalThis.clearTimeout as ((handle: unknown) => void) | undefined)?.(handle);
      }
      host.onDestroy?.(node, cancel);
      return node;
    },
    switch: (value, cases, renderDefault) => {
      const contexts = captureContexts();
      const scopedCases = cases.map((branch) => ({
        values: branch.values,
        render: () => build(contexts, branch.render),
      }));
      const scopedDefault = renderDefault ? () => build(contexts, renderDefault) : undefined;
      const render = (current: unknown): Node => {
        for (const branch of scopedCases) {
          if (branch.values.some((candidate) => Object.is(candidate, current))) return branch.render();
        }
        return scopedDefault?.() ?? track(host.fragment([]));
      };
      if (!isGtplBinding(value)) return render(value);
      // The host sees the index of the selected case: a new value that selects the same case
      // keeps the rendered widgets instead of rebuilding them.
      const selectedCase = memo(() => {
        const current = value.get();
        return scopedCases.findIndex((branch) => branch.values.some((candidate) => Object.is(candidate, current)));
      });
      const indexedCases = scopedCases.map((branch, index) => ({ values: [index], render: branch.render }));
      return track(host.switch({ kind: 'binding', get: selectedCase }, indexedCases, scopedDefault));
    },
  };
}

function referenceNames(attributes: Readonly<Record<string, unknown>>): string[] {
  const names: string[] = [];
  for (const key in attributes) if (key.startsWith('#')) names.push(key.slice(1));
  return names;
}

/**
 * Event handlers run inside `batch`: a handler that writes several signals updates each
 * binding once, after it returns, as Angular runs change detection after an event.
 */
function batchHandlers(attributes: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  let result: Record<string, unknown> | undefined;
  for (const key in attributes) {
    const value = attributes[key];
    if (typeof value !== 'function' || isBatched(value)) continue;
    result ??= { ...attributes };
    const handler = value as (...args: unknown[]) => unknown;
    const wrapped = function batchedHandler(this: unknown, ...args: unknown[]) {
      return batch(() => handler.apply(this, args));
    };
    batchedHandlers.add(wrapped);
    result[key] = wrapped;
  }
  return result ?? attributes;
}

const batchedHandlers = new WeakSet<object>();
function isBatched(value: object): boolean {
  // Signals passed as values keep their identity and API.
  return batchedHandlers.has(value) || isSignal(value);
}

/** Renders a generated template and returns an idempotently disposable view. */
export function mountGtplTemplate<Context, Node>(
  context: Context,
  render: GtplRenderFunction<Context, Node>,
  host: GtplRenderHost<Node>,
  pipes?: PipeRegistry,
  directives?: DirectiveRegistry<Node>,
  injector?: Injector,
  components?: ComponentRegistry<Node>,
  content?: Node,
): GtplRenderView<Node> {
  const ownedInjector = injector ?? new Injector();
  const refs = new TemplateRefs();
  let createdNodes: Node[] | undefined = [];
  let node: Node;
  let contentPlaced = false;
  try {
    node = render(context, createGtplRenderRuntime(
      host, pipes, directives, ownedInjector, components, undefined,
      (created) => createdNodes?.push(created),
      refs,
      content === undefined ? undefined : () => { contentPlaced = true; return content; },
    ));
    if (content !== undefined && !contentPlaced) {
      throw new Error(`${(context as object).constructor.name} was given children, but its template has no <ng-content />.`);
    }
  } catch (error) {
    const failedNodes = createdNodes ?? [];
    createdNodes = undefined;
    for (const created of failedNodes) {
      try { host.destroy(created); } catch { /* Preserve the render failure. */ }
    }
    if (!injector) {
      try { ownedInjector.destroy(); } catch { /* Preserve the render failure. */ }
    }
    throw error;
  }
  // Only initial rendering needs rollback tracking; dynamic updates are host-owned.
  createdNodes = undefined;
  const resources = new ResourceScope();
  if (!injector) resources.add(() => ownedInjector.destroy());
  resources.add(() => host.destroy(node));
  return { node, refs, dispose: () => resources.dispose() };
}
