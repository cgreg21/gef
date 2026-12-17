/** Actors are read structurally, so any Clutter actor of the Shell can be snapshotted. */
type Actor = any;

export const HIGHLIGHT_NAME = 'g-os-debug-highlight-overlay';

export type ActorNode = {
    id: number;
    typeName: string;
    name: string | null;
    visible: boolean;
    mapped: boolean;
    childCount: number;
    allocation: {x: number; y: number; width: number; height: number} | null;
    children: ActorNode[];
};

type SnapshotOptions = {
    maxDepth?: number;
    maxNodes?: number;
    getActorId: (actor: Actor) => number;
    actorMap: Map<number, Actor>;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) =>
    Math.max(min, Math.min(Number.isInteger(value) ? value as number : fallback, max));

const attempt = <T>(read: () => T, fallback: T): T => {
    try { return read(); } catch { return fallback; }
};

function allocationOf(actor: Actor): ActorNode['allocation'] {
    return attempt(() => {
        if (!actor.has_allocation()) return null;
        const box = actor.get_allocation_box();
        return {x: box.x1, y: box.y1, width: box.x2 - box.x1, height: box.y2 - box.y1};
    }, null);
}

/** A bounded copy of the actor tree, without the debug highlight itself. */
export function snapshotStage(stage: Actor | null, options: SnapshotOptions): {root: ActorNode | null; truncated: boolean} {
    if (!stage) return {root: null, truncated: false};
    const depthLimit = clamp(options.maxDepth, 12, 0, 32);
    const nodeLimit = clamp(options.maxNodes, 500, 1, 2000);
    let visited = 0;
    let truncated = false;
    const visit = (actor: Actor, depth: number): ActorNode | null => {
        if (visited >= nodeLimit) {
            truncated = true;
            return null;
        }
        visited++;
        const id = options.getActorId(actor);
        options.actorMap.set(id, actor);
        const children: ActorNode[] = [];
        const actors = attempt(() => actor.get_children(), null);
        if (!actors) truncated = true;
        else if (depth >= depthLimit) truncated ||= actors.length > 0;
        else for (const child of actors) {
            if (attempt(() => child.get_name(), null) === HIGHLIGHT_NAME) continue;
            const node = visit(child, depth + 1);
            if (!node) break;
            children.push(node);
        }
        return {
            id,
            typeName: actor.constructor?.name ?? 'Actor',
            name: attempt(() => actor.get_name() ?? null, null),
            visible: attempt(() => actor.is_visible(), false),
            mapped: attempt(() => actor.is_mapped(), false),
            childCount: actors?.length ?? 0,
            allocation: allocationOf(actor),
            children,
        };
    };
    return {root: visit(stage, 0), truncated};
}
