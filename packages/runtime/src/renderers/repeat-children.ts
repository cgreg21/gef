/** Native insertion/move positions refer to the order *after* taking the child out.
 * GTK uses the preceding sibling; Clutter uses the numeric index. */
interface ChildOperations<T> {
  insert(child: T, previous: T | null, index: number): void;
  move(child: T, previous: T | null, index: number): void;
  remove: ((child: T) => void) | undefined;
  removalError: string;
}

/** Next-list indices of a longest increasing subsequence of old positions.
 * New rows (-1) do not participate. Rows in this subsequence stay attached. */
function stationaryRows(positions: readonly number[]): Set<number> {
  const tails: number[] = [];
  const predecessor: number[] = [];
  for (let i = 0; i < positions.length; i++) {
    const position = positions[i]!;
    if (position < 0) continue;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (positions[tails[middle]!]! < position) low = middle + 1;
      else high = middle;
    }
    predecessor[i] = tails[low - 1] ?? -1;
    tails[low] = i;
  }
  const stable = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = predecessor[i]!) stable.add(i);
  return stable;
}

/** Sync an exclusively owned @for container, keeping the maximum number of retained
 * children in place. The caller commits the new list only after this returns. */
export function syncIndexedChildren<T extends object>(current: T[], next: T[], ops: ChildOperations<T>): void {
  const oldIndices = new Map<T, number>();
  current.forEach((child, i) => oldIndices.set(child, i));
  let retained = 0;
  let last = -1;
  let reordered = false;
  const positions = next.map((child) => {
    const index = oldIndices.get(child);
    if (index === undefined) return -1;
    retained++;
    if (index < last) reordered = true;
    last = index;
    return index;
  });
  const removed = retained < current.length;
  const added = next.length - retained;
  // A single initial insert needs no rollback. Any partial insertion may need undoing.
  if (!ops.remove && (removed || (added > 0 && (current.length > 0 || added > 1)))) {
    throw new Error(ops.removalError);
  }
  const stable = reordered ? stationaryRows(positions) : undefined;
  const order = [...current];
  const undo: Array<() => void> = [];
  let cursor = -1;
  try {
    for (let i = 0; i < next.length; i++) {
      const child = next[i]!;
      const isNew = positions[i] === -1;
      if (!isNew && (!stable || stable.has(i))) {
        cursor = order.indexOf(child, cursor + 1);
        continue;
      }
      const previous = next[i - 1] ?? null;
      if (isNew) {
        ops.insert(child, previous, ++cursor);
        undo.push(() => ops.remove!(child));
      } else {
        const from = order.indexOf(child);
        const oldPrevious = order[from - 1] ?? null;
        if (from > cursor) cursor++;
        ops.move(child, previous, cursor);
        undo.push(() => ops.move(child, oldPrevious, from));
        order.splice(from, 1);
      }
      order.splice(cursor, 0, child);
    }
    if (removed) {
      const wanted = new Set(next);
      // Remove last: a failed insert must not detach a row that was still visible.
      // Working backwards keeps the recorded index/sibling valid without splicing.
      for (let i = order.length - 1; i >= 0; i--) {
        const child = order[i]!;
        if (wanted.has(child)) continue;
        ops.remove!(child);
        const previous = order[i - 1] ?? null;
        undo.push(() => ops.insert(child, previous, i));
      }
    }
  } catch (error) {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]!();
    throw error;
  }
}

/** A push-only container can keep the common prefix. Detach from the end so a
 * failure halfway through removal can restore the old suffix by appending it. */
export function syncAppendedChildren<T extends object>(current: T[], next: T[], ops: {
  append: ((child: T) => void) | undefined;
  remove: ((child: T) => void) | undefined;
  appendError: string;
  removalError: string;
}): void {
  let prefix = 0;
  while (prefix < current.length && prefix < next.length && current[prefix] === next[prefix]) prefix++;
  const toRemove = current.length - prefix;
  const toAdd = next.length - prefix;
  if (!ops.remove && (toRemove > 0 || toAdd > 1)) throw new Error(ops.removalError);
  if (!ops.append && (toAdd > 0 || toRemove > 1)) throw new Error(ops.appendError);
  let remaining = current.length;
  let attached = prefix;
  try {
    for (; remaining > prefix; remaining--) ops.remove!(current[remaining - 1]!);
    for (; attached < next.length; attached++) ops.append!(next[attached]!);
  } catch (error) {
    while (attached > prefix) ops.remove!(next[--attached]!);
    for (let i = remaining; i < current.length; i++) ops.append!(current[i]!);
    throw error;
  }
}
