/**
 * Fine-grained reactivity aligned on Angular signals.
 *
 * - Signals are callable getters (`count()`), and keep `get()` for compatibility.
 * - `computed` is lazy, memoized and glitch-free: it only recomputes when read after one of
 *   its dependencies changed, and an unobserved computed holds no subscription (no leak).
 * - `effect` runs immediately, then once per change batch, after every computed is settled.
 *   It does not run again when a computed it reads recomputes to an equal value.
 * - `batch` groups several writes into a single update pass; `untracked` reads without
 *   creating a dependency.
 *
 * Memory: subscriber sets, listener sets and cleanup lists are only allocated when used,
 * and dependencies are stored in flat arrays, because most UI signals have one reader.
 */

export type SignalListener<T> = (value: T, previous: T) => void;
export type ValueEqualityFn<T> = (left: T, right: T) => boolean;

export interface SignalOptions<T> {
  /** Decides whether a new value differs from the current one. Defaults to `Object.is`. */
  readonly equal?: ValueEqualityFn<T>;
}

const SIGNAL = Symbol('gef.signal');
const NODE = Symbol('gef.node');

export interface ReadonlySignal<T> {
  (): T;
  get(): T;
  subscribe(listener: SignalListener<T>): () => void;
  readonly [SIGNAL]: unknown;
}

// ---------------------------------------------------------------------------
// Reactive graph
// ---------------------------------------------------------------------------

interface Consumer {
  /** Producers read during the latest run, and the version observed for each. */
  sources: Producer[];
  versions: number[];
  /** Live consumers keep a subscription on their sources. */
  readonly live: boolean;
  /** Identifies the current run, for duplicate-read detection. */
  run: number;
  /** Number of dependencies read so far in the current run. */
  cursor: number;
  /** Called when a source may have changed. */
  markDirty(): void;
}

const NO_PRODUCERS: Producer[] = [];
const NO_VERSIONS: number[] = [];

abstract class Producer {
  version = 0;
  /**
   * Subscribed consumers. Most signals in a UI have zero or one reader, so a single consumer
   * is stored directly and a Set is only allocated for the second one.
   */
  consumers: Consumer | Set<Consumer> | undefined = undefined;
  /** Last consumer run that tracked this producer, to skip duplicate reads cheaply. */
  trackedBy: Consumer | undefined = undefined;
  trackedRun = 0;

  /** Brings the value up to date (computed only). */
  refresh(): void { /* A writable signal is always current. */ }

  /** Starts observing sources: called when the first consumer subscribes. */
  protected becomeLive(): void { /* Nothing to observe for a writable signal. */ }
  /** Stops observing sources: called when the last consumer unsubscribes. */
  protected becomeIdle(): void { /* Nothing to release for a writable signal. */ }

  addConsumer(consumer: Consumer): void {
    const consumers = this.consumers;
    if (consumers === undefined) {
      this.consumers = consumer;
      this.becomeLive();
    } else if (consumers instanceof Set) {
      consumers.add(consumer);
    } else if (consumers !== consumer) {
      this.consumers = new Set([consumers, consumer]);
    }
  }

  removeConsumer(consumer: Consumer): void {
    const consumers = this.consumers;
    if (consumers === consumer) {
      this.consumers = undefined;
      this.becomeIdle();
    } else if (consumers instanceof Set && consumers.delete(consumer) && consumers.size === 1) {
      this.consumers = consumers.values().next().value as Consumer;
    }
  }

  notifyConsumers(): void {
    const consumers = this.consumers;
    if (consumers === undefined) return;
    if (consumers instanceof Set) {
      for (const consumer of [...consumers]) consumer.markDirty();
    } else {
      consumers.markDirty();
    }
  }

