import type { Signal } from '../reactivity/signal.js';
import { refitOnResize, type ResizeApi } from './refit-on-resize.js';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The parts of the root St actor used to measure a widget and its content. */
interface SizedActor {
  get_stage(): unknown;
  get_width(): number;
  get_height(): number;
  get_theme_node(): { get_horizontal_padding(): number; get_vertical_padding(): number };
  readonly layout_manager: {
    get_preferred_width(container: unknown, forHeight: number): number[];
    get_preferred_height(container: unknown, forWidth: number): number[];
  };
}

const SCALE_MIN = 0.3;
/** The width of a text is only nearly linear in its font size: a scaled content is measured again, a few times at most. */
const PASSES = 4;

/**
 * Scale that fits a content in the room it has, or null when there is nothing to measure. The configured sizes are
 * the largest: a content is only scaled down. `content` is measured at `scale`; a text is linear in its font size,
 * so its size at scale 1 is the measure divided by `scale`.
 */
export function fitScale(content: Size, room: Size, scale: number): number | null {
  if (content.width <= 0 || content.height <= 0 || room.width <= 0 || room.height <= 0) return null;
  const fitted = scale * Math.min(room.width / content.width, room.height / content.height);
  return Math.min(1, Math.max(SCALE_MIN, fitted));
}

/**
 * Keeps `scale`, the factor a widget applies to its font sizes, such that its content fits in its root actor.
 *
 * Returns a function to call after a text has changed: it shrinks a content that has become too large. It never
 * grows it, so that a value which changes all the time keeps a steady size.
 */
export function fitOnResize(api: ResizeApi, root: object, scale: Signal<number>): () => void {
  const actor = root as SizedActor;
  const fit = (shrinkOnly: boolean, passes = PASSES): void => {
    // Outside the stage (being built or removed) an actor has no theme, so its text cannot be measured.
    if (!actor.get_stage()) return;
    // The root has the fixed size of the widget, which is also its preferred size: only its layout measures the content.
    const layout = actor.layout_manager;
    const content = { width: layout.get_preferred_width(actor, -1)[1]!, height: layout.get_preferred_height(actor, -1)[1]! };
    const node = actor.get_theme_node();
    const room = { width: actor.get_width() - node.get_horizontal_padding(), height: actor.get_height() - node.get_vertical_padding() };
    const current = scale.get();
    const next = fitScale(content, room, current);
    if (next === null) return;
    // Growing by less than a percent is not worth a redraw.
    if (next >= current && (shrinkOnly || next - current <= 0.01)) return;
    scale.set(next);
    if (passes > 1) fit(true, passes - 1);
  };
  refitOnResize(api, actor, () => fit(false));
  return () => fit(true);
}
