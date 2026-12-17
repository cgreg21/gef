import { describe, expect, it, vi } from 'vitest';
import { Injector } from '../di/injector.js';
import { mountComponent } from './component-ref.js';
import { input, model, output } from './signal-io.js';
import { computed, effect, signal } from '../reactivity/signal.js';
import { createGtplRenderRuntime, type GtplRenderHost } from '../rendering/gtpl-runtime.js';

type Node = { kind: string; text?: string };

/** A host whose text nodes follow their binding, like the GTK and St hosts. */
function createHost(): GtplRenderHost<Node> & { stops: Array<() => void> } {
  const stops: Array<() => void> = [];
  return {
    stops,
    destroy: () => { for (const stop of stops.splice(0)) stop(); },
    onDestroy: () => {},
    element: (name) => ({ kind: name }),
    text: (value) => {
      const node: Node = { kind: 'text' };
      if (typeof value === 'string') node.text = value;
      else stops.push(effect(() => { node.text = value.get(); }));
      return node;
    },
    fragment: () => ({ kind: 'fragment' }),
    repeat: () => ({ kind: 'repeat' }),
    conditional: (_condition, _render, fallback) => fallback(),
    switch: () => ({ kind: 'fragment' }),
  };
}

const binding = <T>(get: () => T) => ({ kind: 'binding' as const, get });

