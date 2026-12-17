import { ResourceScope } from '../resources/resource-scope.js';
import { InjectionToken, Injector, type Provider } from '../di/injector.js';
import { Signal, effect, type ReadonlySignal } from '../reactivity/signal.js';
import { mountDecoratedComponent } from '../components/component-ref.js';
import type { ComponentRegistry } from '../components/component-registry.js';
import type { GtplRenderFunction } from '../rendering/gtpl-runtime.js';
import {
  createStRenderHost,
  type StActor,
  type StClutterNamespace,
  type StNamespace,
  type StPopupMenuNamespace,
} from '../renderers/gnome-shell/st-render-host.js';
import type { GosWidgetTarget } from './gos-widget-manifest.js';

/*
 * Adapter between a GEF component and the g-os JavaScript widget contract (`widget.js` exporting
 * `create(context)`). See docs/g-os-widgets.md.
 */

export type GosWidgetConfigValue = string | number | boolean;
export type GosWidgetState = Readonly<Record<string, unknown>>;

/** The `api` object g-os passes to `create(context)`, as documented in g-os WIDGETS.md (API version 1). */
export interface GosWidgetApi {
  box(properties?: Readonly<Record<string, unknown>>): StActor;
  label(text: string, properties?: Readonly<Record<string, unknown>>): StActor;
  icon(name: string, size?: number): StActor;
  button(icon: string, title: string, callback: () => void): StActor;
  entry(hint: string, text?: string, properties?: Readonly<Record<string, unknown>>): StActor;
  card(title: string, icon?: string): { readonly actor: StActor; readonly body: StActor; readonly dragHandle?: StActor };
  asset(relativePath: string): string;
  fileIcon(uri: string): unknown;
  now(): { format(format: string): string; to_unix?(): number };
  clockText(): string;
  clockTimeText(): string;
  watchClock(callback: () => void): void;
  connect(object: unknown, signal: string, callback: (...args: unknown[]) => unknown): unknown;
  every(milliseconds: number, callback: () => void): unknown;
  onCleanup(callback: () => void): void;
  saveConfig(changes: Readonly<Record<string, GosWidgetConfigValue>>): void;
  getState(): GosWidgetState;
  saveState(changes: Readonly<Record<string, unknown>>): void;
  watchState(callback: (state: GosWidgetState) => void): void;
  wallTime(): number;
  formatDuration(milliseconds: number): string;
  formatBytes(bytes: number): string;
  systemStats(): Promise<Readonly<Record<string, unknown>>>;
  readonly sharedTimer: {
    getState(): Readonly<Record<string, unknown>>;
    subscribe(callback: (state: Readonly<Record<string, unknown>>) => void): () => void;
    start(minutes: number): void;
    pause(): void;
    resume(): void;
    reset(): void;
  };
  diskStats(path: string): Promise<Readonly<Record<string, unknown>>>;
  solve(expression: string): Promise<string>;
  notify(title: string, message?: string): void;
  openConfiguration(): void;
  mediaState(): Readonly<Record<string, unknown>> | null;
  mediaAction(action: 'playPause' | 'previous' | 'next' | 'raise'): void;
  watchWeather(callback: (weather: Readonly<Record<string, unknown>>) => void): void;
  createMediaView(properties?: Readonly<Record<string, unknown>>): StActor;
  createMonthCalendar(): { readonly actor: StActor; readonly selectedDate: unknown; setDate(date: unknown): void; rebuild(): void };
  createDockBuiltin(type: 'clock' | 'calendar' | 'media', context: GosWidgetRawContext): GosWidgetResult;
}

/** The context g-os passes to `create(context)`. */
export interface GosWidgetRawContext {
  readonly target: GosWidgetTarget;
  readonly instance: Readonly<Record<string, unknown>> & { readonly id: string };
  readonly config: Readonly<Record<string, GosWidgetConfigValue>>;
  readonly monitor?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly index?: number };
  readonly screen?: Readonly<Record<string, unknown>> & { readonly position?: string };
  readonly iconSize?: number;
  readonly iconPadding?: number;
  readonly square?: boolean;
  readonly orientation?: unknown;
  readonly api: GosWidgetApi;
}

/** What `create(context)` returns to g-os. g-os destroys `actor` itself, then calls `destroy`. */
export interface GosWidgetResult {
  readonly actor: StActor;
  readonly dragHandle?: StActor;
  readonly update?: () => void;
  readonly destroy?: () => void;
}

/**
 * The typed context available to a GEF widget component through its `context` input, or anywhere in the widget
 * with `inject(GOS_WIDGET_CONTEXT)` (component constructors, field initializers, services).
 */
export interface GosWidgetContext<Config extends Readonly<Record<string, GosWidgetConfigValue>> = Readonly<Record<string, GosWidgetConfigValue>>, State extends GosWidgetState = GosWidgetState> {
  readonly target: GosWidgetTarget;
  /** True for the 1x1 Dock format. */
  readonly square: boolean;
  readonly iconSize: number | undefined;
  readonly iconPadding: number | undefined;
  readonly orientation: unknown;
  readonly monitor: GosWidgetRawContext['monitor'];
  readonly screen: GosWidgetRawContext['screen'];
  readonly instance: GosWidgetRawContext['instance'];
  /** Validated configuration of this instance (g-os recreates the widget when it changes). */
  readonly config: Config;
  /**
   * Persistent per-instance state. Reads follow `api.watchState`; `set()` saves the whole object with
   * `api.saveState` (g-os merges it, 16 KiB maximum once serialized).
   */
  readonly state: Signal<State>;
  /** Incremented each time g-os calls `update()` (desktop refresh); read it in a template to re-evaluate bindings. */
  readonly tick: ReadonlySignal<number>;
  /** The raw g-os API, for everything not wrapped here (clock, notifications, media, weather...). */
  readonly api: GosWidgetApi;
  /** Disposed when g-os destroys the widget. */
  readonly scope: ResourceScope;
  /** The untouched context g-os passed, for `api.createDockBuiltin` and future fields. */
  readonly raw: GosWidgetRawContext;
}

