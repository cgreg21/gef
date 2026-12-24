import { describe, expect, it } from 'vitest';
import { isRecord, readList, readRecord } from './read-json.js';

const isName = (value: unknown): value is string => typeof value === 'string' && value !== '';

describe('read-json', () => {
  it('keeps the valid items of a list', () => {
    expect(readList('["a", 1, "", null, "b"]', isName)).toEqual(['a', 'b']);
    expect(readList('["a", 1]')).toEqual(['a', 1]);
  });

  it('gives an empty list for anything else', () => {
    for (const text of ['', '{', '{"a":1}', 'null', '"a"']) expect(readList(text, isName)).toEqual([]);
  });

  it('gives an object, or an empty one for anything else', () => {
    expect(readRecord('{"a":1}')).toEqual({ a: 1 });
    for (const text of ['', '{', '[1]', 'null', '3']) expect(readRecord(text)).toEqual({});
  });

  it('tells an object from a list and from null', () => {
    expect([{}, [], null, undefined, 'a'].map(isRecord)).toEqual([true, false, false, false, false]);
  });
});