describe('reactive component inputs', () => {
  it('updates a child template that reads a plain @Input field', () => {
    const parentValue = signal('first');
    const injector = new Injector();
    const ref = mountComponent({
      create: () => ({ label: 'initial' }),
      inputs: [{ publicName: 'label', member: 'label' }],
      render: (instance, runtime) => runtime.text(runtime.bind(() => `Hello ${instance.label}`)),
    }, injector, createHost(), { label: binding(() => parentValue()) });

    expect(ref.view.node.text).toBe('Hello first');
    parentValue.set('second');
    expect(ref.view.node.text).toBe('Hello second');
    // A local write is reactive too.
    ref.instance.label = 'local';
    expect(ref.view.node.text).toBe('Hello local');
    ref.destroy();
    injector.destroy();
  });

  it('keeps accessors declared by the component class', () => {
    const seen: string[] = [];
    class WithSetter {
      #label = '';
      set label(value: string) { seen.push(value); this.#label = value; }
      get label(): string { return this.#label; }
    }
    const injector = new Injector();
    const ref = mountComponent({
      create: () => new WithSetter(),
      inputs: [{ publicName: 'label', member: 'label' }],
      render: (_instance, runtime) => runtime.text('static'),
    }, injector, createHost(), { label: 'value' });
    expect(seen).toEqual(['value']);
    expect(ref.instance.label).toBe('value');
    ref.destroy();
    injector.destroy();
  });

  it('feeds input() and model() members and emits model changes and output() values', () => {
    class Counter {
      readonly label = input('Count');
      readonly step = input(1, { alias: 'by', transform: (value: unknown) => Number(value) });
      readonly count = model(0);
      readonly reset = output<void>();
      readonly text = computed(() => `${this.label()}: ${this.count()}`);
      increment(): void { this.count.update((value) => value + this.step()); }
    }
    const parentCount = signal(5);
    const changes: number[] = [];
    const resets = vi.fn();
    const injector = new Injector();
    const ref = mountComponent({
      create: () => new Counter(),
      render: (instance, runtime) => runtime.text(runtime.bind(() => instance.text())),
    }, injector, createHost(), {
      label: 'Clicks',
      by: '2',
      count: binding(() => parentCount()),
    });
    ref.outputs.countChange!.subscribe((value) => { changes.push(value as number); parentCount.set(value as number); });
    ref.outputs.reset!.subscribe(resets);

    expect(ref.view.node.text).toBe('Clicks: 5');
    parentCount.set(6);
    expect(ref.view.node.text).toBe('Clicks: 6');
    expect(changes).toEqual([]);

    ref.instance.increment();
    expect(changes).toEqual([8]);
    expect(ref.view.node.text).toBe('Clicks: 8');
    ref.instance.reset.emit();
    expect(resets).toHaveBeenCalledTimes(1);
    ref.destroy();
    injector.destroy();
  });

  it('rejects a missing required input', () => {
    const injector = new Injector();
    expect(() => mountComponent({
      create: () => ({ id: input.required<string>() }),
      render: (_instance, runtime) => runtime.text('never'),
    }, injector, createHost())).toThrow('Component input "id" is required.');
    injector.destroy();
  });
});

describe('event batching', () => {
  it('updates bindings once after a handler that writes several signals', () => {
    const first = signal('a');
    const last = signal('b');
    const renders: string[] = [];
    const stop = effect(() => renders.push(`${first()} ${last()}`));
    let handler: ((...args: unknown[]) => unknown) | undefined;
    const runtime = createGtplRenderRuntime<Node>({
      ...createHost(),
      element: (name, attributes) => {
        handler = attributes.clicked as typeof handler;
        return { kind: name };
      },
    });
    runtime.element('GtkButton', {
      clicked: () => { first.set('Ada'); last.set('Lovelace'); return 'handled'; },
      value: first,
    }, undefined);

    expect(handler!()).toBe('handled');
    expect(renders).toEqual(['a b', 'Ada Lovelace']);
    stop();
  });

  it('passes signals given as attribute values through unchanged', () => {
    const value = signal(1);
    let received: unknown;
    const runtime = createGtplRenderRuntime<Node>({
      ...createHost(),
      element: (name, attributes) => { received = attributes.value; return { kind: name }; },
    });
    runtime.element('GtkLabel', { value }, undefined);
    expect(received).toBe(value);
  });
});

describe('structural block updates', () => {
  /** Mimics the GTK and St hosts: one effect per block, re-rendering when it reruns. */
  function createBlockHost() {
    const renders: string[] = [];
    const host: GtplRenderHost<Node> = {
      ...createHost(),
      conditional: (condition, render, fallback) => {
        const node: Node = { kind: 'if' };
        effect(() => {
          const value = condition.get();
          node.text = (value ? render(value) : fallback()).kind;
        });
        return node;
      },
      switch: (value, cases, renderDefault) => {
        const node: Node = { kind: 'switch' };
        effect(() => {
          const current = value.get();
          const branch = cases.find((item) => item.values.some((candidate) => Object.is(candidate, current)));
          node.text = (branch?.render() ?? renderDefault?.() ?? { kind: 'none' }).kind;
        });
        return node;
      },
    };
    return { host, renders };
  }

  it('keeps an @if branch while its condition stays truthy', () => {
    const count = signal(1);
    const { host, renders } = createBlockHost();
    const runtime = createGtplRenderRuntime(host);
    runtime.if(runtime.bind(() => count() > 0), () => { renders.push('branch'); return { kind: 'branch' }; }, () => ({ kind: 'empty' }));
    count.set(2);
    count.set(3);
    expect(renders).toEqual(['branch']);
    count.set(0);
    count.set(4);
    expect(renders).toEqual(['branch', 'branch']);
  });

  it('re-renders an @if alias branch only for a new value', () => {
    const user = signal<{ name: string } | null>({ name: 'Ada' });
    const tick = signal(0);
    const { host, renders } = createBlockHost();
    const runtime = createGtplRenderRuntime(host);
    runtime.if(runtime.bind(() => { tick(); return user(); }), (value: { name: string } | null) => {
      renders.push(value!.name);
      return { kind: 'branch' };
    }, () => ({ kind: 'empty' }));
    tick.set(1);
    user.set({ name: 'Grace' });
    expect(renders).toEqual(['Ada', 'Grace']);
  });

  it('keeps a @switch case while the value still selects it', () => {
    const value = signal<number>(1);
    const { host, renders } = createBlockHost();
    const runtime = createGtplRenderRuntime(host);
    const node = runtime.switch(runtime.bind(() => value()), [
      { values: [1, 2], render: () => { renders.push('low'); return { kind: 'low' }; } },
      { values: [3], render: () => { renders.push('high'); return { kind: 'high' }; } },
    ], () => { renders.push('default'); return { kind: 'default' }; });
    value.set(2);
    value.set(3);
    value.set(9);
    value.set(10);
    expect(renders).toEqual(['low', 'high', 'default']);
    expect(node.text).toBe('default');
  });
});

describe('component creation tracking', () => {
  it('does not subscribe the enclosing block to signals read while mounting a component', () => {
    class Button {
      readonly #label = signal('');
      get label(): string { return this.#label(); }
      set label(value: string) { this.#label.set(value); }
    }
    const show = signal(true);
    let mounts = 0;
    const injector = new Injector();
    const stop = effect(() => {
      if (!show()) return;
      mounts += 1;
      mountComponent({
        create: () => new Button(),
        inputs: [{ publicName: 'label', member: 'label' }],
        render: (instance, runtime) => runtime.text(runtime.bind(() => instance.label)),
      }, injector, createHost(), { label: 'Save' });
    });
    expect(mounts).toBe(1);
    stop();
    injector.destroy();
  });
});
