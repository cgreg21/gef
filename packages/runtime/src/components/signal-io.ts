import { EventEmitter } from '../../../shared/src/events/event-emitter.js';
import { isResource } from '../reactivity/resource.js';
import { computed, effect, signal, untracked, type ComputedSignal, type ReadonlySignal, type Signal, type SignalOptions } from '../reactivity/signal.js';

/**
 * Signal-based component inputs, models and outputs, as Angular's `input()`, `model()`
 * and `output()`. They need no decorator: GEF finds them on the instance when it mounts
 * the component, and `gef build` finds them in the class declaration.
 */

const INPUT = Symbol('gef.input');
const MODEL = Symbol('gef.model');
const OUTPUT = Symbol('gef.output');

export interface InputOptions<T, TransformT = T> {
  /** Public name used in templates, when it differs from the class member. */
  readonly alias?: string;
  /** Converts the bound value, for example `booleanAttribute`. */
  readonly transform?: (value: TransformT) => T;
}

interface InputState {
  readonly alias: string | undefined;
  readonly required: boolean;
  write(value: unknown): void;
}

/** A read-only signal whose value is set by the parent template. */
export type InputSignal<T> = ComputedSignal<T>;

/** A writable signal that is also an input and emits `<name>Change` when written by the component. */
export type ModelSignal<T> = Signal<T>;

const REQUIRED = Symbol('gef.required');

function createInput<T, TransformT>(initial: T | typeof REQUIRED, options: InputOptions<T, TransformT> = {}): InputSignal<T> {
  const value = signal<T | typeof REQUIRED>(initial);
  const view = computed(() => {
    const current = value();
    if (current === REQUIRED) throw new Error('Required input was read before the parent template set it.');
    return current;
  });
  const state: InputState = {
    alias: options.alias,
    required: initial === REQUIRED,
    write: (next) => value.set(options.transform ? options.transform(next as TransformT) : next as T),
  };
  Object.defineProperty(view, INPUT, { value: state });
  return view;
}

export interface InputFunction {
  <T>(): InputSignal<T | undefined>;
  <T>(initial: T, options?: InputOptions<T>): InputSignal<T>;
  <T, TransformT>(initial: T, options: InputOptions<T, TransformT> & { transform: (value: TransformT) => T }): InputSignal<T>;
  required<T>(options?: InputOptions<T>): InputSignal<T>;
  required<T, TransformT>(options: InputOptions<T, TransformT> & { transform: (value: TransformT) => T }): InputSignal<T>;
}

/** Declares a signal input: `readonly label = input('')`, read in the template as `label()`. */
export const input: InputFunction = Object.assign(
  <T>(initial?: T, options?: InputOptions<T>) => createInput<T | undefined, unknown>(initial, options as InputOptions<T | undefined, unknown>),
  { required: <T>(options?: InputOptions<T>) => createInput<T, unknown>(REQUIRED, options as InputOptions<T, unknown>) },
) as InputFunction;

interface ModelState {
  readonly alias: string | undefined;
  readonly required: boolean;
  /** Sets the value from the parent without emitting a change event. */
  write(value: unknown): void;
  readonly changes: EventEmitter<unknown>;
}

export interface ModelOptions {
  readonly alias?: string;
}

function createModel<T>(initial: T | typeof REQUIRED, options: ModelOptions = {}): ModelSignal<T> {
  const model = signal(initial as T);
  const changes = new EventEmitter<unknown>();
  let fromParent = false;
  model.subscribe((value) => {
    if (!fromParent) changes.emit(value);
  });
  const state: ModelState = {
    alias: options.alias,
    required: initial === REQUIRED,
    changes,
    write: (value) => {
      fromParent = true;
      try { model.set(value as T); } finally { fromParent = false; }
    },
  };
  Object.defineProperty(model, MODEL, { value: state });
  return model;
}

export interface ModelFunction {
  <T>(): ModelSignal<T | undefined>;
  <T>(initial: T, options?: ModelOptions): ModelSignal<T>;
  required<T>(options?: ModelOptions): ModelSignal<T>;
}

/** Declares a two-way bindable signal: `[(value)]="parentSignal"` or `[value]` + `(valueChange)`. */
export const model: ModelFunction = Object.assign(
  <T>(initial?: T, options?: ModelOptions) => createModel<T | undefined>(initial, options),
  { required: <T>(options?: ModelOptions) => createModel<T>(REQUIRED, options) },
) as ModelFunction;

export interface OutputOptions {
  readonly alias?: string;
}

/** An output created by `output()`; `emit(value)` notifies the parent template. */
export class OutputEmitterRef<T> extends EventEmitter<T> {
  readonly [OUTPUT]: { readonly alias: string | undefined };

  constructor(options: OutputOptions = {}) {
    super();
    this[OUTPUT] = { alias: options.alias };
  }
}

/** Declares an output: `readonly closed = output<string>()`, then `this.closed.emit('ok')`. */
export function output<T = void>(options?: OutputOptions): OutputEmitterRef<T> {
  return new OutputEmitterRef<T>(options);
}

export interface DiscoveredSignalMembers {
  readonly inputs: readonly { readonly publicName: string; readonly member: string }[];
  readonly outputs: readonly { readonly publicName: string; readonly member: string }[];
}

