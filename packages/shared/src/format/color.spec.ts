import { describe, expect, it } from 'vitest';
import { cssColor, parseColor } from './color.js';

describe('parseColor', () => {
  it('reads the three lengths of hexadecimal colours', () => {
    expect(parseColor('#ff0000')).toEqual({ red: 1, green: 0, blue: 0, alpha: 1 });
    expect(parseColor(' #F00 ')).toEqual({ red: 1, green: 0, blue: 0, alpha: 1 });
    expect(parseColor('#00000080').alpha).toBe(128 / 255);
  });

  it('falls back to white, or to the given colour', () => {
    const black = { red: 0, green: 0, blue: 0, alpha: 1 };
    expect(parseColor('nope')).toEqual({ red: 1, green: 1, blue: 1, alpha: 1 });
    expect(parseColor('#12', black)).toBe(black);
  });
});

it('cssColor multiplies the alpha by the opacity, kept from 0 to 100', () => {
  expect(cssColor('#ff453a')).toBe('rgba(255, 69, 58, 1)');
  expect(cssColor('#ffffff', 50)).toBe('rgba(255, 255, 255, 0.5)');
  expect(cssColor('#00000080', 150)).toBe('rgba(0, 0, 0, 0.5)');
});
