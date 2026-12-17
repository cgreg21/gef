/**
 * Resolve an insertion slot from item midpoints on a single axis.
 * Works for horizontal and vertical layouts and refuses incomplete geometry.
 */
export function resolveInsertionIndex(
    midpoints: readonly (number | null)[],
    coordinate: number,
): number | null {
    if (!Number.isFinite(coordinate) ||
        midpoints.some((midpoint, index) => midpoint === null || !Number.isFinite(midpoint) ||
            (index > 0 && midpoint < midpoints[index - 1]!)))
        return null;

    let index = 0;
    for (const midpoint of midpoints) {
        if (midpoint !== null && coordinate > midpoint)
            index++;
    }
    return index;
}

export interface InsertionSibling {
    visible: boolean;
    midpoint: number | null;
}

/**
 * Resolve an insertion index among siblings of which some are hidden.
 *
 * A hidden actor is not laid out: its position is stale or empty and says
 * nothing about where it sits. Only visible siblings are measured; the result
 * is still an index into the full list, placed before the visible sibling the
 * coordinate precedes, or right after the last visible one.
 */
export function resolveVisibleInsertionIndex(
    siblings: readonly InsertionSibling[],
    coordinate: number,
): number | null {
    const visible = siblings.map((sibling, index) => ({...sibling, index})).filter(sibling => sibling.visible);
    const slot = resolveInsertionIndex(visible.map(sibling => sibling.midpoint), coordinate);
    if (slot === null)
        return null;
    if (slot < visible.length)
        return visible[slot]!.index;
    return visible.length ? visible[visible.length - 1]!.index + 1 : 0;
}

/**
 * Resolve the destination index for a reorder operation where the dragged
 * item is removed from its original slot before insertion. Equal midpoints
 * retain the original stable tie-breaking behavior.
 */
export function resolveReorderInsertionIndex(
    midpoints: readonly (number | null)[],
    coordinate: number,
    sourceIndex: number,
): number | null {
    if (!Number.isFinite(coordinate) || !Number.isInteger(sourceIndex) ||
        sourceIndex < 0 || sourceIndex >= midpoints.length ||
        midpoints.some((midpoint, index) => midpoint === null || !Number.isFinite(midpoint) ||
            (index > 0 && midpoint < midpoints[index - 1]!)))
        return null;

    let targetIndex = midpoints.findIndex((midpoint, index) =>
        coordinate < midpoint! || (coordinate === midpoint && sourceIndex > index));
    if (targetIndex < 0)
        targetIndex = midpoints.length;
    if (sourceIndex < targetIndex)
        targetIndex--;
    return targetIndex;
}