  /** Records this producer as a dependency of the consumer currently running. */
  track(): void {
    const consumer = activeConsumer;
    if (!consumer) return;
    if (this.trackedBy === consumer && this.trackedRun === consumer.run) return;
    this.trackedBy = consumer;
    this.trackedRun = consumer.run;
    const index = consumer.cursor++;
    const { sources, versions } = consumer;
    // Same dependency at the same position as in the previous run: update in place.
    if (index < sources.length && sources[index] === this) {
      versions[index] = this.version;
      return;
    }
    // The dependency list changed: continue in new arrays, keeping the matching prefix.
    if (index < sources.length || sources === NO_PRODUCERS) {
      consumer.sources = sources.slice(0, index);
      consumer.versions = versions.slice(0, index);
    }
    consumer.sources.push(this);
    consumer.versions.push(this.version);
    if (consumer.live) this.addConsumer(consumer);
  }
}

let activeConsumer: Consumer | undefined;
let batchDepth = 0;
let flushing = false;
let renderCallbacks: Array<() => void> = [];
let runCounter = 0;
/** Effects waiting for the end of the current batch, in notification order. */
let pendingEffects: EffectNode[] = [];

/** Runs a callback while collecting its dependencies for a consumer. */
function trackInto<T>(consumer: Consumer, callback: () => T): T {
  // Dependencies usually stay the same from one run to the next: the arrays are reused in
  // place and only copied when the list changes (see Producer.track).
  const previousSources = consumer.sources;
  consumer.cursor = 0;
  consumer.run = ++runCounter;
  const previousConsumer = activeConsumer;
  activeConsumer = consumer;
  try {
    return callback();
  } finally {
    activeConsumer = previousConsumer;
    const count = consumer.cursor;
    if (consumer.sources === previousSources) {
      // Same prefix: drop dependencies that were not read this time.
      if (count < previousSources.length) {
        consumer.sources = count === 0 ? NO_PRODUCERS : previousSources.slice(0, count);
        consumer.versions = count === 0 ? NO_VERSIONS : consumer.versions.slice(0, count);
        if (consumer.live) releaseUnused(consumer, previousSources);
      }
    } else {
      // A fresh array reserves room for 17 entries on its first push: keep only what is
      // used, since bindings usually read one or two signals and live as long as the view.
      if (count < 8) {
        consumer.sources = consumer.sources.slice();
        consumer.versions = consumer.versions.slice();
      }
      // Unsubscribe only from sources no longer read: a computed still used stays live.
      if (consumer.live && previousSources.length > 0) releaseUnused(consumer, previousSources);
    }
  }
}

function releaseUnused(consumer: Consumer, previous: readonly Producer[]): void {
  const current = consumer.sources;
  if (current.length <= 8) {
    for (const source of previous) if (!current.includes(source)) source.removeConsumer(consumer);
    return;
  }
  const kept = new Set(current);
  for (const source of previous) if (!kept.has(source)) source.removeConsumer(consumer);
}

/** True when a source changed since the consumer last read it. */
function sourcesChanged(consumer: Consumer): boolean {
  const { sources, versions } = consumer;
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index]!;
    source.refresh();
    if (source.version !== versions[index]) return true;
  }
  return false;
}

/** Guards against an effect that keeps invalidating itself, like Angular's NG0103. */
const MAX_EFFECT_RUNS_PER_FLUSH = 100_000;

function flushEffects(): void {
  if (flushing || batchDepth > 0 || (pendingEffects.length === 0 && renderCallbacks.length === 0)) return;
  flushing = true;
  let firstError: unknown;
  let hasError = false;
  try {
    // Effects queued while flushing are appended and handled by the same loop.
    for (let index = 0; index < pendingEffects.length; index++) {
      if (index >= MAX_EFFECT_RUNS_PER_FLUSH) {
        for (const pending of pendingEffects) pending.queued = false;
        throw new Error(`More than ${MAX_EFFECT_RUNS_PER_FLUSH} effect runs in one update: an effect probably writes a signal it depends on (infinite loop).`);
      }
      const next = pendingEffects[index]!;
      next.queued = false;
      try {
        next.runIfDirty();
      } catch (error) {
        if (!hasError) { firstError = error; hasError = true; }
      }
    }
  } finally {
    pendingEffects = [];
    flushing = false;
  }
  const callbacks = renderCallbacks;
  renderCallbacks = [];
  for (const callback of callbacks) {
    try {
      callback();
    } catch (error) {
      if (!hasError) { firstError = error; hasError = true; }
    }
  }
  if (hasError) throw firstError;
}

