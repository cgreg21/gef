import { describe, expect, it, vi } from 'vitest';
import { GefProgressRing } from './progress-ring.js';

function setup() {
  const context = { save: vi.fn(), restore: vi.fn(), arc: vi.fn(), stroke: vi.fn(), setLineWidth: vi.fn(), setSourceRGBA: vi.fn(), $dispose: vi.fn() };
  let repaint: (() => unknown) | undefined;
  const area = {
    connect: (_signal: string, callback: () => unknown) => { repaint = callback; return 1; },
    disconnect: vi.fn(), get_context: () => context, get_surface_size: () => [100, 80] as const, queue_repaint: vi.fn(),
  };
  const ring = new GefProgressRing();
  ring.attachArea(area);
  return { ring, area, context, repaint: () => repaint!() };
}

describe('GefProgressRing', () => {
  it('draws a full track, then the part of the value from the top', () => {
    const { ring, context, repaint } = setup();
    repaint();
    expect(context.arc).toHaveBeenCalledTimes(1);
    ring.value = 25;
    repaint();
    expect(context.arc).toHaveBeenLastCalledWith(50, 40, 80 * 0.38, -Math.PI / 2, 0);
  });

  it('is drawn again when its value changes, until it is destroyed', () => {
    const { ring, area } = setup();
    const before = area.queue_repaint.mock.calls.length;
    ring.value = 10;
    expect(area.queue_repaint).toHaveBeenCalledTimes(before + 1);
    ring.onDestroy();
    ring.value = 20;
    expect(area.queue_repaint).toHaveBeenCalledTimes(before + 1);
    expect(area.disconnect).toHaveBeenCalledWith(1);
  });
});
