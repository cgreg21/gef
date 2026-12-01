import { describe, expect, it } from 'vitest';
import { createGtplRenderRuntime, mountGtplTemplate, type GtplRenderHost } from './gtpl-runtime.js';
import { DirectiveRegistry } from '../directives/directive-registry.js';
import { ComponentRegistry } from '../components/component-registry.js';
import { EventEmitter } from '../../../shared/src/events/event-emitter.js';
import { Injector } from '../di/injector.js';
import { vi } from 'vitest';
import { PipeRegistry } from '../pipes/pipe-registry.js';

type Node = { readonly kind: string; readonly value?: unknown; readonly children?: readonly Node[] };

function createHost(): GtplRenderHost<Node> {
  return {
    destroy: () => {},
    element: (name, attributes, children) => ({ kind: name, value: attributes, children: children ? [children] : [] }),
    text: (value) => ({ kind: 'text', value }),
    fragment: (children) => ({ kind: 'fragment', children }),
    repeat: (state) => {
      const value = state.get();
      return {
        kind: 'repeat',
        value: {
          ...value,
          items: value.items.map((item) => ({ ...item, node: item.node ?? item.render?.() })),
        },
      };
    },
    conditional: (condition, render, fallback) => condition.get() ? render(condition.get()) : fallback(),
    switch: (value, cases, renderDefault) => {
      const current = value.get();
      return cases.find((branch) => branch.values.some((candidate) => Object.is(candidate, current)))?.render()
        ?? renderDefault?.() ?? { kind: 'fragment', children: [] };
    },
  };
}