/**
 * Runs `callback` once the view shows the present signal values: at once, or at the end of the current `batch` (the
 * event handlers of a template are batched). For what needs the updated widgets, such as giving the focus to one.
 */
export function afterNextRender(callback: () => void): void {
  renderCallbacks.push(callback);
  flushEffects();
}

/**
 * Runs `callback` and applies the resulting signal changes in a single pass: effects and
 * template bindings run once, after every write, instead of once per write.
 */
export function batch<T>(callback: () => T): T {
  batchDepth++;
  try {
    return callback();
  } finally {
    batchDepth--;
    flushEffects();
  }
}

/** Reads signals without making the running effect or computed depend on them. */
export function untracked<T>(callback: () => T): T {
  const previousConsumer = activeConsumer;
  activeConsumer = undefined;
  try {
    return callback();
  } finally {
    activeConsumer = previousConsumer;
  }
}

/** True for any GEF signal (writable, computed, readonly view or signal input). */
export function isSignal(value: unknown): value is ReadonlySignal<unknown> {
  return typeof value === 'function' && SIGNAL in value;
}

// ---------------------------------------------------------------------------
// Callable signal objects
// ---------------------------------------------------------------------------

/** Turns a node into a callable object that inherits from `prototype`. */
function callable<T extends object>(node: { read(): unknown }, prototype: object): T {
  const fn = function signalGetter() { return node.read(); };
  Object.setPrototypeOf(fn, prototype);
  (fn as unknown as { [NODE]: object })[NODE] = node;
  return fn as unknown as T;
}

function subscribeTo<T>(read: () => T, listener: SignalListener<T>): () => void {
  let initialized = false;
  let previous!: T;
  return effect(() => {
    const value = read();
    if (initialized && !Object.is(value, previous)) {
      const old = previous;
      previous = value;
      untracked(() => listener(value, old));
      return;
    }
    initialized = true;
    previous = value;
  });
}

class SignalNode<T> extends Producer {
  listeners: Set<SignalListener<T>> | undefined = undefined;

  constructor(public value: T, readonly equal: ValueEqualityFn<T>) {
    super();
  }

  read(): T {
    this.track();
    return this.value;
  }

  write(value: T): void {
    if (activeConsumer instanceof ComputedNode) {
      throw new Error('Writing to a signal inside computed() is not allowed.');
    }
    if (this.equal(this.value, value)) return;
    const previous = this.value;
    this.value = value;
    this.version++;
    if (!this.listeners && !this.consumers) return;

    batchDepth++;
    let firstError: unknown;
    let hasError = false;
    try {
      if (this.listeners) {
        for (const listener of this.listeners.size === 1 ? this.listeners : [...this.listeners]) {
          try {
            listener(value, previous);
          } catch (error) {
            if (!hasError) { firstError = error; hasError = true; }
          }
        }
      }
      this.notifyConsumers();
    } finally {
      batchDepth--;
    }
    try {
      flushEffects();
    } catch (error) {
      if (!hasError) { firstError = error; hasError = true; }
    }
    if (hasError) throw firstError;
  }

  addListener(listener: SignalListener<T>): () => void {
    const listeners = this.listeners ??= new Set();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.listeners === listeners) this.listeners = undefined;
    };
  }
}

function nodeOf<T>(signal: object): SignalNode<T> {
  const node = (signal as { [NODE]?: SignalNode<T> })[NODE];
  if (!node) throw new TypeError('Not a GEF signal.');
  return node;
}

