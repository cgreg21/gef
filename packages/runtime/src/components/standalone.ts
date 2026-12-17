import { getComponentMetadata, getDirectiveMetadata, getPipeMetadata, type ComponentMetadata } from '../../../shared/src/components/metadata.js';
import { createInjectable, type Provider, type Token } from '../di/injector.js';
import { DirectiveRegistry } from '../directives/directive-registry.js';
import { PipeRegistry, type RuntimePipe } from '../pipes/pipe-registry.js';
import type { GtplRenderFunction } from '../rendering/gtpl-runtime.js';
import { ComponentRegistry } from './component-registry.js';

/** Template compilation scope of a standalone component, built from its `imports`. */
export interface StandaloneScope<Node> {
  readonly components: ComponentRegistry<Node>;
  readonly directives: DirectiveRegistry<Node>;
  readonly pipes: PipeRegistry;
}

/** Registries shared by every component of an application (for example GEF UI registries). */
export interface StandaloneScopeFallback<Node> {
  readonly components?: ComponentRegistry<Node>;
  readonly directives?: DirectiveRegistry<Node>;
  readonly pipes?: PipeRegistry;
}

/**
 * Returns the render function emitted for a component by the GEF AOT compiler.
 * Like Angular's `ɵcmp.template`, it is produced by `gef build` from `template` or `templateUrl`.
 */
export function getCompiledRender<Instance, Node>(type: Function, metadata = getComponentMetadata(type)): GtplRenderFunction<Instance, Node> {
  if (!metadata) throw new TypeError(`Class "${type.name}" has no @Component metadata.`);
  if (typeof metadata.render !== 'function') {
    throw new TypeError(`Component "${metadata.selector}" has no compiled template. Build the project with "gef build" (AOT), or pass a render function explicitly.`);
  }
  return metadata.render as GtplRenderFunction<Instance, Node>;
}

/**
 * Builds the registries used by a component template from its `imports` list.
 * Imported components get their own scope, so each template only sees what it imports,
 * plus the optional application-wide fallback registries.
 */
export function createStandaloneScope<Node>(type: Function, fallback: StandaloneScopeFallback<Node> = {}): StandaloneScope<Node> {
  return scopeFor(type, fallback, new Map());
}

function scopeFor<Node>(type: Function, fallback: StandaloneScopeFallback<Node>, cache: Map<Function, StandaloneScope<Node>>): StandaloneScope<Node> {
  const cached = cache.get(type);
  if (cached) return cached;
  const metadata = getComponentMetadata(type);
  if (!metadata) throw new TypeError(`Class "${type.name}" has no @Component metadata.`);
  const scope: StandaloneScope<Node> = {
    components: new ComponentRegistry<Node>(fallback.components),
    directives: new DirectiveRegistry<Node>(fallback.directives),
    pipes: new PipeRegistry(fallback.pipes),
  };
  cache.set(type, scope);
  for (const item of flattenImports(metadata)) {
    const component = getComponentMetadata(item);
    if (component) {
      // A component without an AOT template (for example a GEF UI component rendered natively)
      // may be provided by the platform registry: importing it only documents the dependency.
      if (typeof component.render !== 'function' && fallback.components?.match(component.selector, {})) continue;
      const child = scopeFor(item, fallback, cache);
      scope.components.registerMetadata(component, {
        providers: component.providers as readonly Provider[],
        create: (injector) => createInjectable(item as new (...args: any[]) => object, injector, component.deps as readonly Token[]),
        render: getCompiledRender(item, component),
        components: child.components,
        directives: child.directives,
        pipes: child.pipes,
      });
      continue;
    }
    if (getDirectiveMetadata(item)) {
      scope.directives.registerType(item, { create: (injector) => createInjectable(item as new (...args: any[]) => object, injector) });
      continue;
    }
    if (getPipeMetadata(item)) {
      scope.pipes.registerType(item, () => new (item as new () => RuntimePipe)());
      continue;
    }
    throw new TypeError(`Component "${metadata.selector}" imports "${item.name}", which is not a @Component, @Directive or @Pipe.`);
  }
  return scope;
}

function flattenImports(metadata: ComponentMetadata): Function[] {
  const result: Function[] = [];
  const visit = (items: readonly unknown[]): void => {
    for (const item of items) {
      if (Array.isArray(item)) visit(item);
      else if (typeof item === 'function' && !result.includes(item)) result.push(item);
      else if (typeof item !== 'function') throw new TypeError(`Component "${metadata.selector}" has an invalid import.`);
    }
  };
  visit(metadata.imports);
  return result;
}
