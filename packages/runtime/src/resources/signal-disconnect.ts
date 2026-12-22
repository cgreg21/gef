/** An object with GObject signals. */
export interface SignalEmitter {
  connect(signal: string, callback: (...args: any[]) => any): number;
  disconnect(id: number): void;
}

type Emitter = { disconnect(id: number): void };
type Watchable = { connect?(signal: string, callback: () => void): number; get_stage?: unknown };

/** Actors already destroyed: GNOME drops their handlers itself, and touching them again logs a critical. */
const destroyed = new WeakSet<object>();
const watched = new WeakSet<object>();

function watchDestroy(emitter: Emitter & Watchable): void {
  if (watched.has(emitter) || typeof emitter.get_stage !== 'function' || !emitter.connect) return;
  watched.add(emitter);
  emitter.connect('destroy', () => destroyed.add(emitter));
}

/**
 * Cleanup that disconnects one signal handler: `scope.add(disconnect(object, object.connect(...)))`. It does
 * nothing once the object (an actor) has been destroyed, because its handlers are already gone.
 */
export function disconnect(emitter: Emitter, id: number): () => void {
  watchDestroy(emitter);
  let connected = true;
  return () => {
    if (!connected) return;
    connected = false;
    if (!destroyed.has(emitter)) emitter.disconnect(id);
  };
}

/** Removes an action (a gesture) only while the actor still holds it: destroying an actor drops its actions. */
export function removeAction(actor: { remove_action(action: any): void }, action: { get_actor?(): unknown }): void {
  if (!action.get_actor || action.get_actor() === actor) actor.remove_action(action);
}