/** A writable reactive value. Call it (`value()`) to read it, like an Angular signal. */
export interface Signal<T> extends ReadonlySignal<T> {
  (): T;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Signal<T> {
  declare readonly [SIGNAL]: unknown;

  constructor(value: T, options?: SignalOptions<T>) {
    const node = new SignalNode<T>(value, options?.equal ?? Object.is);
    return callable<Signal<T>>(node, new.target.prototype as object);
  }

  get(): T {
    return nodeOf<T>(this).read();
  }

  set(value: T): void {
    nodeOf<T>(this).write(value);
  }

  update(updater: (value: T) => T): void {
    const node = nodeOf<T>(this);
    node.write(updater(node.value));
  }

  /** Synchronous listener called with `(value, previous)` on every change. */
  subscribe(listener: SignalListener<T>): () => void {
    return nodeOf<T>(this).addListener(listener);
  }

  /** A read-only view of this signal, as Angular's `asReadonly()`. */
  asReadonly(): ReadonlySignal<T> {
    return callable<ReadonlySignalView<T>>(nodeOf<T>(this), ReadonlySignalView.prototype);
  }
}
Object.setPrototypeOf(Signal.prototype, Function.prototype);
Object.defineProperty(Signal.prototype, SIGNAL, { value: true });

interface ReadonlySignalView<T> extends ReadonlySignal<T> {
  (): T;
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ReadonlySignalView<T> {
  declare readonly [SIGNAL]: unknown;
  get(): T { return nodeOf<T>(this).read(); }
  subscribe(listener: SignalListener<T>): () => void { return nodeOf<T>(this).addListener(listener); }
}
Object.setPrototypeOf(ReadonlySignalView.prototype, Function.prototype);
Object.defineProperty(ReadonlySignalView.prototype, SIGNAL, { value: true });

/** Creates a writable signal. */
export function signal<T>(value: T, options?: SignalOptions<T>): Signal<T> {
  return new Signal(value, options);
}

// ---------------------------------------------------------------------------
// computed
// ---------------------------------------------------------------------------

const UNSET = Symbol('unset');

class ComputedNode<T> extends Producer implements Consumer {
  sources: Producer[] = NO_PRODUCERS;
  versions: number[] = NO_VERSIONS;
  run = 0;
  cursor = 0;
  value: T | typeof UNSET = UNSET;
  error: unknown = UNSET;
  dirty = true;
  computing = false;
  disposed = false;

  constructor(private readonly compute: () => T, private readonly equal: ValueEqualityFn<T>) {
    super();
  }

  get live(): boolean {
    return this.consumers !== undefined && !this.disposed;
  }

  markDirty(): void {
    if (this.dirty) return;
    this.dirty = true;
    this.notifyConsumers();
  }

  protected override becomeLive(): void {
    for (const source of this.sources) source.addConsumer(this);
    // Sources may have changed while nobody observed this computed.
    this.dirty = this.value === UNSET && this.error === UNSET ? true : sourcesChanged(this);
  }

  protected override becomeIdle(): void {
    for (const source of this.sources) source.removeConsumer(this);
  }

  override refresh(): void {
    if (this.disposed) return;
    if (this.computing) throw new Error('Detected a cycle in computed signals.');
    if (this.value !== UNSET || this.error !== UNSET) {
      if (this.live && !this.dirty) return;
      if (!sourcesChanged(this)) {
        this.dirty = false;
        return;
      }
    }
    this.computing = true;
    let next: T | typeof UNSET = UNSET;
    let error: unknown = UNSET;
    try {
      next = trackInto(this, this.compute);
    } catch (caught) {
      error = caught;
    } finally {
      this.computing = false;
      this.dirty = false;
    }
    if (error !== UNSET) {
      this.error = error;
      this.value = UNSET;
      this.version++;
      return;
    }
    const previous = this.value;
    this.error = UNSET;
    if (previous !== UNSET && this.equal(previous, next as T)) return;
    this.value = next;
    this.version++;
  }

