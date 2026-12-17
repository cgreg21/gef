import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { AnimationManager, type AnimationTarget } from './animation-manager.js';

function actor(): AnimationTarget & {ease: ReturnType<typeof vi.fn>; remove_transition: ReturnType<typeof vi.fn>} {
  return {ease: vi.fn(), remove_transition: vi.fn()};
}

test('a new animation on a key cancels the previous transitions of that key', () => {
  const manager = new AnimationManager();
  const target = actor();
  manager.animate('dock', target, {opacity: 0, scale_x: 1}, {durationMs: 100, mode: 1});
  manager.animate('dock', target, {opacity: 255}, {durationMs: 100, mode: 1});
  assert.deepEqual(target.remove_transition.mock.calls, [['opacity'], ['scale-x']]);
  assert.equal(manager.size, 1);
});

test('onComplete runs once and clears the active animation', () => {
  const manager = new AnimationManager();
  const target = actor();
  const done = vi.fn();
  manager.animate('panel', target, {opacity: 0}, {durationMs: 50, mode: 1, onComplete: done});
  const params = target.ease.mock.calls[0]![0] as {onComplete: () => void};
  params.onComplete();
  params.onComplete();
  assert.equal(done.mock.calls.length, 1);
  assert.equal(manager.size, 0);
});

test('destroy cancels everything and later requests are ignored', () => {
  const manager = new AnimationManager();
  const target = actor();
  manager.animate('a', target, {opacity: 0}, {durationMs: 50, mode: 1});
  manager.destroy();
  assert.equal(target.remove_transition.mock.calls.length, 1);
  manager.animate('b', target, {opacity: 0}, {durationMs: 50, mode: 1});
  assert.equal(target.ease.mock.calls.length, 1);
  assert.equal(manager.isDestroyed, true);
});
