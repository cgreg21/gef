import { describe, expect, it, vi } from 'vitest';
import { Injector } from '../di/injector.js';
import { mountComponent } from './component-ref.js';
import { viewChild, viewChildren } from './view-queries.js';
import { resource } from '../reactivity/resource.js';
import { effect, signal } from '../reactivity/signal.js';
import type { GtplRenderHost } from '../rendering/gtpl-runtime.js';

type Node = { kind: string; destroyed?: boolean; children?: Node[] };

function createHost(): GtplRenderHost<Node> {
  const cleanups = new Map<Node, Array<() => void>>();
  const destroy = (node: Node): void => {
    node.destroyed = true;
    for (const child of node.children ?? []) destroy(child);
    for (const cleanup of cleanups.get(node) ?? []) cleanup();
  };
  return {
    destroy,
    onDestroy: (node, callback) => { cleanups.set(node, [...(cleanups.get(node) ?? []), callback]); },
    element: (name, _attributes, child) => ({ kind: name, children: child ? [child] : [] }),
    text: () => ({ kind: 'text' }),
    fragment: (children) => ({ kind: 'fragment', children: [...children] }),
    repeat: () => ({ kind: 'repeat' }),
    conditional: (condition, render, fallback) => {
      const node: Node = { kind: 'if', children: [] };
      effect(() => {
        const value = condition.get();
        for (const child of node.children!) destroy(child);
        node.children = [value ? render(value) : fallback()];
      });
      return node;
    },
    switch: () => ({ kind: 'switch' }),
  };
}

describe('view queries', () => {
  it('are set when onViewInit runs', () => {
    const calls: unknown[] = [];
    class Form {
      readonly entry = viewChild<Node>('entry');
      onInit(): void { calls.push(this.entry()); }
      onViewInit(): void { calls.push(this.entry()?.kind); }
    }
    mountComponent<Form, Node>({
      create: () => new Form(),
      render: (_form, runtime) => runtime.element('GtkEntry', { '#entry': true }, undefined),
    }, new Injector(), createHost());
    expect(calls).toEqual([undefined, 'GtkEntry']);
  });

  it('finds #references in the component template and follows @if', () => {
    const shown = signal(true);
    class Form {
      readonly entry = viewChild<Node>('entry');
      readonly labels = viewChildren<Node>('label');
      readonly missing = viewChild.required<Node>('missing');
      readonly shown = shown;
    }
    const injector = new Injector();
    const ref = mountComponent({
      create: () => new Form(),
      render: (instance, runtime) => runtime.fragment([
        runtime.element('GtkEntry', { '#entry': true, placeholder: 'Name' }, undefined),
        runtime.element('GtkLabel', { '#label': true }, undefined),
        runtime.if(runtime.bind(() => instance.shown()), () => runtime.element('GtkLabel', { '#label': true }, undefined)),
      ]),
    }, injector, createHost());

    expect(ref.instance.entry()?.kind).toBe('GtkEntry');
    expect(ref.instance.labels()).toHaveLength(2);
    expect(() => ref.instance.missing()).toThrow('matched no element');
    expect(ref.refs()).toEqual({ entry: ref.instance.entry(), label: ref.instance.labels()[0] });
    shown.set(false);
    expect(ref.instance.labels()).toHaveLength(1);
    ref.destroy();
    expect(ref.instance.entry()).toBeUndefined();
    injector.destroy();
  });

  it('does not pass #references to the renderer as attributes', () => {
    const seen: Array<Record<string, unknown>> = [];
    const host = createHost();
    host.element = (name, attributes) => { seen.push({ ...attributes }); return { kind: name }; };
    const injector = new Injector();
    const ref = mountComponent({
      create: () => ({}),
      render: (_instance, runtime) => runtime.element('GtkEntry', { '#entry': true, text: 'a' }, undefined),
    }, injector, host);
    expect(seen).toEqual([{ text: 'a' }]);
    ref.destroy();
    injector.destroy();
  });
});

describe('resource', () => {
  it('loads when its parameters change and ignores stale responses', async () => {
    const id = signal<number | undefined>(1);
    const pending = new Map<number, (value: string) => void>();
    const loader = vi.fn(({ params }: { params: number }) => new Promise<string>((resolve) => { pending.set(params, resolve); }));
    const user = resource({ params: () => id(), loader });

    expect(user.status()).toBe('loading');
    expect(user.isLoading()).toBe(true);
    id.set(2);
    pending.get(1)!('stale');
    pending.get(2)!('Grace');
    await Promise.resolve();
    await Promise.resolve();
    expect(user.value()).toBe('Grace');
    expect(user.status()).toBe('resolved');

    id.set(undefined);
    expect(user.status()).toBe('idle');
    user.set('local');
    expect(user.status()).toBe('local');
    expect(user.hasValue()).toBe(true);
    user.destroy();
    id.set(3);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('reports loader errors and reloads on demand', async () => {
    let fail = true;
    const data = resource({ loader: async () => { if (fail) throw new Error('offline'); return 42; } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(data.status()).toBe('error');
    expect((data.error() as Error).message).toBe('offline');
    fail = false;
    data.reload();
    expect(data.status()).toBe('loading');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(data.value()).toBe(42);
    data.destroy();
  });

  it('is destroyed with the component that owns it', () => {
    const abort = vi.fn();
    const injector = new Injector();
    const ref = mountComponent({
      create: () => ({
        data: resource({ loader: ({ abortSignal }) => new Promise<number>(() => { abortSignal?.addEventListener('abort', abort); }) }),
      }),
      render: (_instance, runtime) => runtime.text('x'),
    }, injector, createHost());
    ref.destroy();
    expect(abort).toHaveBeenCalledTimes(1);
    injector.destroy();
  });
});

describe('@defer', () => {
  it('renders the placeholder, then the content on idle, on timer and when a condition holds', async () => {
    const { createGtplRenderRuntime } = await import('../rendering/gtpl-runtime.js');
    const host = createHost();
    const runtime = createGtplRenderRuntime(host);
    const ready = signal(false);
    const idle = runtime.defer({ idle: true }, () => ({ kind: 'content' }), () => ({ kind: 'placeholder' }));
    const timer = runtime.defer({ timer: 20 }, () => ({ kind: 'content' }));
    const when = runtime.defer({ when: runtime.bind(() => ready()) }, () => ({ kind: 'content' }), () => ({ kind: 'placeholder' }));
    const immediate = runtime.defer({ immediate: true }, () => ({ kind: 'content' }));

    expect(idle.children![0]!.kind).toBe('placeholder');
    expect(timer.children![0]!.kind).toBe('fragment');
    expect(immediate.kind).toBe('content');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(idle.children![0]!.kind).toBe('content');
    expect(timer.children![0]!.kind).toBe('fragment');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(timer.children![0]!.kind).toBe('content');

    expect(when.children![0]!.kind).toBe('placeholder');
    ready.set(true);
    expect(when.children![0]!.kind).toBe('content');
    ready.set(false);
    expect(when.children![0]!.kind).toBe('content');
  });

  it('cancels a pending trigger when the block is destroyed', async () => {
    const { createGtplRenderRuntime } = await import('../rendering/gtpl-runtime.js');
    const host = createHost();
    const render = vi.fn(() => ({ kind: 'content' }));
    const node = createGtplRenderRuntime(host).defer({ timer: 10 }, render);
    host.destroy(node);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(render).not.toHaveBeenCalled();
  });
});
