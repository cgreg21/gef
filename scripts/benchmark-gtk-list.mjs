import Gtk from 'gi:Gtk-4.0';
import { performance } from 'node:perf_hooks';
// Mounts a 1000-row @for list with real GTK widgets through Node-GTK and measures mount time,
// JS heap, toggling one row and appending one row.
// Run with: GTK_A11Y=none xvfb-run -a node --expose-gc --import node-gtk/register scripts/benchmark-gtk-list.mjs [gef root]
import { fileURLToPath } from 'node:url';
const root = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url));
const c = await import(`${root}/dist/compiler/src/index.js`);
const rt = await import(`${root}/dist/runtime/src/index.js`);
Gtk.init();
const host = rt.createGtkRenderHost(Gtk, { api: 'node-gtk' });
const tpl = `<GtkBox>
@for (item of items.get(); track item.id) {
  <GtkBox><GtkLabel [label]="item.name" /><GtkLabel [label]="item.done ? 'done' : 'todo'" />
  @if (item.done) { <GtkLabel label="✓" /> }</GtkBox>
}
<GtkLabel [label]="'Total: ' + items.get().length" />
</GtkBox>`;
const parsed = c.parseGtpl(tpl);
const lowered = c.lowerGtplStructuralDirectives(parsed.nodes);
const out = c.emitGtplTemplate(lowered.nodes, { componentMembers: ['items'] });
const render = (0, eval)(typeof out === 'string' ? out : out.code);
const items = rt.signal(Array.from({ length: 1000 }, (_, id) => ({ id, name: `Item ${id}`, done: false })));
globalThis.gc?.(); const h0 = process.memoryUsage().heapUsed;
let t = performance.now();
const view = rt.mountGtplTemplate({ items }, render, host);
const mountMs = performance.now() - t;
globalThis.gc?.(); const h1 = process.memoryUsage().heapUsed;
t = performance.now();
for (let n = 0; n < 50; n++) {
  const list = items.get().slice();
  list[n] = { ...list[n], done: !list[n].done };
  items.set(list);
}
const toggleMs = (performance.now() - t) / 50;
t = performance.now();
for (let n = 0; n < 20; n++) items.set([...items.get(), { id: 1000 + n, name: 'new', done: false }]);
const appendMs = (performance.now() - t) / 20;
console.log(JSON.stringify({ mountMs: +mountMs.toFixed(1), heapMB: +((h1 - h0) / 1e6).toFixed(2), toggleOneRowMs: +toggleMs.toFixed(2), appendRowMs: +appendMs.toFixed(2) }));
view.dispose();