  read(): T {
    this.refresh();
    this.track();
    if (this.error !== UNSET) throw this.error;
    return this.value as T;
  }

  dispose(): void {
    if (this.disposed) return;
    if (this.consumers) this.becomeIdle();
    this.disposed = true;
  }
}

/** A derived, read-only signal. Call it (`total()`) to read it. */
export interface ComputedSignal<T> extends ReadonlySignal<T> {
  (): T;
}

function computedNodeOf<T>(value: object): ComputedNode<T> {
  return (value as { [NODE]: ComputedNode<T> })[NODE];
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ComputedSignal<T> {
  declare readonly [SIGNAL]: unknown;

  get(): T {
    return computedNodeOf<T>(this).read();
  }

  subscribe(listener: SignalListener<T>): () => void {
    return subscribeTo(() => this.get(), listener);
  }

  /**
   * Freezes the current value and releases its dependencies. Optional: an unobserved
   * computed holds no subscription and is garbage collected like any object.
   */
  dispose(): void {
    computedNodeOf<T>(this).dispose();
  }
}
Object.setPrototypeOf(ComputedSignal.prototype, Function.prototype);
Object.defineProperty(ComputedSignal.prototype, SIGNAL, { value: true });

/**
 * @internal A memoized derived value as a plain getter, without the callable signal object:
 * used by the template runtime for every `@if` and `@switch`, where it saves memory per block.
 */
export function memo<T>(compute: () => T, equal: ValueEqualityFn<T> = Object.is): () => T {
  const node = new ComputedNode(compute, equal);
  return () => node.read();
}

/** Creates a lazily evaluated, memoized signal derived from other signals. */
export function computed<T>(compute: () => T, options?: SignalOptions<T>): ComputedSignal<T> {
  return callable<ComputedSignal<T>>(new ComputedNode(compute, options?.equal ?? Object.is), ComputedSignal.prototype);
}

// ---------------------------------------------------------------------------
// linkedSignal
// ---------------------------------------------------------------------------

/**
 * A writable signal reset from a source whenever that source changes, like Angular's
 * `linkedSignal`. Local writes are kept until the source changes again.
 */
export function linkedSignal<T>(source: () => T, options?: SignalOptions<T>): Signal<T>;
export function linkedSignal<S, T>(options: {
  source: () => S;
  computation: (source: S, previous: { source: S; value: T } | undefined) => T;
  equal?: ValueEqualityFn<T>;
}): Signal<T>;
export function linkedSignal<S, T>(
  sourceOrOptions: (() => T) | { source: () => S; computation: (source: S, previous: { source: S; value: T } | undefined) => T; equal?: ValueEqualityFn<T> },
  options?: SignalOptions<T>,
): Signal<T> {
  const config = typeof sourceOrOptions === 'function'
    ? { source: sourceOrOptions as unknown as () => S, computation: (value: S) => value as unknown as T, equal: options?.equal }
    : sourceOrOptions;
  const equal = config.equal ?? Object.is;
  let previous: { source: S; value: T } | undefined;
  const derived = computed(() => {
    const source = config.source();
    return { source, value: untracked(() => config.computation(source, previous)) };
  });
  // A local write is only valid for the source value it was made against.
  const local = signal<{ base: object; value: T } | undefined>(undefined);
  const view = computed(() => {
    const base = derived();
    const override = local();
    const value = override && override.base === base ? override.value : base.value;
    previous = { source: base.source, value };
    return value;
  }, { equal });
  const write = (value: T): void => {
    if (equal(untracked(view), value)) return;
    local.set({ base: untracked(derived), value });
  };
  return new LinkedSignal(view, write) as unknown as Signal<T>;
}

interface LinkedSignal<T> extends Signal<T> {
  (): T;
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class LinkedSignal<T> {
  constructor(view: ComputedSignal<T>, write: (value: T) => void) {
    const instance = callable<LinkedSignal<T>>({ read: () => view() }, new.target.prototype as object);
    (instance as { [LINKED]?: LinkedState<unknown> })[LINKED] = { view, write } as LinkedState<unknown>;
    return instance as LinkedSignal<T>;
  }
  get(): T { return linkedState<T>(this).view(); }
  set(value: T): void { linkedState<T>(this).write(value); }
  update(updater: (value: T) => T): void { this.set(updater(untracked(() => this.get()))); }
  subscribe(listener: SignalListener<T>): () => void { return linkedState<T>(this).view.subscribe(listener); }
  asReadonly(): ReadonlySignal<T> { return linkedState<T>(this).view; }
}
Object.setPrototypeOf(LinkedSignal.prototype, Signal.prototype);

interface LinkedState<T> { readonly view: ComputedSignal<T>; readonly write: (value: T) => void }
const LINKED = Symbol('gef.linked');
function linkedState<T>(value: object): LinkedState<T> {
  return (value as unknown as { [LINKED]: LinkedState<T> })[LINKED];
}

// ---------------------------------------------------------------------------
// effect
// ---------------------------------------------------------------------------

export type EffectCleanupRegisterFn = (cleanup: () => void) => void;

/** Handle returned by `effect`: call it, or call `destroy()`, to stop the effect. */
export interface EffectRef {
  (): void;
  destroy(): void;
}

const releasedEffect = (): void => { /* Released: the effect had no dependency. */ };

class EffectNode implements Consumer {
  sources: Producer[] = NO_PRODUCERS;
  versions: number[] = NO_VERSIONS;
  run = 0;
  cursor = 0;
  readonly live = true;
  dirty = true;
  queued = false;
  disposed = false;
  cleanups: Array<() => void> | undefined = undefined;

  constructor(private callback: (onCleanup: EffectCleanupRegisterFn) => void) {}

  markDirty(): void {
    if (this.disposed) return;
    this.dirty = true;
    if (this.queued) return;
    this.queued = true;
    pendingEffects.push(this);
  }

  runIfDirty(): void {
    if (this.disposed || !this.dirty) return;
    // A computed source that recomputed to an equal value does not rerun the effect.
    if (this.sources.length > 0 && !sourcesChanged(this)) {
      this.dirty = false;
      return;
    }
    this.execute();
  }

  execute(): void {
    if (this.disposed) return;
    this.dirty = false;
    if (this.cleanups) this.runCleanups();
    batchDepth++;
    try {
      trackInto(this, this.callback.length === 0
        ? this.callback as () => void
        : () => this.callback((cleanup) => { (this.cleanups ??= []).push(cleanup); }));
    } finally {
      batchDepth--;
    }
    // A run that read no signal can never run again, as for a binding on a constant or a
    // plain field: release the callback and the widgets and values it captures.
    if (this.sources.length === 0 && !this.cleanups) {
      this.disposed = true;
      this.callback = releasedEffect;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const source of this.sources) source.removeConsumer(this);
    this.sources = NO_PRODUCERS;
    this.versions = NO_VERSIONS;
    if (this.cleanups) this.runCleanups();
  }

  private runCleanups(): void {
    const cleanups = this.cleanups!;
    this.cleanups = undefined;
    for (const cleanup of cleanups) untracked(cleanup);
  }
}

/**
 * Runs immediately, then again after any signal read by the callback changes.
 * Register teardown logic with the `onCleanup` argument; it runs before the next run
 * and when the effect is destroyed.
 */
export function effect(callback: (onCleanup: EffectCleanupRegisterFn) => void): EffectRef {
  const node = new EffectNode(callback);
  try {
    node.execute();
  } catch (error) {
    node.dispose();
    throw error;
  }
  // Writes made by the initial run are applied now, not at the next unrelated change.
  flushEffects();
  const ref = (() => node.dispose()) as EffectRef;
  ref.destroy = ref;
  return ref;
}
