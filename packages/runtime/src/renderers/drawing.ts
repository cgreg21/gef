import { effect } from '../reactivity/signal.js';
import type { CairoDrawHandle, DrawFunction } from '../platform/cairo.js';
import type { ResourceScope } from '../resources/resource-scope.js';
import { isGtplBinding } from '../rendering/gtpl-runtime.js';

/**
 * `[draw]` of a drawing area: draws with the bound function, and again each time the binding gives another one.
 * A `computed` that reads the drawn values and returns the function therefore repaints when they change.
 */
export function mountDrawing(value: unknown, scope: ResourceScope, connect: (draw: DrawFunction) => CairoDrawHandle): void {
  let current: DrawFunction | null | undefined;
  const handle = connect((...args) => current?.(...args));
  const set = (next: unknown): void => {
    if (next !== null && next !== undefined && typeof next !== 'function') throw new Error('[draw] requires a function.');
    current = next as DrawFunction | null | undefined;
    handle.queueDraw();
  };
  if (isGtplBinding(value)) scope.add(effect(() => set(value.get())));
  else set(value);
}
