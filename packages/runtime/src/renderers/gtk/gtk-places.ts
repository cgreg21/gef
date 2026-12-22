import type { GtkActor } from './gtk-render-host.js';

/** The method of a container for each `slot`; the empty name is the place of a child without `slot`. */
type Places = Readonly<Record<string, string>>;

const ROW: Places = { '': 'add_suffix', prefix: 'add_prefix', suffix: 'add_suffix' };

/** Containers told apart by a method only they have, so that subclasses and custom elements work too. */
const CONTAINERS: ReadonlyArray<readonly [method: string, places: Places]> = [
  ['add_row', { ...ROW, '': 'add_row' }],
  ['add_prefix', ROW],
  ['pack_end', { '': 'pack_start', start: 'pack_start', end: 'pack_end', title: 'set_title_widget' }],
  ['add_top_bar', { '': 'set_content', top: 'add_top_bar', bottom: 'add_bottom_bar' }],
  ['set_sidebar', { '': 'set_content', sidebar: 'set_sidebar' }],
  ['set_header_suffix', { '': 'add', 'header-suffix': 'set_header_suffix' }],
  ['get_row_at_index', { '': 'append' }],
  ['set_popover', { '': 'set_child', popover: 'set_popover' }],
];

function method(actor: GtkActor, name: string): ((child: GtkActor | null) => void) | undefined {
  const target = actor as unknown as Record<string, unknown>;
  const found = target[name] ?? target[name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())];
  return typeof found === 'function' ? found.bind(actor) as (child: GtkActor | null) => void : undefined;
}

/** The places of a container that lays out several children itself, or nothing for a plain widget. */
export function placesOf(actor: GtkActor): Places | undefined {
  const known = CONTAINERS.find(([name]) => method(actor, name))?.[1];
  if (known) return known;
  // Adw.PreferencesPage: it only has add() and remove().
  return method(actor, 'add') && !method(actor, 'append') && !method(actor, 'set_child') ? { '': 'add' } : undefined;
}

/** Shows `next` in place of `current`: the children after the first difference are taken out and placed again, in order. */
export function syncPlaces(
  actor: GtkActor, places: Places, slotOf: (child: GtkActor) => string,
  current: readonly GtkActor[], next: readonly GtkActor[],
): void {
  const setterOf = (child: GtkActor): string => {
    const slot = slotOf(child);
    const name = places[slot];
    if (!name) throw new Error(`This GTK container has no slot "${slot}". Its slots: ${Object.keys(places).filter(Boolean).join(', ') || 'none'}.`);
    return name;
  };
  const single = next.map(setterOf).filter((name) => name.startsWith('set_'));
  if (new Set(single).size < single.length) throw new Error('This GTK container accepts only one child in that place.');
  let same = 0;
  while (same < current.length && same < next.length && current[same] === next[same]) same++;
  for (const child of current.slice(same)) {
    const setter = setterOf(child);
    if (setter.startsWith('set_')) method(actor, setter)!(null);
    else method(actor, 'remove')?.(child);
  }
  for (const child of next.slice(same)) method(actor, setterOf(child))!(child);
}
