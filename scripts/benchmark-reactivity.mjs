// Measures the CPU and memory cost of GEF reactivity on workloads typical of a UI:
// many bindings, derived values, and handlers that write several signals.
// Run with: node --expose-gc scripts/benchmark-reactivity.mjs [path/to/runtime/index.js]
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const runtimePath = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2])).href
  : new URL('../dist/runtime/src/index.js', import.meta.url).href;
const { computed, createGtplRenderRuntime, effect, signal } = await import(runtimePath);
const batch = (await import(runtimePath)).batch ?? ((callback) => callback());

if (typeof globalThis.gc !== 'function') throw new Error('Run node with --expose-gc.');

function heapUsed() {
  for (let index = 0; index < 3; index += 1) globalThis.gc();
  return process.memoryUsage().heapUsed;
}

function bytesPer(count, create) {
  const keep = [];
  const before = heapUsed();
  for (let index = 0; index < count; index += 1) keep.push(create(index));
  const after = heapUsed();
  if (keep.length !== count) throw new Error('unreachable');
  return Math.round((after - before) / count);
}

function time(run) {
  run();
  const samples = [];
  for (let sample = 0; sample < 5; sample += 1) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  samples.sort((left, right) => left - right);
  return Number(samples[2].toFixed(2));
}

const results = {};
const count = 20000;

results['memory: bytes per signal'] = bytesPer(count, (index) => signal(index));
results['memory: bytes per computed'] = bytesPer(count, (index) => {
  const source = signal(index);
  return computed(() => source.get() + 1);
}) - results['memory: bytes per signal'];
results['memory: bytes per effect (1 dependency)'] = bytesPer(count, (index) => {
  const source = signal(index);
  return [source, effect(() => { source.get(); })];
}) - results['memory: bytes per signal'];

// A binding on a constant or a plain field: it never runs again. What it captures (here a
// small widget-like object) can be released after the first run.
results['memory: bytes per constant binding'] = bytesPer(count, (index) => {
  const widget = { label: `item ${index}`, children: new Array(32).fill(index) };
  return effect(() => { widget.label = `item ${index}`; });
});

// Diamond: one source, 100 derived values, one binding reading all of them.
{
  const source = signal(0);
  const derived = Array.from({ length: 100 }, (_, index) => computed(() => source.get() + index));
  let runs = 0;
  const stop = effect(() => { runs += 1; for (const item of derived) item.get(); });
  runs = 0;
  results['diamond (100 computed -> 1 binding): ms for 200 writes'] = time(() => {
    for (let index = 0; index < 200; index += 1) source.set(source.get() + 1);
  });
  runs = 0;
  source.set(source.get() + 1);
  results['diamond: binding runs per write'] = runs;
  stop();
}

// Derived values that nothing displays (an inactive tab, a closed menu).
{
  const source = signal(0);
  const unused = Array.from({ length: 1000 }, (_, index) => computed(() => source.get() * index));
  results['1000 unread computed: ms for 200 writes'] = time(() => {
    for (let index = 0; index < 200; index += 1) source.set(source.get() + 1);
  });
  if (unused.length !== 1000) throw new Error('unreachable');
}

// A derived value that rarely changes (for example "is the list empty").
{
  const items = signal(1);
  const empty = computed(() => items.get() === 0);
  let runs = 0;
  const stop = effect(() => { empty.get(); runs += 1; });
  runs = 0;
  for (let index = 2; index < 1002; index += 1) items.set(index);
  results['binding on unchanged computed: runs for 1000 writes'] = runs;
  stop();
}

// An event handler writing three signals read by the same binding.
{
  const first = signal(0);
  const second = signal(0);
  const third = signal(0);
  let runs = 0;
  const stop = effect(() => { first.get(); second.get(); third.get(); runs += 1; });
  runs = 0;
  for (let index = 1; index <= 1000; index += 1) {
    batch(() => { first.set(index); second.set(index); third.set(index); });
  }
  results['handler writing 3 signals: binding runs for 1000 handlers'] = runs;
  stop();
}

// 1000 text bindings, each on its own signal, updated one by one.
{
  const sources = Array.from({ length: 1000 }, () => signal(0));
  const stops = sources.map((source) => effect(() => { source.get(); }));
  results['1000 bindings: ms to update each 20 times'] = time(() => {
    for (let round = 0; round < 20; round += 1) {
      for (const source of sources) source.set(source.get() + 1);
    }
  });
  for (const stop of stops) stop();
}

// @if (count > 0) and @switch blocks: widgets rebuilt while the selected branch stays the same.
{
  const count = signal(1);
  let rebuilt = 0;
  const host = {
    destroy() {}, element: () => ({}), text: () => ({}), fragment: () => ({}), repeat: () => ({}),
    conditional: (condition, render, fallback) => {
      effect(() => { const value = condition.get(); if (value) render(value); else fallback(); });
      return {};
    },
    switch: (value, cases, renderDefault) => {
      effect(() => {
        const current = value.get();
        const branch = cases.find((item) => item.values.some((candidate) => Object.is(candidate, current)));
        if (branch) branch.render();
        else renderDefault?.();
      });
      return {};
    },
  };
  const runtime = createGtplRenderRuntime(host);
  runtime.if(runtime.bind(() => count.get() > 0), () => { rebuilt += 1; return {}; }, () => ({}));
  runtime.switch(runtime.bind(() => count.get() % 2), [
    { values: [0, 1], render: () => { rebuilt += 1; return {}; } },
  ]);
  rebuilt = 0;
  for (let index = 2; index < 1002; index += 1) count.set(index);
  results['@if + @switch on a counter: branches rebuilt for 1000 writes'] = rebuilt;
}

console.log(JSON.stringify({ node: process.version, results }, null, 2));