/** Lists the `input()`, `model()` and `output()` members of an instance. */
export function discoverSignalMembers(instance: object): DiscoveredSignalMembers {
  const inputs: { publicName: string; member: string }[] = [];
  const outputs: { publicName: string; member: string }[] = [];
  for (const member of Object.keys(instance)) {
    const value = (instance as Record<string, unknown>)[member];
    if (typeof value === 'function' && INPUT in value) {
      inputs.push({ publicName: (value[INPUT] as InputState).alias ?? member, member });
    } else if (typeof value === 'function' && MODEL in value) {
      const publicName = (value[MODEL] as ModelState).alias ?? member;
      inputs.push({ publicName, member });
      outputs.push({ publicName: `${publicName}Change`, member });
    } else if (value instanceof OutputEmitterRef) {
      outputs.push({ publicName: value[OUTPUT].alias ?? member, member });
    }
  }
  return { inputs, outputs };
}

/** The change emitter of a `model()` member, or the member itself for other outputs. */
export function resolveOutputEmitter(value: unknown): unknown {
  if (typeof value === 'function' && MODEL in value) return (value[MODEL] as ModelState).changes;
  return value;
}

/** True when the member is required and must be bound by the parent template. */
export function isRequiredSignalInput(value: unknown): boolean {
  if (typeof value !== 'function') return false;
  if (INPUT in value) return (value[INPUT] as InputState).required;
  if (MODEL in value) return (value[MODEL] as ModelState).required;
  return false;
}

/**
 * Writes a parent value into an input member. Signal inputs and models receive it through
 * their signal; a plain `@Input()` field is turned into a signal-backed property on first
 * write, so templates and computed values that read it update automatically.
 */
export function writeInput(instance: object, member: string, value: unknown): void {
  const current = (instance as Record<string, unknown>)[member];
  if (typeof current === 'function' && INPUT in current) {
    (current[INPUT] as InputState).write(value);
    return;
  }
  if (typeof current === 'function' && MODEL in current) {
    (current[MODEL] as ModelState).write(value);
    return;
  }
  (instance as Record<string, unknown>)[member] = value;
}

/**
 * Makes plain `@Input()` fields reactive: reading `this.label` inside a template binding,
 * `computed` or `effect` now tracks it, so a new value from the parent updates the view.
 * Accessors declared by the class (for example `@Input() set label(v)`) are left untouched.
 */
export function makeInputReactive(instance: object, member: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(instance, member);
  if (!descriptor || !('value' in descriptor) || !descriptor.writable || !descriptor.configurable) return;
  const current = descriptor.value as unknown;
  if (typeof current === 'function' && (INPUT in current || MODEL in current)) return;
  const store = signal(current);
  Object.defineProperty(instance, member, {
    configurable: true,
    enumerable: descriptor.enumerable ?? true,
    get: () => store(),
    set: (value: unknown) => store.set(value),
  });
}

interface MemberBinding { readonly publicName: string; readonly member: string }

function isBinding(value: unknown): value is { get(): unknown } {
  return typeof value === 'object' && value !== null && 'kind' in value
    && value.kind === 'binding' && 'get' in value && typeof value.get === 'function';
}

function isEventEmitter(value: unknown): value is EventEmitter<unknown> {
  return typeof value === 'object' && value !== null
    && 'subscribe' in value && typeof value.subscribe === 'function'
    && 'clear' in value && typeof value.clear === 'function';
}

function merge(declared: readonly MemberBinding[], discovered: readonly MemberBinding[]): MemberBinding[] {
  const result = [...declared];
  for (const item of discovered) {
    if (!result.some((existing) => existing.publicName === item.publicName)) result.push(item);
  }
  return result;
}

/**
 * Connects the inputs and outputs of a freshly created component or directive instance:
 * declared `@Input`/`@Output` members plus `input()`, `model()` and `output()` members.
 * Bound inputs are written in an effect owned by `resources`, outside any tracking
 * context, so a local write to an input is only replaced when the parent value changes.
 */
export function connectMembers(
  instance: object,
  declaredInputs: readonly MemberBinding[],
  declaredOutputs: readonly MemberBinding[],
  provided: Readonly<Record<string, unknown>>,
  resources: { add(cleanup: () => void): unknown },
  kind: 'Component' | 'Directive',
): { readonly outputs: Record<string, EventEmitter<unknown>>; readonly setInput: (name: string, value: unknown) => void } {
  // Resources created in field initializers are destroyed with the component.
  for (const member of Object.keys(instance)) {
    const value = (instance as Record<string, unknown>)[member];
    if (isResource(value)) resources.add(() => value.destroy());
  }
  const discovered = discoverSignalMembers(instance);
  const outputs: Record<string, EventEmitter<unknown>> = {};
  for (const output of merge(declaredOutputs, discovered.outputs)) {
    const emitter = resolveOutputEmitter((instance as Record<string, unknown>)[output.member]);
    if (!isEventEmitter(emitter)) throw new TypeError(`${kind} output "${output.member}" must be an EventEmitter.`);
    outputs[output.publicName] = emitter;
    resources.add(() => emitter.clear());
  }
  const inputs = merge(declaredInputs, discovered.inputs);
  for (const input of inputs) {
    makeInputReactive(instance, input.member);
    if (!(input.publicName in provided)) {
      if (isRequiredSignalInput((instance as Record<string, unknown>)[input.member])) {
        throw new TypeError(`${kind} input "${input.publicName}" is required.`);
      }
      continue;
    }
    const value = provided[input.publicName];
    if (isBinding(value)) {
      resources.add(effect(() => {
        const next = value.get();
        untracked(() => writeInput(instance, input.member, next));
      }));
    } else {
      writeInput(instance, input.member, value);
    }
  }
  const setInput = (name: string, value: unknown): void => {
    const input = inputs.find(({ publicName }) => publicName === name);
    if (!input) throw new TypeError(`${kind} has no input "${name}".`);
    untracked(() => writeInput(instance, input.member, value));
  };
  return { outputs, setInput };
}

export type { ReadonlySignal, SignalOptions };
