import { ChromeActorManager } from '../chrome/chrome-actor-manager.js';
import { AnimationManager } from '../animation/animation-manager.js';
import { ResourceScope } from '../resources/resource-scope.js';
import { disconnect, type SignalEmitter } from '../resources/signal-disconnect.js';
import type { TaskScheduler } from '../scheduling/task-scheduler.js';

/**
 * Owns the lifetime of resources created by one feature or UI component.
 */
export class LifecycleScope<T extends object = object> {
    readonly cleanup = new ResourceScope();
    readonly animations = new AnimationManager();
    private destroyed = false;

    constructor(
        readonly tasks?: TaskScheduler,
        readonly chrome?: ChromeActorManager<T>,
    ) {}

    add(cleanup: () => void): void {
        this.cleanup.add(cleanup);
    }

    /** Listens to a signal until the scope is destroyed, or until the returned function is called. */
    connect(emitter: SignalEmitter, signal: string, callback: (...args: any[]) => unknown): () => void {
        return this.cleanup.connect(emitter, signal, callback);
    }

    addSignal(
        emitter: { disconnect(id: number): void },
        signalId: number,
    ): void {
        this.cleanup.add(disconnect(emitter, signalId));
    }

    run(callback: () => void): void {
        if (!this.destroyed)
            callback();
    }

    destroy({preserveChromeActor}: {preserveChromeActor?: T} = {}): void {
        if (this.destroyed)
            return;
        this.destroyed = true;
        // Stop asynchronous callbacks before releasing their dependent resources.
        this.tasks?.destroy();
        this.animations.destroy();
        this.cleanup.dispose();
        if (preserveChromeActor)
            this.chrome?.destroyExcept(preserveChromeActor);
        else
            this.chrome?.destroy();
    }

    get isDestroyed(): boolean {
        return this.destroyed;
    }
}