export const GOS_WIDGET_CONTEXT = new InjectionToken<GosWidgetContext>('GOS_WIDGET_CONTEXT');

export interface GosWidgetDefinition<Instance> {
  /** The decorated root component. Declared inputs among `context`, `config`, `target`, `square` and `iconSize` are set. */
  readonly component: new (...dependencies: any[]) => Instance;
  /**
   * Optional render function. By default the template compiled into the component by
   * `gef build` (AOT) is used, so the widget entry point only imports TypeScript modules.
   */
  readonly render?: GtplRenderFunction<Instance, StActor>;
  /** `gi://St`, imported by the widget entry point. */
  readonly St: StNamespace;
  /** `gi://Clutter`, needed by wrapping or weighted Flex and text areas. */
  readonly clutter?: StClutterNamespace;
  /** GNOME Shell `popupMenu.js`, needed by GefSelect. */
  readonly popupMenu?: StPopupMenuNamespace;
  /** Component registry, e.g. `createStUiRegistry()`. A factory gets a fresh registry per widget instance. */
  readonly components?: ComponentRegistry<StActor> | (() => ComponentRegistry<StActor>);
  /** Services shared by the widget's components; they can depend on {@link GOS_WIDGET_CONTEXT}. */
  readonly providers?: readonly Provider[];
  /** Chooses the actor used to drag the widget on the desktop grid; defaults to the root actor. */
  readonly dragHandle?: (root: StActor, instance: Instance) => StActor | undefined;
  /**
   * Optional fallback for the Dock, e.g. `(raw) => raw.api.createDockBuiltin('clock', raw)` to keep a built-in
   * Dock presentation while the desktop uses the GEF component.
   */
  readonly dock?: (raw: GosWidgetRawContext) => GosWidgetResult | undefined;
}

const sameState = (left: GosWidgetState, right: GosWidgetState) => {
  const leftKeys = Object.keys(left);
  return leftKeys.length === Object.keys(right).length
    && leftKeys.every((key) => Object.hasOwn(right, key) && JSON.stringify(left[key]) === JSON.stringify(right[key]));
};

/**
 * Turns a GEF component into a g-os widget `create(context)` function:
 *
 * ```ts
 * export const create = defineGosWidget({ component: ClockWidget, St, components: createStUiRegistry });
 * ```
 */
export function defineGosWidget<Instance>(definition: GosWidgetDefinition<Instance>): (raw: GosWidgetRawContext) => GosWidgetResult {
  return (raw) => {
    if (!raw || typeof raw !== 'object' || !raw.api) throw new TypeError('A g-os widget needs the context passed to create(context).');
    if (raw.target === 'dock' && definition.dock) {
      const fallback = definition.dock(raw);
      if (fallback) return fallback;
    }

    const scope = new ResourceScope();
    try {
      const api = raw.api;
      const readState = (): GosWidgetState => {
        const value = typeof api.getState === 'function' ? api.getState() : {};
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      };
      const state = new Signal<GosWidgetState>(readState());
      let lastSaved = state.get();
      if (typeof api.watchState === 'function') {
        api.watchState((next) => {
          if (scope.disposed) return;
          const value = next && typeof next === 'object' && !Array.isArray(next) ? next : readState();
          lastSaved = value;
          state.set(value);
        });
      }
      scope.add(effect(() => {
        const next = state.get();
        if (sameState(next, lastSaved)) return;
        if (typeof api.saveState !== 'function') throw new Error('This g-os widget instance cannot save state.');
        lastSaved = next;
        api.saveState(next);
      }));
      const tick = new Signal(0);

      const context: GosWidgetContext = Object.freeze({
        target: raw.target,
        square: raw.square === true,
        iconSize: raw.iconSize,
        iconPadding: raw.iconPadding,
        orientation: raw.orientation,
        monitor: raw.monitor,
        screen: raw.screen,
        instance: raw.instance,
        config: Object.freeze({ ...raw.config }),
        state,
        tick,
        api,
        scope,
        raw,
      });

      const injector = new Injector([{ provide: GOS_WIDGET_CONTEXT, useValue: context }, ...(definition.providers ?? [])]);
      scope.add(() => injector.destroy());
      const host = createStRenderHost(definition.St, {
        ...(definition.clutter ? { clutter: definition.clutter } : {}),
        ...(definition.popupMenu ? { popupMenu: definition.popupMenu } : {}),
      });
      const components = typeof definition.components === 'function' ? definition.components() : definition.components;
      const inputs = {
        context,
        config: context.config,
        target: context.target,
        square: context.square,
        iconSize: context.iconSize,
      };
      const options = components ? { components } : {};
      const component = definition.render
        ? mountDecoratedComponent(definition.component, definition.render, injector, host, inputs, options)
        : mountDecoratedComponent(definition.component, injector, host, inputs, options);
      scope.add(() => component.destroy());
      const actor = component.view.node;
      const dragHandle = definition.dragHandle?.(actor, component.instance) ?? actor;

      return {
        actor,
        dragHandle,
        update: () => { if (!scope.disposed) tick.set(tick.get() + 1); },
        destroy: () => scope.dispose(),
      };
    } catch (error) {
      try { scope.dispose(); } catch { /* Preserve the creation error. */ }
      throw error;
    }
  };
}
