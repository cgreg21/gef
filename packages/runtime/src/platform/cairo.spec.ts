import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { connectGtkCairoDraw, connectStCairoDraw } from './cairo.js';
import type { StCairoContext } from './cairo.js';

function createStContext(): StCairoContext {
  return {
    $dispose: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    paint: vi.fn(),
    rectangle: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(),
    setLineWidth: vi.fn(),
    setSourceRGB: vi.fn(),
    setSourceRGBA: vi.fn(),
    stroke: vi.fn(),
    translate: vi.fn(),
  };
}

describe('Cairo drawing helpers', () => {
  it('sets and clears the GTK draw callback and queues redraws', () => {
    const callbacks: Array<(area: unknown, context: object, width: number, height: number) => void> = [];
    const area = {
      set_draw_func: vi.fn((next: typeof callbacks[number] | null) => { if (next) callbacks.push(next); }),
      queue_draw: vi.fn(),
    };
    const draw = vi.fn();
    const handle = connectGtkCairoDraw(area, draw);
    const context = {};

    callbacks[0]?.(area, context, 240, 120);
    handle.queueDraw();
    handle.dispose();
    callbacks[0]?.(area, context, 240, 120);

    expect(draw).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledWith(context, 240, 120);
    expect(area.queue_draw).toHaveBeenCalledOnce();
    expect(area.set_draw_func).toHaveBeenLastCalledWith(null);
  });

  it('draws St surface dimensions and disconnects with its resource scope', () => {
    let repaint: (() => void) | undefined;
    const context = createStContext();
    const area = {
      connect: vi.fn((_signal: 'repaint', callback: () => void) => { repaint = callback; return 7; }),
      disconnect: vi.fn(),
      get_context: vi.fn(() => context),
      get_surface_size: vi.fn(() => [320, 180] as const),
      queue_repaint: vi.fn(),
    };
    const draw = vi.fn();
    const scope = new ResourceScope();
    const handle = connectStCairoDraw(area, draw, scope);

    repaint?.();
    handle.queueDraw();
    scope.dispose();
    repaint?.();

    expect(draw).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledWith(context, 320, 180);
    expect(context.$dispose).toHaveBeenCalledOnce();
    expect(area.queue_repaint).toHaveBeenCalledOnce();
    expect(area.disconnect).toHaveBeenCalledWith(7);
  });

  it('disposes the St Cairo context when drawing throws', () => {
    let repaint: (() => void) | undefined;
    const context = createStContext();
    const area = {
      connect: (_signal: 'repaint', callback: () => void) => { repaint = callback; return 1; },
      disconnect: vi.fn(),
      get_context: () => context,
      get_surface_size: () => [10, 10] as const,
      queue_repaint: vi.fn(),
    };
    const failure = new Error('draw failed');
    connectStCairoDraw(area, () => { throw failure; });

    expect(() => repaint?.()).toThrow(failure);
    expect(context.$dispose).toHaveBeenCalledOnce();
  });
});