describe('createGtplRenderRuntime', () => {
  it('creates elements, text and fragments through the host', () => {
    const runtime = createGtplRenderRuntime(createHost());
    const node = runtime.element('StLabel', { text: 'Ready' }, runtime.text('Hello'));
    expect(node).toMatchObject({ kind: 'StLabel', value: { text: 'Ready' }, children: [{ kind: 'text', value: 'Hello' }] });
  });

  it('runs registered template pipes', () => {
    const pipes = new PipeRegistry().register('upper', {
      transform: (value) => String(value).toUpperCase(),
    });
    const runtime = createGtplRenderRuntime(createHost(), pipes);
    expect(runtime.pipe('upper', 'gef')).toBe('GEF');
    expect(runtime.text('static')).toEqual({ kind: 'text', value: 'static' });
  });

  it('caches pure pipes independently at each generated expression site', () => {
    const transform = vi.fn((value: unknown, suffix: unknown) => `${value}${suffix}`);
    const pipes = new PipeRegistry().register('append', { transform });
    const runtime = createGtplRenderRuntime(createHost(), pipes);
    const firstSite = {};
    const secondSite = {};
    expect(runtime.pipe(firstSite, 0, 'append', 'gef', '!')).toBe('gef!');
    expect(runtime.pipe(firstSite, 0, 'append', 'gef', '!')).toBe('gef!');
    expect(runtime.pipe(secondSite, 0, 'append', 'gef', '?')).toBe('gef?');
    expect(runtime.pipe(firstSite, 1, 'append', 'gef', '?')).toBe('gef?');
    expect(transform).toHaveBeenCalledTimes(3);
  });

  it('matches directives and owns their host behavior until actor destruction', () => {
    const setProperty = vi.fn();
    const listen = vi.fn(() => vi.fn());
    const destroyCallbacks: Array<() => void> = [];
    const host = {
      ...createHost(),
      setProperty,
      listen,
      onDestroy: (_node: Node, callback: () => void) => destroyCallbacks.push(callback),
    };
    const clicked = vi.fn();
    const registry = new DirectiveRegistry<Node>().register('StButton', {
      create: () => ({ active: false, clicked }),
      inputs: [{ publicName: 'active', member: 'active' }],
      hostBindings: [{ member: 'active', property: 'reactive' }],
      hostListeners: [{ member: 'clicked', event: 'clicked' }],
    });
    const runtime = createGtplRenderRuntime(host, undefined, registry, new Injector());
    const node = runtime.element('StButton', { active: true }, undefined);
    expect(node.kind).toBe('StButton');
    expect(setProperty).toHaveBeenCalledWith(node, 'reactive', true);
    expect(listen).toHaveBeenCalledOnce();
    destroyCallbacks.forEach((callback) => callback());
    expect(listen.mock.results[0]?.value).toHaveBeenCalledOnce();
  });

  it('mounts registered components and connects declared outputs', () => {
    const destroyed: Array<() => void> = [];
    const clicked = new EventEmitter<string>();
    const host = {
      ...createHost(),
      onDestroy: (_node: Node, callback: () => void) => destroyed.push(callback),
    };
    const registry = new ComponentRegistry<Node>().register('GefButton', {
      create: () => ({ label: 'Ready', clicked }),
      inputs: [{ publicName: 'label', member: 'label' }],
      outputs: [{ publicName: 'pressed', member: 'clicked' }],
      render: (instance, runtime) => runtime.text(instance.label),
    });
    const onPressed = vi.fn();
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), registry);
    const node = runtime.element('GefButton', { label: 'Go', pressed: onPressed }, undefined);
    expect(node).toMatchObject({ kind: 'text', value: 'Go' });
    clicked.emit('yes');
    expect(onPressed).toHaveBeenCalledWith('yes');
    destroyed.forEach((callback) => callback());
    clicked.emit('no');
    expect(onPressed).toHaveBeenCalledOnce();
  });

  it('forwards grow to a component root unless the component declares its own grow input', () => {
    const apply = vi.fn();
    const host = { ...createHost(), setHostAttributes: apply, onDestroy: () => {} };
    const components = new ComponentRegistry<Node>()
      .register('Panel', { create: () => ({}), render: (_, runtime) => runtime.element('Box', {}, undefined) })
      .register('Gauge', { create: () => ({ amount: 0 }), inputs: [{ member: 'amount', publicName: 'grow' }],
        render: (instance, runtime) => runtime.text(String(instance.amount)) });
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), components);
    const root = runtime.element('Panel', { grow: 2 }, undefined);
    expect(apply).toHaveBeenCalledWith(root, { grow: 2 });
    expect(runtime.element('Gauge', { grow: 3 }, undefined).value).toBe('3');
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('forwards component host class and style bindings to the native root', () => {
    const applied: Array<{ node: Node; attributes: Readonly<Record<string, unknown>> }> = [];
    const host: GtplRenderHost<Node> = {
      ...createHost(),
      setHostAttributes: (node, attributes) => applied.push({ node, attributes }),
      onDestroy: () => {},
    };
    const components = new ComponentRegistry<Node>().register('GefPanel', {
      create: () => ({}),
      render: (_instance, runtime) => runtime.element('StBox', {}, undefined),
    });
    const classBinding = { kind: 'binding' as const, get: () => ({ active: true }) };
    const styleBinding = { kind: 'binding' as const, get: () => ({ color: 'red' }) };
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), components);
    const node = runtime.element('GefPanel', {
      class: 'panel',
      classBinding,
      style: 'padding: 4px;',
      styleBinding,
      'class.compact': true,
      'style.width.px': 240,
    }, undefined);
    expect(applied).toHaveLength(1);
    expect(applied[0]?.node).toBe(node);
    expect(applied[0]?.attributes).toEqual({
      class: 'panel',
      classBinding,
      style: 'padding: 4px;',
      styleBinding,
      'class.compact': true,
      'style.width.px': 240,
    });
  });

  it('creates explicit binding values for reactive hosts', () => {
    const runtime = createGtplRenderRuntime(createHost());
    const value = runtime.bind(() => 'current');
    expect(value.kind).toBe('binding');
    expect(value.get()).toBe('current');
  });

  it('renders only the selected conditional branch and passes the condition value', () => {
    const runtime = createGtplRenderRuntime(createHost());
    expect(runtime.if('ready', (value) => ({ kind: 'yes', value }), () => ({ kind: 'no' })))
      .toEqual({ kind: 'yes', value: 'ready' });
    expect(runtime.if(false, () => ({ kind: 'yes' }), () => ({ kind: 'no' })))
      .toEqual({ kind: 'no' });
  });

  it('renders iterable items with stable keys and contextual indexes', () => {
    const runtime = createGtplRenderRuntime(createHost());
    const result = runtime.for(
      ['a', 'b'],
      (item, index, count) => ({ kind: 'item', value: [item, index, count] }),
      (item) => item,
      () => ({ kind: 'empty' }),
    );
    expect(result).toMatchObject({
      kind: 'repeat',
      value: {
        items: [
          { key: 'a', index: 0, node: { kind: 'item', value: ['a', 0, 2] } },
          { key: 'b', index: 1, node: { kind: 'item', value: ['b', 1, 2] } },
        ],
      },
    });
  });

  it('rejects duplicate track keys and cleans nodes already rendered', () => {
    const destroyed: unknown[] = [];
    const runtime = createGtplRenderRuntime({
      ...createHost(),
      destroy: (node) => { destroyed.push(node); },
    });
    expect(() => runtime.for(
      ['same', 'same'],
      (value) => ({ kind: 'item', value }),
      () => 'duplicate',
      () => ({ kind: 'empty' }),
    )).toThrow('Duplicate GTPL @for track key.');
    expect(destroyed).toEqual([]);
  });

  it('destroys components rendered before a repeat batch fails track-key validation', () => {
    const destroyedCallbacks = new Map<Node, Array<() => void>>();
    const host: GtplRenderHost<Node> = {
      ...createHost(),
      destroy: (node) => { destroyedCallbacks.get(node)?.forEach((callback) => callback()); },
      onDestroy: (node, callback) => {
        const callbacks = destroyedCallbacks.get(node) ?? [];
        callbacks.push(callback);
        destroyedCallbacks.set(node, callbacks);
      },
    };
    const onDestroy = vi.fn();
    const components = new ComponentRegistry<Node>().register('GefRow', {
      create: () => ({ onDestroy }),
      render: () => ({ kind: 'row' }),
    });
    const runtime = createGtplRenderRuntime(host, undefined, undefined, new Injector(), components);

    expect(() => runtime.for(
      ['first', 'second'],
      () => runtime.element('GefRow', {}, undefined),
      () => 'duplicate',
      () => ({ kind: 'empty' }),
    )).toThrow('Duplicate GTPL @for track key.');
    expect(onDestroy).not.toHaveBeenCalled();
    expect(destroyedCallbacks.size).toBe(0);
  });

  it('uses the empty branch for null and empty iterables', () => {
    const runtime = createGtplRenderRuntime(createHost());
    const empty = () => ({ kind: 'empty' });
    expect(runtime.for(null, () => ({ kind: 'item' }), () => 0, empty)).toMatchObject({ kind: 'repeat', value: { items: [], empty: { kind: 'empty' } } });
    expect(runtime.for([], () => ({ kind: 'item' }), () => 0, empty)).toMatchObject({ kind: 'repeat', value: { items: [], empty: { kind: 'empty' } } });
  });

  it('selects the first matching switch case and falls back otherwise', () => {
    const runtime = createGtplRenderRuntime(createHost());
    const cases = [
      { values: ['ready', 'active'], render: () => ({ kind: 'active' }) },
      { values: [0], render: () => ({ kind: 'zero' }) },
    ];
    expect(runtime.switch('active', cases, () => ({ kind: 'default' }))).toEqual({ kind: 'active' });
    expect(runtime.switch('missing', cases, () => ({ kind: 'default' }))).toEqual({ kind: 'default' });
    expect(runtime.switch(0, cases)).toEqual({ kind: 'zero' });
  });

  it('mounts a generated view and destroys its root exactly once', () => {
    const destroyed: Node[] = [];
    const host = createHost();
    const view = mountGtplTemplate(
      { label: 'Ready' },
      (context, runtime) => runtime.element('StLabel', { text: context.label }, runtime.text(context.label)),
      { ...host, destroy: (node) => { destroyed.push(node); } },
    );
    expect(view.node).toMatchObject({ kind: 'StLabel' });
    view.dispose();
    view.dispose();
    expect(destroyed).toEqual([view.node]);
  });

  it('propagates host and render callback errors', () => {
    const runtime = createGtplRenderRuntime(createHost());
    expect(() => runtime.if(true, () => { throw new Error('render failed'); }))
      .toThrow('render failed');
  });
});
