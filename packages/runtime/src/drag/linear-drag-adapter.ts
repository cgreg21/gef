import {resolveReorderInsertionIndex, resolveVisibleInsertionIndex} from '../../../shared/src/geometry/insertion.js';

type Axis = 0 | 1;
type Point = readonly [number, number];

export interface LinearDragActor {
    visible: boolean;
    get_transformed_position(): Point;
    get_transformed_size(): Point;
}

export function resolveLinearInsertion<T extends LinearDragActor>(actors: readonly T[], coordinate: number,
    axis: Axis, excluded: readonly (T | null | undefined)[] = []): {siblings: T[]; index: number} {
    const siblings = actors.filter(actor => !excluded.includes(actor));
    const index = resolveVisibleInsertionIndex(siblings.map(actor => ({
        visible: actor.visible,
        midpoint: actor.get_transformed_position()[axis] + actor.get_transformed_size()[axis] / 2,
    })), coordinate) ?? siblings.length;
    return {siblings, index};
}

/** Snapshot geometry stays stable while actors animate toward their new slots. */
export class LinearReorderAdapter<T extends LinearDragActor> {
    readonly items: T[];
    readonly sourceIndex: number;
    readonly slots: {position: Point; size: Point}[];

    constructor(items: readonly T[], private readonly source: T, private readonly axis: Axis) {
        this.items = [...items];
        this.sourceIndex = this.items.indexOf(source);
        if (this.sourceIndex < 0)
            throw new RangeError('Drag source is not part of the linear layout');
        this.slots = this.items.map(actor => ({
            position: actor.get_transformed_position(),
            size: actor.get_transformed_size(),
        }));
    }

    resolve(coordinate: number): number | null {
        return resolveReorderInsertionIndex(this.slots.map(slot =>
            slot.position[this.axis] + slot.size[this.axis] / 2), coordinate, this.sourceIndex);
    }

    translations(targetIndex: number): {actor: T; x: number; y: number}[] {
        if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= this.items.length)
            throw new RangeError('Invalid linear drag destination');
        const order = this.items.filter(actor => actor !== this.source);
        order.splice(targetIndex, 0, this.source);
        let sizeOffset = 0;
        const destinations = order.map((actor, index) => {
            const destination = this.slots[index]!.position[this.axis] + sizeOffset;
            sizeOffset += this.slots[this.items.indexOf(actor)]!.size[this.axis] - this.slots[index]!.size[this.axis];
            return destination;
        });
        return this.items.map((actor, index) => {
            const translation = destinations[order.indexOf(actor)]! - this.slots[index]!.position[this.axis];
            return {actor, x: this.axis === 0 ? translation : 0, y: this.axis === 1 ? translation : 0};
        });
    }
}
