import { describe, expect, it } from 'vitest';
import { checkGtpl, emitGtplTemplateWithSourceMap } from '../../../compiler/src/index.js';
import { Component, Input, Output, Pipe } from '../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../shared/src/events/event-emitter.js';
import { InjectionToken, inject } from '../di/injector.js';
import type { GtplRenderHost } from '../rendering/gtpl-runtime.js';
import { bootstrapApplication } from './bootstrap.js';

type Node = { readonly kind: string; readonly attributes?: Readonly<Record<string, unknown>>; readonly children?: readonly Node[]; readonly value?: unknown };

function createHost(): GtplRenderHost<Node> {
  const callbacks = new Map<Node, Array<() => void>>();
  return {
    destroy: (node) => { for (const callback of callbacks.get(node) ?? []) callback(); callbacks.delete(node); },
    onDestroy: (node, callback) => { callbacks.set(node, [...(callbacks.get(node) ?? []), callback]); },
    element: (name, attributes, child) => ({ kind: name, attributes, children: child ? [child] : [] }),
    text: (value) => ({ kind: 'text', value: typeof value === 'string' ? value : value.get() }),
    fragment: (children) => ({ kind: 'fragment', children }),
    repeat: (state) => ({ kind: 'repeat', value: state.get() }),
    conditional: (condition, render, fallback) => condition.get() ? render(condition.get()) : fallback(),
    switch: (_value, _cases, renderDefault) => renderDefault?.() ?? { kind: 'fragment', children: [] },
  };
}

/** Compiles a template the way `gef build` does, returning the AOT render function. */
function aot(template: string, componentMembers: readonly string[], components: readonly { selector: string; inputs?: string[]; outputs?: string[] }[] = []): (...args: any[]) => unknown {
  const checked = checkGtpl(template, { componentMembers, components });
  expect(checked.diagnostics).toEqual([]);
  const { code } = emitGtplTemplateWithSourceMap(checked.nodes, { componentMembers, source: 'inline.gtpl' });
  return new Function(`return ${code};`)() as (...args: any[]) => unknown;
}

const read = (node: Node | undefined, attribute: string): unknown => {
  const value = node?.attributes?.[attribute];
  return typeof value === 'object' && value !== null && 'get' in value ? (value as { get(): unknown }).get() : value;
};

describe('bootstrapApplication', () => {
  it('mounts an AOT-compiled standalone root with its imported children, pipes and providers', () => {
    const TITLE = new InjectionToken<string>('title');
    const events: string[] = [];

    class UpperPipe { transform(value: unknown): string { return String(value).toUpperCase(); } }
    Pipe({ name: 'upper' })(UpperPipe);

    class ChildComponent {
      name = '';
      readonly picked = new EventEmitter<string>();
      ngOnInit(): void { events.push(`child init ${this.name}`); }
    }
    Input()(ChildComponent.prototype, 'name');
    Output()(ChildComponent.prototype, 'picked');
    Component({
      selector: 'app-child',
      template: '<Label [text]="name | upper" />',
      imports: [UpperPipe],
      ɵrender: aot('<Label [text]="name | upper" />', ['name', 'picked']),
    })(ChildComponent);

    class AppComponent {
      readonly title = inject(TITLE);
      ngOnInit(): void { events.push('root init'); }
      ngOnDestroy(): void { events.push('root destroy'); }
      onPicked(value: string): void { events.push(`picked ${value}`); }
    }
    const template = '<Box><app-child [name]="title" (picked)="onPicked($event)" /></Box>';
    Component({
      selector: 'app-root',
      template,
      imports: [ChildComponent],
      ɵrender: aot(template, ['title', 'onPicked'], [{ selector: 'app-child', inputs: ['name'], outputs: ['picked'] }]),
    })(AppComponent);

    const app = bootstrapApplication(AppComponent, { host: createHost(), providers: [{ provide: TITLE, useValue: 'gef' }] });

    expect(app.component.instance.title).toBe('gef');
    const label = app.node.children?.[0];
    expect(label?.kind).toBe('Label');
    expect(read(label, 'text')).toBe('GEF');
    expect(events).toEqual(['root init', 'child init gef']);
    app.destroy();
    expect(events).toContain('root destroy');
  });

  it('mounts the router outlet when routes are configured', () => {
    class AppComponent {}
    Component({ selector: 'app-root', template: '<Label />', ɵrender: aot('<Label text="home" />', []) })(AppComponent);
    const app = bootstrapApplication(AppComponent, { host: createHost(), router: { initialUrl: '/', routes: [{ path: '/' }] } });
    expect(app.router?.currentRoute?.path).toBe('/');
    app.destroy();
  });

  it('explains that templates are compiled by gef build', () => {
    class AppComponent {}
    Component({ selector: 'app-root', template: '<Label />' })(AppComponent);
    expect(() => bootstrapApplication(AppComponent, { host: createHost() })).toThrow(/gef build/);
  });
});

