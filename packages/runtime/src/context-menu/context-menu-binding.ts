import { ResourceScope } from '../resources/resource-scope.js';
import { disconnect, removeAction } from '../resources/signal-disconnect.js';

/** Bind secondary click and, optionally, the native keyboard popup action. */
export function bindContextMenu({actor, menu, Clutter, keyboard = true}: {
    actor: any;
    menu: any;
    Clutter: any;
    keyboard?: boolean;
}): () => void {
    let disposed = false;
    const cleanup = new ResourceScope();
    const previousTooltipGate = actor.shouldShowTooltip;
    const tooltipGate = () => actor.hover && !menu.isOpen;
    actor.shouldShowTooltip = tooltipGate;
    cleanup.add(() => {
        if (actor.shouldShowTooltip !== tooltipGate)
            return;
        if (previousTooltipGate === undefined)
            delete actor.shouldShowTooltip;
        else
            actor.shouldShowTooltip = previousTooltipGate;
    });

    try {
        const click = new Clutter.ClickGesture({
            required_button: Clutter.BUTTON_SECONDARY,
            recognize_on_press: true,
        });
        click.connect('recognize', () => {
            if (!disposed)
                menu.toggle();
        });
        actor.add_action(click);
        cleanup.add(() => removeAction(actor, click));
        if (keyboard) {
            const popupSignal = actor.connect('popup-menu', () => {
                if (!disposed)
                    menu.open();
                return Clutter.EVENT_STOP;
            });
            cleanup.add(disconnect(actor, popupSignal));
        }
    } catch (error) {
        disposed = true;
        cleanup.dispose();
        throw error;
    }

    return () => {
        if (disposed)
            return;
        disposed = true;
        cleanup.dispose();
    };
}
