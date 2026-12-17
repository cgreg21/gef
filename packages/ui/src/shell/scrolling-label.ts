import { signal } from '../../../runtime/src/reactivity/signal.js';
import type { GtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import { Component, Input } from '../../../shared/src/components/metadata.js';
import { shellModules } from './mount.js';

/** The scroll policy `external`, and the policy `never`, of St. */
const EXTERNAL = 3;
const NEVER = 2;
/** Milliseconds before the first scroll and the pause at each end. */
const PAUSE_MS = 1500;
const HOLD_MS = 3000;
const SPEED_MS_PER_PIXEL = 30;

/**
 * A one-line label that slowly scrolls back and forth when its text is wider than the space it has. It stops
 * when the text fits, the view is unmapped, or GNOME has motion animations disabled.
 */
export class GefScrollingLabel {
  readonly #text = signal('');
  readonly #styleClass = signal('');
  readonly #visible = signal(true);
  private scroll: any = null;
  private timer = 0;
  private readonly cleanups: (() => void)[] = [];

  get text(): string { return this.#text.get(); }
  set text(value: string) { this.#text.set(value); }

  get styleClass(): string { return this.#styleClass.get(); }
  set styleClass(value: string) { this.#styleClass.set(value); }

  get visible(): boolean { return this.#visible.get(); }
  set visible(value: boolean) { this.#visible.set(value); }

  /** Called with the St.Label: it keeps its text on one line and restarts the scroll when the text changes. */
  attachLabel(label: any): void {
    label.clutter_text.ellipsize = shellModules().Pango.EllipsizeMode.NONE;
    const id = label.connect('notify::text', () => this.restart());
    this.cleanups.push(() => label.disconnect(id));
  }

  /** Called with the St.ScrollView: it restarts the scroll when its size or the motion settings change. */
  attachScroll(scroll: any): void {
    const { St } = shellModules();
    this.scroll = scroll;
    const motion = St.Settings.get();
    const adjustment = scroll.hadjustment;
    const signals: [any, number][] = [
      [adjustment, adjustment.connect('changed', () => this.restart())],
      [scroll, scroll.connect('notify::mapped', () => this.restart())],
      [motion, motion.connect('notify::enable-animations', () => this.restart())],
    ];
    if ('ReducedMotion' in St)
      signals.push([motion, motion.connect('notify::reduced-motion', () => this.restart())]);
    this.cleanups.push(() => signals.forEach(([source, id]) => source.disconnect(id)));
  }

  onDestroy(): void {
    this.stop();
    this.cleanups.splice(0).forEach(cleanup => cleanup());
    this.scroll = null;
  }

  private stop(): void {
    if (this.timer) {
      shellModules().GLib.source_remove(this.timer);
      this.timer = 0;
    }
    // The adjustment is already gone when the view is destroyed with its scroll view.
    const adjustment = this.scroll?.hadjustment;
    if (adjustment)
      adjustment.value = adjustment.lower;
  }

  private restart(): void {
    this.stop();
    const scroll = this.scroll;
    if (!scroll)
      return;
    const { GLib, St } = shellModules();
    const adjustment = scroll.hadjustment;
    const motion = St.Settings.get() as any;
    const distance = adjustment.upper - adjustment.page_size - adjustment.lower;
    const reduced = 'ReducedMotion' in St && (motion.reduced_motion ?? motion.reducedMotion) === (St as any).ReducedMotion.REDUCE;
    if (!scroll.mapped || !motion.enable_animations || reduced || adjustment.page_size <= 0 || distance <= 1)
      return;
    const startedAt = GLib.get_monotonic_time() / 1000;
    this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
      const travel = distance / SPEED_MS_PER_PIXEL * 1000;
      const elapsed = (GLib.get_monotonic_time() / 1000 - startedAt) % (travel * 2 + HOLD_MS);
      const progress = elapsed < PAUSE_MS ? 0 : elapsed < PAUSE_MS + travel
        ? (elapsed - PAUSE_MS) / travel : elapsed < HOLD_MS + travel
          ? 1 : 1 - (elapsed - HOLD_MS - travel) / travel;
      adjustment.value = adjustment.lower + distance * progress;
      return GLib.SOURCE_CONTINUE;
    });
  }
}

Input()(GefScrollingLabel.prototype, 'text');
Input()(GefScrollingLabel.prototype, 'styleClass');
Input()(GefScrollingLabel.prototype, 'visible');
Component({ selector: 'GefScrollingLabel', template: '<StScrollView></StScrollView>' })(GefScrollingLabel);

/** Its element tree: a scroll view holding the label, with both bound to the component's inputs. */
export function renderScrollingLabel(instance: GefScrollingLabel, runtime: GtplRenderRuntime<any>): any {
  const label = runtime.element('StLabel', {
    class: runtime.bind(() => instance.styleClass),
    text: runtime.bind(() => instance.text),
    visible: runtime.bind(() => instance.visible),
    ref: runtime.bind(() => (node: any) => instance.attachLabel(node)),
  }, undefined);
  const box = runtime.element('StBoxLayout', {}, label);
  return runtime.element('StScrollView', {
    xExpand: true,
    visible: runtime.bind(() => instance.visible),
    clipToAllocation: true,
    hscrollbarPolicy: EXTERNAL,
    vscrollbarPolicy: NEVER,
    ref: runtime.bind(() => (node: any) => instance.attachScroll(node)),
  }, box);
}
