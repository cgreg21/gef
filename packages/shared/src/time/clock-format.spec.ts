import { test } from 'vitest';
import assert from 'node:assert/strict';
import { clockFormatNeedsSeconds, formatClock } from './clock-format.js';

test('clock formats', () => {
  const date = { format: (pattern: string) => pattern.replace('%H', '12').replace('%M', '34') };
  assert.equal(formatClock(date, '%H:%M'), '12:34');
  assert.throws(() => formatClock(date, ''), RangeError);
  assert.equal(clockFormatNeedsSeconds('%H:%M:%S'), true);
  assert.equal(clockFormatNeedsSeconds('%H:%M %%S'), false);
});

