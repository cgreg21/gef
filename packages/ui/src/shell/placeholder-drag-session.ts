import {getActorParent, removeActorFromParent} from './actor-utils.js';
import {DragSession} from '../../../runtime/src/drag/drag-session.js';

/** Shell actors are typed loosely here: GEF reads them structurally (see ShellActor). */
type ClutterActor = any;

export interface PlaceholderDragState {
    actor: ClutterActor;
    parent: ClutterActor;
    index: number;
    placeholder: ClutterActor;
    visible: boolean;
}

/** Movable in-layout preview; the source remains on stage for safe native allocation. */
export class PlaceholderDragSession {
    private readonly session = new DragSession<PlaceholderDragState>(state => {
        try {
            removeActorFromParent(state.placeholder);
            if (!getActorParent(state.actor)) {
                state.parent.insert_child_at_index(state.actor,
                    Math.min(state.index, state.parent.get_n_children()));
            }
        } catch (error) {
            console.warn('G-OS : restauration du déplacement impossible', error);
        } finally {
            try {
                state.actor.visible = state.visible;
            } finally {
                state.placeholder.destroy();
            }
        }
    });

    constructor(private readonly toolkit: {readonly Clone: new (properties: Record<string, unknown>) => any}) {}

    begin(actor: ClutterActor, dragActor: ClutterActor): PlaceholderDragState | null {
        this.finish();
        const parent = getActorParent(actor);
        if (!parent || !dragActor)
            return null;
        let source: ClutterActor;
        try {
            if (actor.get_parent() !== parent)
                return null;
            source = dragActor.get_child_at_index(0) ?? dragActor;
        } catch (error) {
            console.warn('G-OS : aperçu du déplacement indisponible', error);
            return null;
        }
        const index = (parent as ClutterActor).get_children().indexOf(actor);
        if (index < 0)
            return null;
        const [width, height] = actor.get_size();
        const placeholder = new this.toolkit.Clone({source, width, height, reactive: false});
        placeholder.set_size(width, height);
        placeholder.y_expand = true;
        const state = {actor, parent, index, placeholder, visible: actor.visible};
        this.session.begin(state);
        try {
            (parent as ClutterActor).insert_child_at_index(placeholder, index);
            actor.hide();
        } catch (error) {
            this.finish();
            throw error;
        }
        return state;
    }

    move(parent: ClutterActor, index: number): void {
        const state = this.session.current;
        if (!state)
            return;
        const currentParent = getActorParent(state.placeholder);
        if (currentParent === parent && parent.get_children().indexOf(state.placeholder) === index)
            return;
        if (currentParent && !removeActorFromParent(state.placeholder, currentParent))
            return;
        parent.insert_child_at_index(state.placeholder, index);
    }

    returnHome(): void {
        const state = this.session.current;
        if (!state)
            return;
        const index = (state.parent as ClutterActor).get_children().filter((actor: ClutterActor) => actor !== state.placeholder).indexOf(state.actor);
        if (index >= 0)
            this.move(state.parent, index);
    }

    finish(): void {
        this.session.finish(false);
    }
}
