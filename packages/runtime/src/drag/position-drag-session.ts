import {DragSession} from './drag-session.js';

type Point = [number, number];
type Bounds = {minX: number; minY: number; maxX: number; maxY: number};
type PositionActor = {
    get_position(): readonly number[];
    set_position(x: number, y: number): void;
};
type PositionState = {origin: Point; pointer: Point; destination: Point};

/** Adapts a drag transaction to an actor's own coordinate space. */
export class PositionDragSession {
    private readonly session: DragSession<PositionState>;
    private disposed = false;

    constructor(
        private readonly actor: PositionActor,
        private readonly pointer: () => readonly number[],
        private readonly bounds: () => Bounds | null,
        onCommit: (destination: Point, origin: Point) => void,
        private readonly canRestore: () => boolean = () => true,
    ) {
        this.session = new DragSession((state, success) => {
            if (success)
                onCommit(state.destination, state.origin);
            else if (this.canRestore())
                this.actor.set_position(...state.origin);
        });
    }

    begin(): void {
        if (this.disposed)
            return;
        this.session.finish(false);
        const [x = 0, y = 0] = this.actor.get_position();
        const [pointerX = 0, pointerY = 0] = this.pointer();
        this.session.begin({origin: [x, y], pointer: [pointerX, pointerY], destination: [x, y]});
    }

    motion(event: {x: number; y: number}): void {
        const state = this.session.current;
        if (!state)
            return;
        const bounds = this.bounds();
        if (!bounds)
            return;
        const x = Math.round(Math.max(bounds.minX, Math.min(state.origin[0] + event.x - state.pointer[0], bounds.maxX)));
        const y = Math.round(Math.max(bounds.minY, Math.min(state.origin[1] + event.y - state.pointer[1], bounds.maxY)));
        state.destination = [x, y];
        this.actor.set_position(x, y);
    }

    finish(success: boolean): void {
        this.session.finish(success);
    }

    dispose(): void {
        if (this.disposed)
            return;
        this.disposed = true;
        this.session.finish(false);
    }
}
