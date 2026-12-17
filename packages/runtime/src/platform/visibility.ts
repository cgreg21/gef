import { signal, type ReadonlySignal } from '../reactivity/signal.js';
import type { ResourceScope } from '../resources/resource-scope.js';

/** The GObject signal API shared by GTK widgets and Clutter actors. */
interface SignalSource {
  connect(signal: string, callback: (...args: unknown[]) => unknown): number;
  disconnect(id: number): void;
}

export interface GtkMappable extends SignalSource {
  get_mapped(): boolean;
}

export interface ClutterMappable extends SignalSource {
  readonly mapped?: boolean;
  is_mapped?(): boolean;
}

function follow(source: SignalSource, signals: readonly string[], read: () => boolean, scope?: ResourceScope): ReadonlySignal<boolean> & { dispose(): void } {
  const visible = signal(read());
  const ids = signals.map((name) => source.connect(name, () => visible.set(read())));
  let active = true;
  const dispose = (): void => {
    if (!active) return;
    active = false;
    for (const id of ids) source.disconnect(id);
  };
  scope?.add(dispose);
  return Object.assign(visible.asReadonly(), { dispose });
}

/**
 * True while a GTK widget is mapped (shown in a visible window, not in a hidden stack page).
 * Use it to pause polling, animations or expensive bindings that nobody can see.
 */
export function gtkWidgetMapped(widget: GtkMappable, scope?: ResourceScope): ReadonlySignal<boolean> & { dispose(): void } {
  return follow(widget, ['map', 'unmap'], () => widget.get_mapped(), scope);
}

/**
 * True while a Clutter/St actor is mapped, for example while a GNOME Shell popup menu is open.
 * Use it to pause polling, animations or expensive bindings that nobody can see.
 */
export function clutterActorMapped(actor: ClutterMappable, scope?: ResourceScope): ReadonlySignal<boolean> & { dispose(): void } {
  const read = (): boolean => actor.is_mapped?.() ?? Boolean(actor.mapped);
  return follow(actor, ['notify::mapped'], read, scope);
}
