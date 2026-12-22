declare function logError(error: unknown, message: string): void;

import { DelegateManager, LifecycleScope, removeAction } from '../../../runtime/src/index.js';
import { shellModules } from './mount.js';

/** Shell actors are typed loosely here: GEF reads them structurally (see ShellActor). */
type ClutterActor = any;
const dnd = () => shellModules().DND;
const gObject = () => shellModules().GObject;

type DelegateActor = ClutterActor & {
    _delegate?: Record<string, unknown> | null;
};

function logCleanupError(error: unknown, message: string): void {
    try {
        logError(error as Error, message);
    } catch {
        // Logging must never interrupt release of the remaining DND resources.
    }
}

function disconnectIfConnected(emitter: {disconnect(id: number): void}, id: number): void {
    if (emitter instanceof gObject().Object && !gObject().signal_handler_is_connected(emitter, id))
        return;
    emitter.disconnect(id);
}

export interface DragSourceCallbacks {
    onBegin?: () => void;
    onMotion?: (event: any) => void;
    onEnd?: (success: boolean) => void;
    onCancelled?: () => void;
    onDestroy?: () => void;
}

export interface DragSourceOptions {
    dragActorOpacity?: number;
    requiresLayoutEditing?: boolean;
}

export interface DropTargetDelegate {
    handleDragOver?: (...args: any[]) => number;
    acceptDrop?: (...args: any[]) => boolean;
    [key: string]: unknown;
}

interface SourceRegistration {
    dispose: () => void;
    setLayoutEditing: (editing: boolean) => void;
}

/**
 * Owns GNOME Shell drag sources and drop-target delegates.
 *
 * This class deliberately knows nothing about item ordering, insertion
 * geometry, previews, folders or removal policies. Features provide those
 * behaviors through delegates and lifecycle callbacks.
 */
export class DragAndDropController {
    private sources = new Map<DelegateActor, SourceRegistration>();
    private readonly delegates = new DelegateManager<DelegateActor>();
    private targets = new Map<DelegateActor, () => void>();
    private destroyed = false;
    private layoutEditing = false;

    get isLayoutEditing(): boolean {
        return this.layoutEditing;
    }

    setLayoutEditing(editing: boolean): void {
        if (this.destroyed)
            return;
        this.layoutEditing = editing;
        for (const source of this.sources.values())
            source.setLayoutEditing(editing);
    }

