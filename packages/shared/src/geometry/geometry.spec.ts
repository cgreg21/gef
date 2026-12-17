import { test } from 'vitest';
import assert from 'node:assert/strict';
import { intersectRectangles, rectanglesOverlap, unionRectangles, isValidRectangle } from './rectangle.js';
import { resolveInsertionIndex, resolveVisibleInsertionIndex } from './insertion.js';

test('rectangles', () => {
  const a = { x: 0, y: 0, width: 10, height: 10 };
  const b = { x: 5, y: 5, width: 10, height: 10 };
  assert.deepEqual(intersectRectangles(a, b), { x: 5, y: 5, width: 5, height: 5 });
  assert.deepEqual(unionRectangles(a, b), { x: 0, y: 0, width: 15, height: 15 });
  assert.equal(rectanglesOverlap(a, { x: 10, y: 0, width: 5, height: 5 }), false);
  assert.equal(isValidRectangle({ x: 0, y: 0, width: Number.NaN, height: 1 }), false);
});

test('insertion indexes', () => {
  assert.equal(resolveInsertionIndex([10, 30, 50], 35), 2);
  assert.equal(resolveInsertionIndex([10, null, 50], 35), null);
  assert.equal(resolveInsertionIndex([30, 10], 20), null);
  const siblings = [{ visible: true, midpoint: 10 }, { visible: false, midpoint: null }, { visible: true, midpoint: 50 }];
  assert.equal(resolveVisibleInsertionIndex(siblings, 30), 2);
});

