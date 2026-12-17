import { computed, effect, signal, untracked, type ComputedSignal, type ReadonlySignal, type Signal } from './signal.js';

/**
 * Asynchronous data as signals, as Angular's `resource()`. The loader runs again whenever a
 * signal read by `params` changes; a stale response is ignored, and the previous request is
 * aborted when the platform provides `AbortController`.
 */

export type ResourceStatus = 'idle' | 'loading' | 'reloading' | 'resolved' | 'error' | 'local';

export interface ResourceLoaderParams<P> {
  readonly params: P;
  /** Aborted when a newer request starts or the resource is destroyed (absent without AbortController). */
  readonly abortSignal: AbortSignal | undefined;
  readonly previous: { readonly status: ResourceStatus };
}

export interface ResourceOptions<T, P> {
  /** Signals read here are the request parameters. Returning `undefined` leaves the resource idle. */
  readonly params?: () => P | undefined;
  readonly loader: (request: ResourceLoaderParams<P>) => Promise<T>;
  readonly defaultValue?: T;
}

export interface ResourceRef<T> {
  /** The last loaded value, or a value written with `set()`. Writable, like Angular's. */
  readonly value: Signal<T>;
  readonly status: ReadonlySignal<ResourceStatus>;
  readonly error: ReadonlySignal<unknown>;
  readonly isLoading: ComputedSignal<boolean>;
  hasValue(): boolean;
  /** Runs the loader again with the current parameters. */
  reload(): void;
  set(value: T): void;
  update(updater: (value: T) => T): void;
  /** Stops reacting to parameters and aborts the pending request. GEF calls it with the component. */
  destroy(): void;
}

const RESOURCE = Symbol('gef.resource');

export function resource<T, P = unknown>(options: ResourceOptions<T, P>): ResourceRef<T | undefined> {
  const value = signal<T | undefined>(options.defaultValue);
  const status = signal<ResourceStatus>('idle');
  const error = signal<unknown>(undefined);
  const reloads = signal(0);
  let request = 0;
  let controller: AbortController | undefined;
  let destroyed = false;

  const stop = effect(() => {
    reloads();
    const params = options.params ? options.params() : (undefined as P);
    untracked(() => {
      controller?.abort();
      controller = typeof AbortController === 'function' ? new AbortController() : undefined;
      if (options.params && params === undefined) {
        request++;
        status.set('idle');
        return;
      }
      const current = ++request;
      const previous = { status: status() };
      status.set(previous.status === 'resolved' || previous.status === 'local' ? 'reloading' : 'loading');
      let promise: Promise<T>;
      try {
        promise = options.loader({ params: params as P, abortSignal: controller?.signal, previous });
      } catch (caught) {
        promise = Promise.reject(caught);
      }
      promise.then((loaded) => {
        if (destroyed || current !== request) return;
        error.set(undefined);
        value.set(loaded);
        status.set('resolved');
      }, (caught: unknown) => {
        if (destroyed || current !== request) return;
        error.set(caught);
        status.set('error');
      });
    });
  });

  const ref: ResourceRef<T | undefined> = {
    value,
    status: status.asReadonly(),
    error: error.asReadonly(),
    isLoading: computed(() => status() === 'loading' || status() === 'reloading'),
    hasValue: () => value() !== undefined,
    reload: () => reloads.update((count) => count + 1),
    set: (next) => {
      request++;
      controller?.abort();
      value.set(next);
      status.set('local');
    },
    update: (updater) => ref.set(updater(untracked(value))),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      stop();
      controller?.abort();
    },
  };
  Object.defineProperty(ref, RESOURCE, { value: true });
  return ref;
}

/** True for a resource created by `resource()`. */
export function isResource(value: unknown): value is ResourceRef<unknown> {
  return typeof value === 'object' && value !== null && RESOURCE in value;
}
