import { describe, expect, it, vi } from 'vitest';
import { Component, Input } from '../../../shared/src/components/metadata.js';
import type { GtplRenderFunction } from '../rendering/gtpl-runtime.js';
import type { StActor, StNamespace } from '../renderers/gnome-shell/st-render-host.js';
import { ComponentRegistry } from '../components/component-registry.js';
import { inject } from '../di/injector.js';
import { GOS_WIDGET_CONTEXT, defineGosWidget, type GosWidgetApi, type GosWidgetContext, type GosWidgetRawContext } from './gos-widget.js';

class FakeActor implements StActor {
  readonly properties: Record<string, unknown>;
  readonly children: StActor[] = [];
  readonly signals = new Map<number, { name: string; callback: (actor: StActor, ...args: unknown[]) => unknown }>();
  destroyCount = 0;
  #next = 1;
  constructor(properties: Record<string, unknown> = {}) { this.properties = { ...properties }; }
  add_child(child: StActor): void { this.children.push(child); }
  remove_child(child: StActor): void { this.children.splice(this.children.indexOf(child), 1); }
  connect(name: string, callback: (actor: StActor, ...args: unknown[]) => unknown): number {
    const id = this.#next++;
    this.signals.set(id, { name, callback });
    return id;
  }
  disconnect(id: number): void { this.signals.delete(id); }
  destroy(): void {
    this.destroyCount += 1;
    for (const signal of [...this.signals.values()]) if (signal.name === 'destroy') signal.callback(this);
    this.signals.clear();
    for (const child of this.children.splice(0)) child.destroy();
  }
  set_property(name: string, value: unknown): void { this.properties[name] = value; }
  get_property(name: string): unknown { return this.properties[name]; }
  set_style(style: string): void { this.properties.style = style; }
}

const St = {
  BoxLayout: FakeActor,
  Label: FakeActor,
  Icon: FakeActor,
  Button: FakeActor,
  Bin: FakeActor,
  Widget: FakeActor,
} as unknown as StNamespace;

function createApi(initialState: Record<string, unknown> = {}) {
  let stored = initialState;
  let watcher: ((state: Record<string, unknown>) => void) | undefined;
  const api = {
    getState: vi.fn(() => stored),
    saveState: vi.fn((changes: Record<string, unknown>) => { stored = { ...stored, ...changes }; watcher?.(stored); }),
    watchState: vi.fn((callback: (state: Record<string, unknown>) => void) => { watcher = callback; }),
    createDockBuiltin: vi.fn(() => ({ actor: new FakeActor({ builtin: true }) })),
    externalChange(next: Record<string, unknown>) { stored = next; watcher?.(stored); },
  };
  return api;
}

function rawContext(api: ReturnType<typeof createApi>, overrides: Partial<GosWidgetRawContext> = {}): GosWidgetRawContext {
  return {
    target: 'desktop',
    instance: { id: 'clock:0' },
    config: { format: '24 h', 'show-date': true },
    api: api as unknown as GosWidgetApi,
    ...overrides,
  };
}

@Component({ selector: 'test-widget', template: '<StLabel />' })
class CounterWidget {
  @Input() context!: GosWidgetContext<{ format: string }, { count?: number }>;
  @Input() target = '';
  @Input() square = false;
  destroyed = false;
  onDestroy(): void { this.destroyed = true; }
}

const renderCounter: GtplRenderFunction<CounterWidget, StActor> = (widget, runtime) => runtime.element('StBoxLayout', { style_class: 'counter' }, runtime.element('StLabel', {
  text: runtime.bind(() => `${widget.context.config.format} ${widget.context.state.get().count ?? 0} ${widget.context.tick.get()}`),
}, undefined));

const labelText = (actor: StActor) => (((actor as FakeActor).children[0] as FakeActor).properties.text);

