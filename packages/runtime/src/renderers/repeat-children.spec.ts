import { describe, expect, it } from 'vitest';
import { syncAppendedChildren, syncIndexedChildren } from './repeat-children.js';

type Row = { key: string };
const [a, b, c, d, x] = ['a', 'b', 'c', 'd', 'x'].map((key) => ({ key })) as [Row, Row, Row, Row, Row];

// Model the native contract independently: an insert requires a detached child;
// a move takes an attached child out before interpreting the new position.
function container(initial: Row[], failAt = 0) {
  const children = [...initial];
  const calls = { insert: 0, move: 0, remove: 0 };
  let attempts = 0;
  const before = (op: keyof typeof calls) => {
    if (++attempts === failAt) throw new Error('native failure');
    calls[op]++;
  };
  const detach = (child: Row) => {
    const index = children.indexOf(child);
    if (index < 0) throw new Error('child is not attached');
    children.splice(index, 1);
  };
  const place = (child: Row, previous: Row | null, index: number) => {
    if (children.includes(child)) throw new Error('child is already attached');
    if (index < 0 || index > children.length || (children[index - 1] ?? null) !== previous) {
      throw new Error('GTK sibling and St index disagree');
    }
    children.splice(index, 0, child);
  };
  const ops = {
    insert(child: Row, previous: Row | null, index: number) { before('insert'); place(child, previous, index); },
    move(child: Row, previous: Row | null, index: number) { before('move'); detach(child); place(child, previous, index); },
    append(child: Row) { before('insert'); place(child, children.at(-1) ?? null, children.length); },
    remove(child: Row) { before('remove'); detach(child); },
    removalError: 'missing removal', appendError: 'missing append',
  };
  return { children, calls, ops };
}

function* arrangements(rows: Row[]): Generator<Row[]> {
  yield [];
  for (const row of rows) {
    for (const rest of arrangements(rows.filter((item) => item !== row))) yield [row, ...rest];
  }
}

describe('native @for list edits', () => {
  it('uses the minimum number of moves for every ordered subset of four existing rows and a new row', () => {
    const initial = [a, b, c, d];
    // Brute force oracle: a subset left untouched must occur in both lists in the same order.
    const subsets = Array.from({ length: 1 << initial.length }, (_, mask) => initial.filter((_, i) => mask & (1 << i)));
    for (const next of arrangements([...initial, x])) {
      const retained = next.filter((row) => initial.includes(row)).length;
      const kept = Math.max(...subsets.filter((subset) => subset.every((row, i) =>
        next.includes(row) && (i === 0 || next.indexOf(subset[i - 1]!) < next.indexOf(row)),
      )).map((subset) => subset.length));
      const { children, calls, ops } = container(initial);
      syncIndexedChildren(initial, next, ops);
      expect(children).toEqual(next);
      expect(calls).toEqual({ insert: next.length - retained, move: retained - kept, remove: initial.length - retained });
    }
  });

  it.each([['indexed', syncIndexedChildren], ['append-only', syncAppendedChildren]] as const)(
    'restores every successful mutation after a %s native failure, then accepts a retry', (_mode, sync) => {
      const initial = [a, b, c, d];
      const next = [d, x, a]; // one move, one insertion and two removals on the indexed path
      const success = container(initial);
      sync(initial, next, success.ops);
      const calls = Object.values(success.calls).reduce((sum, n) => sum + n, 0);
      for (let failAt = 1; failAt <= calls; failAt++) {
        const { children, ops } = container(initial, failAt);
        expect(() => sync(initial, next, ops)).toThrow('native failure');
        expect(children).toEqual(initial);
        sync(initial, next, ops);
        expect(children).toEqual(next);
      }
    },
  );

  it('keeps an unchanged prefix attached on append-only containers', () => {
    const initial = [a, b, c];
    const { children, calls, ops } = container(initial);
    syncAppendedChildren(initial, [a, b, x, c], ops);
    expect(children).toEqual([a, b, x, c]);
    expect(calls).toEqual({ insert: 2, move: 0, remove: 1 });
  });
});
