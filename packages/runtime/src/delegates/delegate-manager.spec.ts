import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DelegateManager } from './delegate-manager.js';

type Host = {_delegate?: Record<string, unknown> | null};

test('layers compose and removing one in any order keeps the others', () => {
  const manager = new DelegateManager<Host>();
  const host: Host = {};
  const removeA = manager.add(host, {a: 1});
  const removeB = manager.add(host, {b: 2});
  assert.equal(host._delegate?.['a'], 1);
  assert.equal(host._delegate?.['b'], 2);
  removeA();
  assert.equal(host._delegate?.['a'], undefined);
  assert.equal(host._delegate?.['b'], 2);
  removeB();
  assert.equal('_delegate' in host && host._delegate !== undefined, false);
  assert.equal(manager.size, 0);
});

test('disposing a layer twice is harmless', () => {
  const manager = new DelegateManager<Host>();
  const host: Host = {};
  const remove = manager.add(host, {a: 1});
  remove();
  remove();
  assert.equal(manager.size, 0);
});
