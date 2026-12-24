/** Reads the JSON of a setting or of a file, which the user or an older version may have written: it never throws. */

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The valid items of a list; none when the text is not a list. Without `isValid`, every item is kept as it is. */
export function readList<Item = any>(text: string, isValid?: (value: any) => value is Item): Item[] {
  const value = parse(text);
  if (!Array.isArray(value)) return [];
  return isValid ? value.filter(isValid) : value;
}

/** An object by key; empty when the text is not one. */
export function readRecord(text: string): Record<string, unknown> {
  const value = parse(text);
  return isRecord(value) ? value : {};
}
