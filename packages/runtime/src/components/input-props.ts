import type { ReadonlySignal } from '../reactivity/signal.js';

/** The plain values of a component's signal inputs: `input('')` is written as `''`. */
export type InputValues<T> = { [K in keyof T]: T[K] extends ReadonlySignal<infer V> ? V : T[K] };

/** Optional plain values of a component's signal inputs, as accepted by its factory functions. */
export type InputProps<T> = Partial<InputValues<T>>;
