import { signal, type Signal } from '../reactivity/signal.js';

/**
 * Template reference variables (`#name`) of one rendered view, as signals: a reference
 * inside `@if` or `@for` appears and disappears with its block.
 */
export class TemplateRefs {
  readonly #entries = new Map<string, Signal<readonly unknown[]>>();

  /** All values currently registered under a name, in creation order. */
  get(name: string): Signal<readonly unknown[]> {
    let entry = this.#entries.get(name);
    if (!entry) {
      entry = signal<readonly unknown[]>([]);
      this.#entries.set(name, entry);
    }
    return entry;
  }

  /** The first value of every name that has one. */
  first(): Record<string, unknown> {
    return Object.fromEntries([...this.#entries].flatMap(([name, entry]) => entry().length ? [[name, entry()[0]]] : []));
  }

  /** Registers a value and returns a function that removes it. */
  add(name: string, value: unknown): () => void {
    const entry = this.get(name);
    entry.update((values) => [...values, value]);
    let registered = true;
    return () => {
      if (!registered) return;
      registered = false;
      entry.update((values) => values.filter((item) => item !== value));
    };
  }
}
