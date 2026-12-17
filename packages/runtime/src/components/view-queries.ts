import { computed, signal, type ComputedSignal } from '../reactivity/signal.js';
import type { TemplateRefs } from '../rendering/template-refs.js';

/**
 * Signal queries on a component's own template, as Angular's `viewChild()` and
 * `viewChildren()`. A query names a template reference variable (`#name`); its value is the
 * native widget, or the component instance for a component element. It is undefined (or
 * empty) until the view is created, and follows `@if` and `@for` blocks afterwards.
 */

const QUERY = Symbol('gef.viewQuery');

interface QueryState {
  readonly name: string;
  readonly required: boolean;
  connect(values: () => readonly unknown[]): void;
}

function createQuery<T>(name: string, multiple: boolean, required: boolean): ComputedSignal<T> {
  const source = signal<() => readonly unknown[]>(() => []);
  let connected = false;
  const query = computed(() => {
    const values = source()();
    if (multiple) return values as T;
    if (required && values.length === 0) {
      throw new Error(connected
        ? `Required view query "${name}" matched no element.`
        : `Required view query "${name}" was read before the view was created.`);
    }
    return values[0] as T;
  });
  const state: QueryState = {
    name,
    required,
    connect: (values) => {
      connected = true;
      source.set(values);
    },
  };
  Object.defineProperty(query, QUERY, { value: state });
  return query;
}

export interface ViewChildFunction {
  <T = unknown>(name: string): ComputedSignal<T | undefined>;
  required<T = unknown>(name: string): ComputedSignal<T>;
}

/** The first element of the template marked `#name`: `readonly search = viewChild<Gtk.Entry>('search')`. */
export const viewChild: ViewChildFunction = Object.assign(
  <T>(name: string) => createQuery<T | undefined>(name, false, false),
  { required: <T>(name: string) => createQuery<T>(name, false, true) },
) as ViewChildFunction;

/** Every element of the template marked `#name`, for example rows rendered by `@for`. */
export function viewChildren<T = unknown>(name: string): ComputedSignal<readonly T[]> {
  return createQuery<readonly T[]>(name, true, false);
}

/** Connects the view queries of an instance to the references of its rendered view. */
export function connectViewQueries(instance: object, refs: TemplateRefs): void {
  for (const member of Object.keys(instance)) {
    const value = (instance as Record<string, unknown>)[member];
    if (typeof value !== 'function' || !(QUERY in value)) continue;
    const state = value[QUERY] as QueryState;
    const values = refs.get(state.name);
    state.connect(() => values());
  }
}
