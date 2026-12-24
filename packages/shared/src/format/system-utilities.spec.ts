import { test } from 'vitest';
import assert from 'node:assert/strict';
import { batteryIcon, cpuUsage, formatBytes, formatDuration, parseSystemStats, percentOf, rateText } from './system-utilities.js';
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

test('a rate keeps three digits at most', () => {
  assert.deepEqual([0, 805, 1000, 12 * 1024, 999.6 * 1024, 3 * 1024 ** 3].map(rateText),
    ['0 o/s', '805 o/s', '1,0 Kio/s', '12 Kio/s', '1,0 Mio/s', '3,0 Gio/s']);
});

test('the icon and the bar of a level stay within their limits', () => {
  assert.equal(batteryIcon(78, false), 'battery-level-80-symbolic');
  assert.equal(batteryIcon(3, true), 'battery-level-0-charging-symbolic');
  assert.equal(batteryIcon(104, true), 'battery-level-100-charged-symbolic');
  assert.deepEqual([-5, 0, 42, 130].map((percent) => percentOf(percent, 200)), [0, 0, 84, 200]);
});
