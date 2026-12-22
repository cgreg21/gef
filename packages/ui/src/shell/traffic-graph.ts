import type { CairoContext, DrawFunction } from '../../../runtime/src/platform/cairo.js';

/** A sample of the traffic counters: the bytes per second received and sent. */
export interface TrafficSample {
  readonly rx: number;
  readonly tx: number;
}

/**
 * The receive and send curves of `samples`, for the `[draw]` of a St.DrawingArea, over a grid in the theme's text
 * colour (so the graph shows on light and dark menus alike).
 */
export const drawTrafficGraph = (samples: readonly TrafficSample[]): DrawFunction<CairoContext, any> => (cr, width, height, area) => {
  const max = Math.max(1024, ...samples.map((sample) => Math.max(sample.rx, sample.tx))) * 1.15;
  const drawLine = (key: 'rx' | 'tx', red: number, green: number, blue: number) => {
    cr.setSourceRGBA(red, green, blue, 0.95);
    cr.setLineWidth(2);
    samples.forEach((sample, index) => {
      const x = samples.length > 1 ? index * width / (samples.length - 1) : width;
      const y = height - 5 - (sample[key] / max) * (height - 12);
      if (index === 0) cr.moveTo(x, y);
      else cr.lineTo(x, y);
    });
    if (samples.length === 1) cr.lineTo(width, height - 5);
    cr.stroke();
  };
  const text = area.get_theme_node?.().get_foreground_color?.();
  const [red, green, blue] = text ? [text.red / 255, text.green / 255, text.blue / 255] : [0.5, 0.5, 0.5];
  cr.setSourceRGBA(red, green, blue, 0.12);
  cr.setLineWidth(1);
  for (let line = 1; line <= 3; line++) {
    const y = line * height / 4;
    cr.moveTo(0, y);
    cr.lineTo(width, y);
  }
  cr.stroke();
  drawLine('rx', 0.42, 0.78, 0.98);
  drawLine('tx', 0.55, 0.85, 0.62);
};
