import { describe, expect, it } from 'vitest';
import { signal } from '../reactivity/signal.js';
import { fitOnResize, fitScale } from './fit-on-resize.js';

describe('fitScale', () => {
  const room = { width: 200, height: 100 };

  it('scales a content down to its room, and back up to its configured size at most', () => {
    expect(fitScale({ width: 400, height: 100 }, room, 1)).toBe(0.5);
    expect(fitScale({ width: 100, height: 50 }, room, 0.5)).toBe(1);
    expect(fitScale({ width: 100, height: 50 }, room, 1)).toBe(1);
  });

  it('stays readable, and gives nothing without room', () => {
    expect(fitScale({ width: 4000, height: 100 }, room, 1)).toBe(0.3);
    expect(fitScale({ width: 400, height: 100 }, { width: 0, height: 100 }, 1)).toBeNull();
  });
});

describe('fitOnResize', () => {
  function setup(stage: object | null = {}) {
    const handlers = new Map<string, () => void>();
    const scale = signal(1);
    const text = { width: 200, fixed: 0 };
    const shrink = fitOnResize({ connect: (_object, name, callback) => handlers.set(name, callback), onCleanup: () => {} }, {
      get_stage: () => stage,
      get_width: () => 216,
      get_height: () => 116,
      // The root of a widget has a fixed size, which hides the size of its content.
      get_preferred_width: () => [216, 216],
      get_preferred_height: () => [116, 116],
      get_theme_node: () => ({ get_horizontal_padding: () => 16, get_vertical_padding: () => 16 }),
      layout_manager: {
        get_preferred_width: () => [0, text.width * scale.get() + text.fixed],
        get_preferred_height: () => [0, 50 * scale.get()],
      },
    }, scale);
    return { scale, shrink, text, show: handlers.get('notify::mapped')! };
  }

  it('fits the content, not the fixed size of the root', () => {
    const { scale, show, text } = setup();
    text.width = 400;
    show();
    expect(scale.get()).toBe(0.5);
  });

  it('shrinks a text that has grown, and keeps its size when it gets shorter again', () => {
    const { scale, show, shrink, text } = setup();
    show();
    expect(scale.get()).toBe(1);
    text.width = 400;
    shrink();
    expect(scale.get()).toBe(0.5);
    text.width = 100;
    shrink();
    expect(scale.get()).toBe(0.5);
    show();
    expect(scale.get()).toBe(1);
  });

  it('measures again a text that does not shrink as much as its font', () => {
    const { scale, show, text } = setup();
    Object.assign(text, { width: 300, fixed: 20 });
    show();
    expect(300 * scale.get() + 20).toBeCloseTo(200, 1);
  });

  it('ignores an actor off the stage', () => {
    const { scale, show, text } = setup(null);
    text.width = 400;
    show();
    expect(scale.get()).toBe(1);
  });
});
