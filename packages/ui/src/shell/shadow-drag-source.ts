import type {LifecycleScope} from '../../../runtime/src/lifecycle/lifecycle-scope.js';

/** Shell actors are typed loosely here: GEF reads them structurally (see ShellActor). */
type ClutterActor = any;
import type {DragAndDropController, DragSourceCallbacks, DragSourceOptions} from './drag-and-drop.js';
import {createOverlayHolder} from './components.js';

export type ShadowDragSourceOptions = {
    controller: DragAndDropController;
    actor: ClutterActor & {_delegate?: Record<string, unknown> | null};
    visualActor?: ClutterActor;
    St: any;
    Clutter: any;
    delegate?: Record<string, unknown>;
    callbacks?: DragSourceCallbacks;
    onDragActor?: (dragActor: ClutterActor) => void;
    options?: DragSourceOptions;
    lifecycle?: LifecycleScope | null;
};

/**
 * Register a source using the shared GNOME Shell drag visual.
 *
 * The visual actor is cloned into a styled St container before feature callbacks
 * replace or hide the original actor. Features only supply their drag delegate
 * and behavior; clone sizing, shadow and cleanup stay identical everywhere.
 */
export function registerShadowDragSource({
    controller,
    actor,
    visualActor = actor,
    Clutter,
    delegate = {},
    callbacks = {},
    onDragActor,
    options = {},
    lifecycle = null,
}: ShadowDragSourceOptions) {
    let dragActor: ClutterActor | null = null;
    const createDragActor = () => {
        const [width, height] = visualActor.get_size();
        const container = createOverlayHolder({styleClass: 'g-os-dnd-drag-actor', width, height});
        container.add_child(new Clutter.Clone({source: visualActor, reactive: false}));
        return container;
    };
    controller.unregisterSource(actor);
    const originalDelegate = actor._delegate;
    const delegateGetDragActorSource = delegate.getDragActorSource as ((...args: any[]) => unknown) | undefined;
    const originalGetDragActorSource = originalDelegate?.getDragActorSource as
        ((...args: any[]) => unknown) | undefined;
    const getDragActorSource = delegateGetDragActorSource
        ? (...args: any[]) => delegateGetDragActorSource.apply(delegate, args)
        : originalGetDragActorSource
            ? (...args: any[]) => originalGetDragActorSource.apply(originalDelegate, args)
            : () => visualActor;
    const finish = (callback: () => void) => {
        try {
            callback?.();
        } finally {
            dragActor = null;
        }
    };

    return controller.registerSource(actor, {
        ...delegate,
        getDragActorSource,
        getDragActor: () => {
            // GNOME Shell may request the actor before emitting drag-begin.
            // Keep that exact actor so the begin callback and Shell share it.
            dragActor ??= createDragActor();
            return dragActor;
        },
    }, {
        ...callbacks,
        onBegin: () => {
            // Reuse the actor already requested by GNOME Shell, or create it
            // only if this Shell version emits drag-begin before requesting it.
            dragActor ??= createDragActor();
            callbacks.onBegin?.();
            onDragActor?.(dragActor!);
        },
        onEnd: success => finish(() => callbacks.onEnd?.(success)),
        onCancelled: () => finish(() => callbacks.onCancelled?.()),
        onDestroy: () => finish(() => callbacks.onDestroy?.()),
    }, options, lifecycle ?? undefined);
}
