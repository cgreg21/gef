import { describe, expect, it } from 'vitest';
import { emitGtplTemplate, emitGtplTemplateWithSourceMap } from './template.js';
import { parseGtpl } from '../parser/parser.js';
import { lowerGtplStructuralDirectives } from '../lowering/structural.js';
import { createGtplRenderRuntime, mountGtplTemplate, signal, type GtplRenderHost } from '../../../../runtime/src/index.js';

function emit(source: string, componentMembers: string[] = []): string {
  const parsed = parseGtpl(source);
  expect(parsed.diagnostics).toEqual([]);
  return emitGtplTemplate(parsed.nodes, { componentMembers });
}

function compact(source: string): string {
  return source.replace(/\s+/g, ' ');
}


describe('emitGtplTemplate', () => {
  it('emits a v3 source map for top-level template nodes', () => {
    const source = '<StLabel />\n<StButton />';
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, {
      source: 'view.gtpl',
      sourceContent: source,
      file: 'view.js',
    });
    expect(generated.code).toBe(emitGtplTemplate(parsed.nodes));
    expect(generated.map).toMatchObject({
      version: 3,
      file: 'view.js',
      sources: ['view.gtpl'],
      sourcesContent: [source],
      names: [],
    });
    expect(generated.map.mappings.split(/[;,]/).filter(Boolean)).toHaveLength(2);
    expect(generated.map.mappings).not.toBe('');
  });


  it('formats generated JavaScript across lines and maps the generated positions', () => {
    const source = '<StBox><StLabel>{{name}}</StLabel></StBox>';
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, { source: 'view.gtpl' });
    expect(generated.code).toContain('\n');
    expect(generated.code).toMatch(/=> \{\n\s+const \$__gefPipeSites = \{\};\n\s+return/);
    expect(generated.map.mappings.split(';').length).toBeGreaterThan(1);
    expect(generated.code).not.toContain('__GEF_MAP_');
  });

  it('maps nested elements and their text nodes', () => {
    const source = `<StBox>
  <StLabel>{{name}}</StLabel>
</StBox>`;
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, { source: 'view.gtpl' });
    expect(generated.map.mappings.split(/[;,]/).filter(Boolean)).toHaveLength(4);
    expect(generated.code).not.toContain('__GEF_MAP_');
    expect(generated.map.mappings).not.toBe('');
  });


  it('maps interpolation and expression-bound attribute source positions', () => {
    const source = '<StLabel [visible]="ready && enabled">{{user.name}}</StLabel>';
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, { source: 'view.gtpl' });
    // Element, text node, three binding AST nodes and two interpolation AST nodes.
    expect(generated.map.mappings.split(/[;,]/).filter(Boolean)).toHaveLength(7);
    expect(generated.code).not.toContain('__GEF_MAP_');
  });


  it('maps expressions in control-flow blocks to their source positions', () => {
    const source = '@let title = heading;\\n@if (visible) { {{title}} }\\n@for (item of items; track item.id) { {{item.name}} }\\n@switch (state) { @case ("ready") { Ready } }';
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, { source: 'view.gtpl' });
    // Four block expressions, two interpolations, and their rendered template nodes.
    expect(generated.map.mappings.split(/[;,]/).filter(Boolean).length).toBeGreaterThanOrEqual(10);
    expect(generated.code).not.toContain('__GEF_MAP_');
  });

  it('maps nested expression AST nodes independently', () => {
    const source = '<StLabel [visible]="ready && user.isActive(name)">{{user.profile.name}}</StLabel>';
    const parsed = parseGtpl(source);
    expect(parsed.diagnostics).toEqual([]);
    const generated = emitGtplTemplateWithSourceMap(parsed.nodes, { source: 'view.gtpl' });
    expect(generated.map.mappings.split(/[;,]/).filter(Boolean).length).toBeGreaterThan(10);
    expect(generated.code).not.toContain('__GEF_MAP_');
  });

  it('ignores formatting whitespace between native child widgets', () => {
    const parsed = parseGtpl(`<AdwPreferencesPage>
  <AdwPreferencesGroup>
    <AdwActionRow title="General" />
  </AdwPreferencesGroup>
</AdwPreferencesPage>`);
    expect(parsed.diagnostics).toEqual([]);
    const source = emitGtplTemplate(parsed.nodes);
    expect(source).not.toContain('runtime.fragment');
    expect(source).toContain('runtime.element("AdwPreferencesGroup"');
    expect(source).toContain('runtime.element("AdwActionRow"');
  });

  it('ignores formatting whitespace around control-flow blocks between widgets', () => {
    const parsed = parseGtpl(`<Flex>
  <StLabel text="a" />
  @if (shown) {
    <StIcon />
  }
  @for (item of items; track item) {
    <StLabel [text]="item" />
  }
  @switch (mode) {
    @case ('x') { <StLabel text="x" /> }
  }
</Flex>`);
    expect(parsed.diagnostics).toEqual([]);
    expect(emitGtplTemplate(parsed.nodes)).not.toContain('runtime.text(');
  });

  it('keeps whitespace next to control-flow blocks inside text content', () => {
    const output = emit('<StLabel>Hello @if (shown) {world}</StLabel>');
    expect(output).toContain('runtime.text("Hello ")');
  });

  it('preserves whitespace that belongs to text content', () => {
    const output = emit('<StLabel>\\n  Hello\\n</StLabel>');
    expect(output).toContain('\\\\n  Hello\\\\n');
  });

  it('preserves whitespace around inline child widgets', () => {
    const output = emit('<StLabel>Before\\n  <StIcon />\\nAfter</StLabel>');
    expect(output).toContain('\\\\n  ');
    expect(output).toContain('\\\\nAfter');
  });

  it('treats free template identifiers as context members by default', () => {
    const parsed = parseGtpl('<StLabel>{{name}}</StLabel>');
    expect(parsed.diagnostics).toEqual([]);
    expect(emitGtplTemplate(parsed.nodes)).toContain('ctx.name');
  });

  it('keeps built-in globals unqualified while resolving context members', () => {
    const parsed = parseGtpl('<StLabel>{{String(name)}}</StLabel>');
    expect(parsed.diagnostics).toEqual([]);
    expect(emitGtplTemplate(parsed.nodes)).toContain('String(ctx.name)');
  });

  it('emits stable, distinct identifiers for pure pipe expression sites', () => {
    const output = emit(`@let first = value | append:"!"; @let second = value | append:"?"; <StLabel>{{first}} {{second}}</StLabel>`, ['value']);
    expect(output).toContain('const $__gefPipeSites = {};');
    expect(output).toContain('runtime.pipe($__gefPipeSites,');
    const sites = [...output.matchAll(/runtime\.pipe\(\$__gefPipeSites, ("[^"]+"),/g)].map((match) => match[1]);
    expect(sites).toHaveLength(2);
    expect(new Set(sites).size).toBe(2);
  });

  it('emits elements, static attributes and interpolated text', () => {
    const output = emit('<label class="title">Hello {{name}}</label>', ['name']);
    expect(output).toContain('runtime.element("label"');
    expect(output).toContain('"class": "title"');
    expect(compact(output)).toContain(`runtime.text(runtime.bind(() => "Hello " + String(ctx.name ?? '')))`);
  });

  it('emits object literals and resolves every class/style expression identifier', () => {
    const output = emit('<StLabel [class]="{ active: isActive, disabled: isDisabled }" [style]="{ color: textColor }" />', ['isActive', 'isDisabled', 'textColor']);
    expect(output).toContain('"active": ctx.isActive');
    expect(output).toContain('"disabled": ctx.isDisabled');
    expect(output).toContain('"color": ctx.textColor');
  });

  it('emits routerLink property bindings as runtime bindings', () => {
    const output = emit('<StButton [routerLink]="profileUrl" />', ['profileUrl']);
    expect(compact(output)).toContain('"routerLink": runtime.bind(() => ctx.profileUrl)');
  });

  it('emits property bindings and event callbacks', () => {
    const output = emit('<button [sensitive]="enabled" (clicked)="activate()">Go</button>', ['enabled', 'activate']);
    expect(compact(output)).toContain('"sensitive": runtime.bind(() => ctx.enabled)');
    expect(compact(output)).toContain('"clicked": ($event) => (ctx.activate())');
  });

  it('emits if/else, for/empty, switch and let control flow', () => {
    const output = emit(`@let title = heading;
@if (visible; as shown) { <label>{{shown}}</label> } @else { <label>Hidden</label> }
@for (item of items; track item.id; let i = $index) { @let label = item.name; <label>{{label}} {{i}}</label> } @empty { Empty }
@switch (state) { @case ("ready") { Ready } @default { Wait } }`, ['heading', 'visible', 'items', 'state']);
    expect(compact(output)).toContain('const $__gefLet0 = () => ctx.heading');
    expect(compact(output)).toContain('runtime.if(runtime.bind(() => ctx.visible)');
    expect(compact(output)).toContain('runtime.for( runtime.bind(() => ctx.items)');
    expect(compact(output)).toContain('$registerUpdate((nextItem, nextIndex, nextCount) =>');
    expect(compact(output)).toContain('item = nextItem');
    expect(compact(output)).toContain('i = $index');
    expect(compact(output)).toContain('return (item.id)');
    expect(compact(output)).toContain('runtime.switch(runtime.bind(() => ctx.state)');
  });

  it('evaluates an aliased if condition once and renders only the selected branch', () => {
    const output = emit('@if (getValue(); as value) { {{value}} } @else { fallback }', ['getValue']);
    const render = new Function(`return ${output}`)() as (ctx: unknown, runtime: unknown) => unknown;
    let calls = 0;
    const runtime = {
      fragment: (children: unknown[]) => children,
      text: (value: string | { get: () => unknown }) => typeof value === 'string' ? value : String(value.get()),
      bind: (get: () => unknown) => ({ kind: 'binding', get }),
      if: (condition: unknown, yes: (value: unknown) => unknown, no: () => unknown) => {
        const value = typeof condition === 'object' && condition !== null && 'get' in condition
          ? (condition.get as () => unknown)() : condition;
        return value ? yes(value) : no();
      },
    };
    expect(render({ getValue: () => { calls += 1; return 'ready'; } }, runtime)).toBe('ready ');
    expect(calls).toBe(1);
  });

  it('re-evaluates @let values in bindings, interpolations and event handlers when signals change', () => {
    type Node = { kind: string; value?: unknown; children?: readonly Node[] };
    const parsed = parseGtpl('@let title = heading.get();\n@let message = "Hello " + title;\n<StLabel [text]="message" (clicked)="select(message)">{{title}}</StLabel>');
    expect(parsed.diagnostics).toEqual([]);
    const source = emitGtplTemplate(parsed.nodes);
    const render = new Function(`return ${source}`)() as (context: unknown, runtime: unknown) => Node;
    const heading = signal('GEF');
    const selected: string[] = [];
    const host: GtplRenderHost<Node> = {
      destroy: () => {},
      element: (kind, attributes, children) => ({ kind, value: attributes, children: children ? [children] : [] }),
      text: (value) => ({ kind: 'text', value }),
      fragment: (children) => ({ kind: 'fragment', children }),
      repeat: (state) => ({ kind: 'repeat', value: state.get() }),
      conditional: (condition, renderBranch, fallback) => condition.get() ? renderBranch(condition.get()) : fallback(),
      switch: (value, cases, renderDefault) => cases.find((branch) => branch.values.includes(value.get()))?.render()
        ?? renderDefault?.() ?? { kind: 'fragment', children: [] },
    };
    const view = mountGtplTemplate({ heading, select: (value: string) => selected.push(value) }, render, host);
    const label = view.node.kind === 'fragment'
      ? view.node.children?.find((child) => child.kind === 'StLabel')
      : view.node;
    expect(label).toBeDefined();
    const attributes = label!.value as { text: { get: () => string }; clicked: () => void };
    const text = label!.children?.[0]?.value as { get: () => string };
    expect(attributes.text.get()).toBe('Hello GEF');
    expect(text.get()).toBe('GEF');
    attributes.clicked();
    heading.set('Framework');
    expect(attributes.text.get()).toBe('Hello Framework');
    expect(text.get()).toBe('Framework');
    attributes.clicked();
    expect(selected).toEqual(['Hello GEF', 'Hello Framework']);
    view.dispose();
  });

  it('keeps @let getters scoped and resolves earlier declarations in later ones', () => {
    const output = emit('@let title = heading; @if (visible) { @let message = title + suffix; <StLabel [text]="message" /> }', ['heading', 'visible', 'suffix']);
    expect(output).toContain('const $__gefLet0 = () => ctx.heading');
    expect(output).toContain('const $__gefLet1 = () => ($__gefLet0() + ctx.suffix)');
    expect(output).toContain('"text": runtime.bind(() => $__gefLet1())');
  });

  it('emits lowered two-way bindings as a property and event callback', () => {
    const parsed = parseGtpl('<GefSlider [(value)]="volume" />');
    const lowered = lowerGtplStructuralDirectives(parsed.nodes);
    expect(lowered.diagnostics).toEqual([]);
    const output = emitGtplTemplate(lowered.nodes, { componentMembers: ['volume'] });
    expect(compact(output)).toContain('"value": runtime.bind(() => { const $gefTarget = ctx.volume;');
    expect(compact(output)).toContain('$gefTarget.set($event); else (ctx.volume = $event); }');
  });

  it('emits #references as template reference markers', () => {
    const parsed = parseGtpl('<GtkEntry #search placeholder="Find" />');
    const output = emitGtplTemplate(lowerGtplStructuralDirectives(parsed.nodes).nodes);
    expect(compact(output)).toContain('"#search": true');
    expect(compact(output)).toContain('"placeholder": "Find"');
  });

  it('binds [(x)] to a plain member or to a writable signal', () => {
    const parsed = parseGtpl('<GefSlider [(value)]="volume" /><GefSlider [(value)]="level" />');
    const lowered = lowerGtplStructuralDirectives(parsed.nodes);
    const source = emitGtplTemplate(lowered.nodes, { componentMembers: ['volume', 'level'] });
    const render = new Function(`return ${source}`)() as (context: object, runtime: unknown) => unknown;
    const elements: Array<Record<string, unknown>> = [];
    const runtime = createGtplRenderRuntime<object>({
      destroy: () => {},
      element: (_name, attributes) => { elements.push(attributes as Record<string, unknown>); return {}; },
      text: () => ({}),
      fragment: () => ({}),
      repeat: () => ({}),
      conditional: () => ({}),
      switch: () => ({}),
    });
    const context = { volume: 3, level: signal(7) };
    render(context, runtime);
    const [plain, writable] = elements as Array<{ value: { get(): unknown }; valueChange(value: unknown): void }>;
    expect(plain!.value.get()).toBe(3);
    expect(writable!.value.get()).toBe(7);
    plain!.valueChange(4);
    writable!.valueChange(8);
    expect(context.volume).toBe(4);
    expect(context.level()).toBe(8);
    expect(writable!.value.get()).toBe(8);
  });

  it('runs generated template source through the runtime and host', () => {
    type Node = { kind: string; value?: unknown; children?: readonly Node[] };
    const parsed = parseGtpl('<StLabel class="title">Hello {{name}}</StLabel>');
    const lowered = lowerGtplStructuralDirectives(parsed.nodes);
    const source = emitGtplTemplate(lowered.nodes, { componentMembers: ['name'] });
    const render = new Function(`return ${source}`)() as (context: { name: string }, runtime: unknown) => Node;
    const host: GtplRenderHost<Node> = {
      destroy: () => {},
      element: (kind, value, children) => ({ kind, value, children: children ? [children] : [] }),
      text: (value) => ({ kind: 'text', value: typeof value === 'string' ? value : value.get() }),
      fragment: (children) => ({ kind: 'fragment', children }),
      repeat: (state) => ({ kind: 'repeat', value: state.get() }),
      conditional: (condition, renderBranch, fallback) => condition.get() ? renderBranch(condition.get()) : fallback(),
      switch: (value, cases, renderDefault) => {
        const current = value.get();
        return cases.find((branch) => branch.values.some((candidate) => Object.is(candidate, current)))?.render()
          ?? renderDefault?.() ?? { kind: 'fragment', children: [] };
      },
    };
    const view = mountGtplTemplate({ name: 'GEF' }, render, host);
    expect(view.node).toMatchObject({
      kind: 'StLabel',
      value: { class: 'title' },
      children: [{ kind: 'text', value: 'Hello GEF' }],
    });
    view.dispose();
  });

  it('rejects structural shorthand until its dedicated lowering pass exists', () => {
    const parsed = parseGtpl('<label *if="visible">Shown</label>');
    expect(() => emitGtplTemplate(parsed.nodes, { componentMembers: ['visible'] }))
      .toThrow(/requires a lowering pass/);
  });

  it('qualifies component members but preserves local variables and globals', () => {
    const output = emit('<label>{{name}} {{Math.max(count, 1)}}</label>', ['name', 'count']);
    expect(output).toContain('ctx.name');
    expect(compact(output)).toContain('(Math.max)(ctx.count, 1)');
  });
});

describe('@defer', () => {
  it('parses triggers and placeholders and emits runtime.defer', () => {
    const parsed = parseGtpl([
      '@defer { <GtkLabel label="idle" /> }',
      '@defer (on immediate) { <GtkLabel label="now" /> }',
      '@defer (on timer(2s)) { <GtkLabel label="later" /> } @placeholder { <GtkSpinner /> }',
      '@defer (when ready) { <GtkLabel [label]="title" /> }',
    ].join('\n'));
    expect(parsed.diagnostics).toEqual([]);
    const output = compact(emitGtplTemplate(lowerGtplStructuralDirectives(parsed.nodes).nodes, { componentMembers: ['ready', 'title'] }));
    expect(output).toContain('runtime.defer({ idle: true }');
    expect(output).toContain('runtime.defer({ immediate: true }');
    expect(output).toContain('runtime.defer({ timer: 2000 }');
    expect(output).toContain('runtime.element("GtkSpinner"');
    expect(output).toContain('runtime.defer({ when: runtime.bind(() => ctx.ready) }');
  });

  it('rejects unknown triggers', () => {
    const parsed = parseGtpl('@defer (on viewport) { <GtkLabel /> }');
    expect(parsed.diagnostics.map((item) => item.code)).toContain('GTPL3301');
  });
});

describe('@for virtual', () => {
  it('passes the virtual option to the runtime', () => {
    const parsed = parseGtpl('@for (item of items; track item.id; virtual) { <GtkLabel [label]="item.name" /> }');
    expect(parsed.diagnostics).toEqual([]);
    const output = compact(emitGtplTemplate(lowerGtplStructuralDirectives(parsed.nodes).nodes, { componentMembers: ['items'] }));
    expect(output).toContain('{ virtual: true }');
    const plain = compact(emitGtplTemplate(parseGtpl('@for (item of items; track item.id) { <GtkLabel /> }').nodes, { componentMembers: ['items'] }));
    expect(plain).not.toContain('virtual');
  });
});

describe('<ng-content />', () => {
  it('emits runtime.content, and no children for formatting whitespace', () => {
    expect(compact(emitGtplTemplate(parseGtpl('<GtkBox><ng-content /></GtkBox>').nodes))).toContain('runtime.element("GtkBox", {}, runtime.content())');
    expect(compact(emitGtplTemplate(parseGtpl('<gef-card>\n</gef-card>').nodes))).toContain('runtime.element("gef-card", {}, undefined)');
  });
});
