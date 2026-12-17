/** A key filter: exact names, prefixes ending with `*`, or a predicate. */
export type KeyFilter = readonly string[] | ((key: string) => boolean);

export function matchesKey(filter: KeyFilter, key: string): boolean {
  if (typeof filter === 'function') return filter(key);
  return filter.some((entry) => (entry.endsWith('*') ? key.startsWith(entry.slice(0, -1)) : entry === key));
}