    registerSource(
        actor: DelegateActor,
        delegate: Record<string, unknown>,
        callbacks: DragSourceCallbacks = {},
        options: DragSourceOptions = {},
        lifecycle?: LifecycleScope,
    ): () => void {
        if (this.destroyed)
            return () => {};

        this.unregisterSource(actor);

        const removeDelegate = this.delegates.add(actor, delegate);

        let draggable: ReturnType<any>;
        let dragActions: ClutterActor[] = [];
        try {
            const previousActions = new Set(actor.get_actions());
            draggable = dnd().makeDraggable(actor, {
                dragActorOpacity: options.dragActorOpacity,
            });
            dragActions = actor.get_actions().filter((action: any) => !previousActions.has(action));
        } catch (error) {
            removeDelegate();
            throw error;
        }
        const setLayoutEditing = (editing: boolean) => {
            if (options.requiresLayoutEditing) {
                for (const action of dragActions)
                    action.enabled = editing;
            }
        };

        let disposed = false;
        let actorDestroying = false;
        let dragMonitor: {dragMotion: (event: any) => number} | null = null;
        const signalIds: number[] = [];
        const removeDragMonitor = () => {
            if (!dragMonitor)
                return;
            const monitor = dragMonitor;
            dragMonitor = null;
            try {
                dnd().removeDragMonitor(monitor);
            } catch (error) {
                // A monitor may already have been removed during Shell teardown.
                logCleanupError(error, 'Unable to remove g-os drag monitor');
            }
        };

        const dispose = () => {
            if (disposed)
                return;
            disposed = true;
            removeDragMonitor();
            for (const signalId of signalIds) {
                try {
                    disconnectIfConnected(draggable, signalId);
                } catch (error) {
                    logCleanupError(error, 'Unable to disconnect g-os drag signal');
                }
            }
            // Leave the actor's one-shot destroy handler connected. When an
            // actor is disposed by GNOME, disconnecting from it during teardown
            // can target an already-finalized St.Button; the destroy signal will
            // release the handler automatically.
            if (!actorDestroying) {
                for (const action of dragActions) {
                    try {
                        removeAction(actor, action);
                    } catch (error) {
                        logCleanupError(error, 'Unable to remove g-os drag gesture');
                    }
                }
            }
            removeDelegate();
            this.sources.delete(actor);
        };

        try {
            signalIds.push(draggable.connect('drag-begin', () => {
                if (disposed)
                    return;
                callbacks.onBegin?.();
                // onBegin may synchronously unregister or destroy this source.
                if (disposed || !callbacks.onMotion)
                    return;
                dragMonitor = {
                    dragMotion: event => {
                        if (!disposed)
                            callbacks.onMotion?.(event);
                        return dnd().DragMotionResult.CONTINUE;
                    },
                };
                dnd().addDragMonitor(dragMonitor);
            }));
            signalIds.push(draggable.connect('drag-end', (_draggable: any, _time: any, success: any) => {
                if (disposed)
                    return;
                removeDragMonitor();
                callbacks.onEnd?.(Boolean(success));
            }));
            signalIds.push(draggable.connect('drag-cancelled', () => {
                if (!disposed)
                    callbacks.onCancelled?.();
            }));
            actor.connect('destroy', () => {
                if (disposed)
                    return;
                // The actor is already emitting destroy; do not disconnect this
                // handler from the object while GNOME is disposing it.
                actorDestroying = true;
                try {
                    callbacks.onDestroy?.();
                } finally {
                    dispose();
                }
            });
            setLayoutEditing(this.layoutEditing);
            this.sources.set(actor, {dispose, setLayoutEditing});
            lifecycle?.add(dispose);
        } catch (error) {
            // Signal setup can fail part-way through; release every acquired
            // connection and restore the actor delegate before propagating it.
            dispose();
            throw error;
        }
        return dispose;
    }

    registerTarget(
        actor: DelegateActor,
        delegate: DropTargetDelegate,
        lifecycle?: LifecycleScope,
    ): () => void {
        if (this.destroyed)
            return () => {};

        this.unregisterTarget(actor);
        const removeDelegate = this.delegates.add(actor, delegate);
        let disposed = false;

        const dispose = () => {
            if (disposed)
                return;
            disposed = true;
            // The actor owns this one-shot handler; let its destroy signal
            // release it rather than disconnecting from a possibly disposed actor.
            removeDelegate();
            this.targets.delete(actor);
        };

        try {
            actor.connect('destroy', () => {
                // The destroy signal is already being delivered; disposal will
                // release the delegate without disconnecting from a dying actor.
                dispose();
            });
            this.targets.set(actor, dispose);
            lifecycle?.add(dispose);
        } catch (error) {
            // Restore the previous delegate if target setup fails part-way through.
            dispose();
            throw error;
        }
        return dispose;
    }

    hasSource(actor: DelegateActor): boolean {
        return this.sources.has(actor);
    }

    unregisterSource(actor: DelegateActor): void {
        this.sources.get(actor)?.dispose();
    }

    unregisterTarget(actor: DelegateActor): void {
        this.targets.get(actor)?.();
    }

    destroy(): void {
        if (this.destroyed)
            return;
        this.destroyed = true;
        for (const registration of [...this.sources.values()])
            registration.dispose();
        for (const dispose of [...this.targets.values()])
            dispose();
        this.sources.clear();
        this.targets.clear();
    }

    get sourceCount(): number {
        return this.sources.size;
    }

    get targetCount(): number {
        return this.targets.size;
    }

    get isDestroyed(): boolean {
        return this.destroyed;
    }
}
