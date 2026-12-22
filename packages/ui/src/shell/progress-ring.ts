import { connectStCairoDraw, type CairoDrawHandle, type StCairoContext } from '../../../runtime/src/platform/cairo.js';
import { effect, signal } from '../../../runtime/src/reactivity/signal.js';
import type { GtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import { Component, Input } from '../../../shared/src/components/metadata.js';
import { shellModules } from './mount.js';

/** The accent blue of the charts of g-os (rings and curves). */
const BLUE = [10 / 255, 132 / 255, 1] as const;
/** Clutter.ActorAlign.CENTER. */
const CENTER = 2;

/** A circle of progress from 0 to 100 %, with a label in its centre (Shell). */
export class GefProgressRing {
  readonly #size = signal(96);
  readonly #value = signal(0);
  readonly #label = signal('');
  private drawing: CairoDrawHandle | null = null;
  private stopRedraw: (() => void) | null = null;

  /** Width and height in pixels. */
  get size(): number { return this.#size.get(); }
  set size(value: number) { this.#size.set(value); }

  /** From 0 to 100. */
  get value(): number { return this.#value.get(); }
  set value(value: number) { this.#value.set(value); }

  get label(): string { return this.#label.get(); }
  set label(value: string) { this.#label.set(value); }

  /** Called with the St.DrawingArea: draws the ring, and again when the value changes. */
  attachArea(area: any): void {
    this.drawing = connectStCairoDraw(area, (context, width, height) => this.draw(context, width, height));
    this.stopRedraw = effect(() => {
      this.#value.get();
      this.drawing?.queueDraw();
    });
  }

  onDestroy(): void {
    this.stopRedraw?.();
    this.drawing?.dispose();
  }

  private draw(context: StCairoContext, width: number, height: number): void {
    const size = Math.min(width, height);
    const start = -Math.PI / 2;
    const fraction = Math.max(0, Math.min(100, Number(this.value) || 0)) / 100;
    const arc = (opacity: number, from: number, to: number): void => {
      context.setSourceRGBA(...BLUE, opacity);
      context.arc(width / 2, height / 2, Math.max(1, size * 0.38), from, to);
      context.stroke();
    };
    context.save();
    context.setLineWidth(Math.max(5, size * 0.1));
    arc(0.2, 0, Math.PI * 2);
    if (fraction > 0) arc(0.95, start, start + Math.PI * 2 * fraction);
    context.restore();
  }
}

Input()(GefProgressRing.prototype, 'size');
Input()(GefProgressRing.prototype, 'value');
Input()(GefProgressRing.prototype, 'label');
Component({ selector: 'GefProgressRing', template: '<StWidget></StWidget>' })(GefProgressRing);

/** Its element tree: the label is stacked over the drawing. */
export function renderProgressRing(ring: GefProgressRing, runtime: GtplRenderRuntime<any>): any {
  const size = runtime.bind(() => ring.size);
  const area = runtime.element('StDrawingArea', { class: 'g-os-widget-ring-drawing', reactive: false, width: size, height: size }, undefined);
  ring.attachArea(area);
  const label = runtime.element('StLabel', {
    class: 'g-os-widget-ring-label', xAlign: CENTER, yAlign: CENTER, text: runtime.bind(() => ring.label),
  }, undefined);
  const stack = runtime.element('StWidget', { class: 'g-os-widget-progress-ring', width: size, height: size }, runtime.fragment([area, label]));
  // A binary layout places every child at the same spot.
  stack.set_layout_manager(new (shellModules() as any).Clutter.BinLayout());
  return stack;
}
