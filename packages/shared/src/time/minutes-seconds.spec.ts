import { describe, expect, it } from 'vitest';
import { formatMinutesSeconds } from './minutes-seconds.js';

describe('formatMinutesSeconds', () => {
  it('formats seconds as m:ss', () => {
    expect(formatMinutesSeconds(0)).toBe('0:00');
    expect(formatMinutesSeconds(185)).toBe('3:05');
    expect(formatMinutesSeconds(3600)).toBe('60:00');
  });
});
