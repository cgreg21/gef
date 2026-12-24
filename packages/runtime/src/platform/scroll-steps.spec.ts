import { test } from 'vitest';
import assert from 'node:assert/strict';
import { scrollSteps } from './scroll-steps.js';

const Clutter = { EventFlags: { FLAG_POINTER_EMULATED: 1 }, ScrollFlags: { INVERTED: 1 }, ScrollDirection: { UP: 0, DOWN: 1, LEFT: 2, RIGHT: 3, SMOOTH: 4 } };
const event = (direction: number, { delta = [0, 0], emulated = 0, inverted = 0 } = {}) => ({
  get_flags: () => emulated, get_scroll_direction: () => direction, get_scroll_delta: () => delta, get_scroll_flags: () => inverted,
});

test('a wheel gives one step, two fingers a part of it, along the longest way', () => {
  assert.equal(scrollSteps(event(0), Clutter), -1);
  assert.equal(scrollSteps(event(3), Clutter), 1);
  assert.equal(scrollSteps(event(4, { delta: [0.1, -0.4] }), Clutter), -0.4);
  assert.equal(scrollSteps(event(4, { delta: [0.5, -0.4] }), Clutter), 0.5);
  assert.equal(scrollSteps(event(4), Clutter), 0);
});

test('the second form of a step is left out, and a level follows the hand', () => {
  assert.equal(scrollSteps(event(1, { emulated: 1 }), Clutter), null);
  assert.equal(scrollSteps(event(1, { inverted: 1 }), Clutter), 1);
  assert.equal(scrollSteps(event(1, { inverted: 1 }), Clutter, true), -1);
});
