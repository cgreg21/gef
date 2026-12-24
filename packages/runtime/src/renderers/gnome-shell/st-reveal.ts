import type { ResourceScope } from '../../resources/resource-scope.js';
import type { StActor } from './st-render-host.js';

/** Milliseconds: the time GNOME Shell takes in its own lists. */
const SCROLL_TIME = 100;
/** `Clutter.AnimationMode.EASE_OUT_QUAD`. */
const EASE_OUT_QUAD = 3;

interface Box { readonly y1: number; readonly y2: number }

interface Adjustment {
  readonly value: number;
  readonly upper: number;
  readonly page_size: number;
  ease(value: number, options: { mode: number; duration: number }): void;
}

/** What St actors offer beyond `StActor`, for the bindings of this file. */
interface PlacedActor extends StActor {
  readonly mapped?: boolean;
  /** Only a St.ScrollView has one; its content has a `vadjustment` too. */
  readonly vscrollbar_policy?: unknown;
  readonly vadjustment?: Adjustment;
  get_parent(): PlacedActor | null;
  get_stage(): StActor | null;
  has_allocation(): boolean;
  get_allocation_box(): Box;
  get_effect(name: string): { readonly fade_margins?: { readonly top: number } } | null;
  grab_key_focus(): void;
}

/** Calls back at the next emission of a signal, unless the scope ends before. */
function once(actor: StActor, signal: string, ready: () => boolean, scope: ResourceScope, callback: () => void): () => void {
  let id = 0;
  const cancel = (): void => {
    if (id) actor.disconnect(id);
    id = 0;
  };
  id = actor.connect(signal, () => {
    if (!ready()) return;
    cancel();
    callback();
  });
  scope.add(cancel);
  return cancel;
}

/** Scrolls the closest St.ScrollView around an actor as little as it takes to show the actor whole. */
function scrollTo(actor: PlacedActor): void {
  let { y1, y2 } = actor.get_allocation_box();
  let parent = actor.get_parent();
  while (parent && parent.vscrollbar_policy === undefined) {
    const { y1: top } = parent.get_allocation_box();
    y1 += top;
    y2 += top;
    parent = parent.get_parent();
  }
  const adjustment = parent?.vadjustment;
  if (!adjustment) return;
  // The rows under the faded edges are not readable.
  const margin = parent!.get_effect('fade')?.fade_margins?.top ?? 0;
  const { value, upper, page_size: page } = adjustment;
  const next = y1 < value + margin ? Math.max(0, y1 - margin) : y2 > value + page - margin ? Math.min(upper, y2 + margin) - page : value;
  if (next !== value) adjustment.ease(next, { mode: EASE_OUT_QUAD, duration: SCROLL_TIME });
}

/** `[scrollIntoView]`: each time the value turns true, the scroll view around the element shows it. Returns the writer. */
export function scrollIntoView(element: StActor, scope: ResourceScope): (active: boolean) => void {
  const actor = element as PlacedActor;
  let cancel = (): void => {};
  return (active) => {
    cancel();
    cancel = () => {};
    if (!active) return;
    if (actor.has_allocation()) {
      scrollTo(actor);
      return;
    }
    // A row that has just been added has no place yet, and one that changes its style loses its place until the next layout.
    // When it then gets the same place back, only the stage tells.
    const stage = actor.get_stage();
    cancel = once(stage ?? actor, stage ? 'after-update' : 'notify::allocation', () => actor.has_allocation(), scope, () => scrollTo(actor));
  };
}

/** `[autofocus]`: the element takes the keyboard when it first appears on the stage. */
export function autofocus(element: StActor, scope: ResourceScope): void {
  const actor = element as PlacedActor;
  once(actor, 'notify::mapped', () => actor.mapped === true, scope, () => actor.grab_key_focus());
}
