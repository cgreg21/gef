/** Owns one drag transaction; cancellation and completion release it once. */
export class DragSession<T extends object> {
    private state: T | null = null;

    constructor(private readonly onFinish: (state: T, success: boolean) => void) {}

    get current(): T | null {
        return this.state;
    }

    begin(state: T): void {
        this.finish(false);
        this.state = state;
    }

    finish(success: boolean): void {
        const state = this.state;
        if (!state)
            return;
        this.state = null;
        this.onFinish(state, success);
    }
}