describe('defineGosWidget', () => {
  it('returns the g-os widget contract and passes the typed context as inputs', () => {
    const api = createApi({ count: 2 });
    let instance: CounterWidget | undefined;
    const create = defineGosWidget({
      component: CounterWidget,
      render: (widget, runtime) => { instance = widget; return renderCounter(widget, runtime); },
      St,
    });
    const result = create(rawContext(api, { square: true }));

    expect(result.actor).toBeInstanceOf(FakeActor);
    expect(result.dragHandle).toBe(result.actor);
    expect(labelText(result.actor)).toBe('24 h 2 0');
    expect(instance).toMatchObject({ target: 'desktop', square: true });
    expect(instance?.context.instance.id).toBe('clock:0');
    expect(Object.isFrozen(instance?.context.config)).toBe(true);
  });

  it('turns update() into a tick and keeps state in sync with the g-os state API', () => {
    const api = createApi({ count: 1 });
    let instance: CounterWidget | undefined;
    const create = defineGosWidget({ component: CounterWidget, render: (widget, runtime) => { instance = widget; return renderCounter(widget, runtime); }, St });
    const result = create(rawContext(api));

    result.update?.();
    expect(labelText(result.actor)).toBe('24 h 1 1');

    instance!.context.state.set({ count: 5 });
    expect(api.saveState).toHaveBeenCalledTimes(1);
    expect(api.saveState).toHaveBeenCalledWith({ count: 5 });
    expect(labelText(result.actor)).toBe('24 h 5 1');

    api.externalChange({ count: 9 });
    expect(labelText(result.actor)).toBe('24 h 9 1');
    expect(api.saveState).toHaveBeenCalledTimes(1);
  });

  it('cleans up the component once when g-os destroys the actor and then calls destroy', () => {
    const api = createApi();
    let instance: CounterWidget | undefined;
    const create = defineGosWidget({ component: CounterWidget, render: (widget, runtime) => { instance = widget; return renderCounter(widget, runtime); }, St });
    const result = create(rawContext(api));

    result.actor.destroy();
    result.destroy?.();
    expect((result.actor as FakeActor).destroyCount).toBe(1);
    expect(instance?.destroyed).toBe(true);

    result.update?.();
    api.externalChange({ count: 3 });
    expect(api.saveState).not.toHaveBeenCalled();
  });

  it('supports a Dock fallback and a custom drag handle', () => {
    const api = createApi();
    @Component({ selector: 'plain-widget', template: '<StLabel />' })
    class PlainWidget {}
    const create = defineGosWidget({
      component: PlainWidget,
      render: (_widget, runtime) => runtime.element('StBoxLayout', {}, runtime.element('StLabel', { text: 'x' }, undefined)),
      St,
      dragHandle: (root) => (root as FakeActor).children[0],
      dock: (raw) => raw.api.createDockBuiltin('clock', raw),
    });

    const dock = create(rawContext(api, { target: 'dock' }));
    expect(api.createDockBuiltin).toHaveBeenCalledWith('clock', expect.objectContaining({ target: 'dock' }));
    expect((dock.actor as FakeActor).properties.builtin).toBe(true);

    const desktop = create(rawContext(api));
    expect(desktop.dragHandle).toBe((desktop.actor as FakeActor).children[0]);
  });

  it('exposes the context to factory-registered components through the injector', () => {
    const api = createApi();
    let resolved: GosWidgetContext | undefined;
    const registry = new ComponentRegistry<StActor>().register('ctx-probe', {
      create: (injector) => { resolved = injector.get(GOS_WIDGET_CONTEXT); return {}; },
      render: (_probe, runtime) => runtime.element('StLabel', { text: 'probe' }, undefined),
    });
    @Component({ selector: 'host-widget', template: '<ctx-probe />' })
    class HostWidget {}
    const create = defineGosWidget({
      component: HostWidget,
      render: (_widget, runtime) => runtime.element('ctx-probe', {}, undefined),
      St,
      components: () => registry,
    });
    create(rawContext(api));
    expect(resolved?.instance.id).toBe('clock:0');
  });

  it('injects the context and widget services into components', () => {
    const api = createApi();
    class Formatter {
      readonly context = inject(GOS_WIDGET_CONTEXT);
      describe() { return `${this.context.target}:${this.context.instance.id}`; }
    }
    @Component({ selector: 'service-widget', template: '<StLabel />', deps: [Formatter] })
    class ServiceWidget {
      readonly context = inject(GOS_WIDGET_CONTEXT);
      constructor(readonly formatter: Formatter) {}
    }
    let instance: ServiceWidget | undefined;
    const create = defineGosWidget({
      component: ServiceWidget,
      render: (widget, runtime) => { instance = widget; return runtime.element('StLabel', { text: widget.formatter.describe() }, undefined); },
      St,
      providers: [{ provide: Formatter, useClass: Formatter }],
    });
    const result = create(rawContext(api));
    expect((result.actor as FakeActor).properties.text).toBe('desktop:clock:0');
    expect(instance?.context.instance.id).toBe('clock:0');
  });

  it('rejects a call without the g-os context', () => {
    const create = defineGosWidget({ component: CounterWidget, render: renderCounter, St });
    expect(() => create(undefined as unknown as GosWidgetRawContext)).toThrow('needs the context');
  });
});
