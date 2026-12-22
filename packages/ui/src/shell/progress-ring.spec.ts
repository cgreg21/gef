import { describe, expect, it, vi } from 'vitest';
import { computed } from '../../../runtime/src/reactivity/signal.js';
import { GefProgressRing } from './progress-ring.js';

function draw(ring: GefProgressRing) {
  const context = { save: vi.fn(), restore: vi.fn(), arc: vi.fn(), stroke: vi.fn(), setLineWidth: vi.fn(), setSourceRGBA: vi.fn() };
  ring.drawing()(context as never, 100, 80, null);
  return context;
}

describe('GefProgressRing', () => {
  it('draws a full track, then the part of the value from the top', () => {
    const ring = new GefProgressRing();
    expect(draw(ring).arc).toHaveBeenCalledTimes(1);
    ring.value = 25;
    expect(draw(ring).arc).toHaveBeenLastCalledWith(50, 40, 80 * 0.38, -Math.PI / 2, 0);
  });

  it('gives another drawing when its value changes', () => {
    const ring = new GefProgressRing();
    const drawing = computed(() => ring.drawing());
    const first = drawing.get();
    expect(drawing.get()).toBe(first);
    ring.value = 10;
    expect(drawing.get()).not.toBe(first);
  });
});
