/**
 * The part of a Clutter actor these helpers use. Typed loosely so that Clutter actors and their subclasses are
 * accepted as they are, and the parent keeps the caller's type (see `ParentOf`).
 */
export interface ShellActor {
  get_parent?(): any;
  remove_child?(child: any): void;
  is_mapped?(): boolean;
  set_child?(child: any): void;
  connect(...args: any[]): any;
  disconnect(id: any): void;
}

/** The parent type of an actor type: `Clutter.Actor` for a `Clutter.Actor`. */
export type ParentOf<A> = A extends { get_parent(): infer P } ? NonNullable<P> : unknown;

/** Disposed native actors can throw while their chrome is being torn down. */
export function getActorParent<A>(actor: A | null | undefined): ParentOf<A> | null {
  try {
    return ((actor as ShellActor | null | undefined)?.get_parent?.() ?? null) as ParentOf<A> | null;
  } catch {
    return null;
  }
}

/** Never detach an actor that has since moved to a different owner. */
export function removeActorFromParent<A>(actor: A | null | undefined,
  parent: unknown = getActorParent(actor)): boolean {
  if (!actor || !parent || getActorParent(actor) !== parent)
    return false;
  try {
    (parent as ShellActor).remove_child?.(actor);
    return true;
  } catch {
    // Native actors or their parent may already be finalizing.
    return false;
  }
}

/** Attach a scroll view's content only after GNOME has mapped the view on stage. */
export function setChildWhenMapped(actor: ShellActor, child: unknown): void {
  let signal = 0;
  const attach = () => {
    if (!actor.is_mapped?.())
      return;
    if (signal) {
      actor.disconnect(signal);
      signal = 0;
    }
    actor.set_child?.(child);
  };
  signal = actor.connect('notify::mapped', attach);
  attach();
}
