import { describe, expect, it } from 'vitest';
import { clamp } from './clamp.js';
import { rectangleContains } from './rectangle.js';

describe('clamp and rectangleContains', () => {
  it('limits a value to its range', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it('excludes the right and bottom edges', () => {
    const rectangle = { x: 10, y: 20, width: 30, height: 40 };
    expect(rectangleContains(rectangle, 10, 20)).toBe(true);
    expect(rectangleContains(rectangle, 40, 20)).toBe(false);
    expect(rectangleContains(rectangle, 10, 60)).toBe(false);
  });
});
