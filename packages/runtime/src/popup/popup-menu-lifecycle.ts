/**
 * Attach a native popup to its source. Registration is optional because some
 * hosts already register their menus separately.
 */
export function ownPopupMenu({source, menu, uiGroup, menuManager = null,
    closeOnDestroy = false, onDestroy = () => {}}: {
    source: any;
    menu: any;
    uiGroup: any;
    menuManager?: any;
    closeOnDestroy?: boolean;
    onDestroy?: () => void;
}): () => void {
    let disposed = false;
    let sourceSignal: number | null = null;
    let registered = false;

    const release = (menuDestroyed: boolean, sourceDestroying = false, setupFailed = false) => {
        if (disposed)
            return;
        disposed = true;
        try {
            // PopupMenu sets this flag before a source actor finishes destroying.
            if (sourceSignal !== null && !sourceDestroying && !menu._sourceActorDestroyed)
                source.disconnect(sourceSignal);
        } finally {
            sourceSignal = null;
            try {
                onDestroy();
            } finally {
                try {
                    if (!menuDestroyed && !setupFailed && closeOnDestroy)
                        menu.close({animate: false});
                } finally {
                    try {
                        if (registered) {
                            registered = false;
                            menuManager.removeMenu(menu);
                        }
                    } finally {
                        if (!menuDestroyed)
                            menu.destroy();
                    }
                }
            }
        }
    };

    const dispose = () => release(false);
    try {
        uiGroup.add_child(menu.actor);
        menu.actor.hide();
        // Connect before the manager so removal disconnects its own destroy hook.
        menu.connect?.('destroy', () => release(true));
        if (menuManager) {
            registered = true;
            menuManager.addMenu(menu);
        }
        sourceSignal = source.connect('destroy', () => release(false, true));
    } catch (error) {
        try {
            release(false, false, true);
        } catch (cleanupError) {
            throw new AggregateError([error, cleanupError], 'Popup menu setup and rollback failed');
        }
        throw error;
    }
    return dispose;
}
