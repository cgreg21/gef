import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cpuUsage, formatBytes, formatDuration, parseSystemStats } from './system-utilities.js';
import { errorMessage } from '../errors/error-message.js';

test('system statistics', () => {
  const stats = parseSystemStats('cpu  100 0 100 700 100 0 0 0\n', 'MemTotal: 1000 kB\nMemAvailable: 250 kB\n', '42.5 10', '0.75 0.5 0.2');
  assert.equal(stats.cpuTotal, 1000);
  assert.equal(stats.cpuIdle, 800);
  assert.equal(stats.memoryUsed, 750 * 1024);
  assert.equal(cpuUsage(stats, { ...stats, cpuTotal: 1100, cpuIdle: 850 }), 50);
  assert.equal(cpuUsage(null, stats), null);
  assert.equal(formatDuration(3_725_000), '1:02:05');
  assert.equal(formatBytes(1536), '1.5 Kio');
  assert.equal(errorMessage(new Error('x')), 'x');
});
