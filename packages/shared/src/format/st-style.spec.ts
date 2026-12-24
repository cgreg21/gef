import { expect, it } from 'vitest';
import { coverStyle, textStyle } from './st-style.js';

it('textStyle uses whole pixels, one at least', () => {
  expect(textStyle(48.4, '#ffffff', true)).toBe('font-size: 48px; color: #ffffff; font-weight: bold;');
  expect(textStyle(0.2, 'red', false)).toBe('font-size: 1px; color: red; font-weight: normal;');
});

it('coverStyle keeps an address from ending the style', () => {
  expect(coverStyle('', 40, 8)).toBe('width: 40px; height: 40px; border-radius: 8px;');
  expect(coverStyle('file:///tmp/a.png', 40, 8)).toContain('background-image: url("file:///tmp/a.png"); background-size: cover;');
  expect(coverStyle('file:///a"); color: red; (\'b', 40, 8)).toContain('url("file:///a%22%29;%20color:%20red;%20%28%27b")');
});
