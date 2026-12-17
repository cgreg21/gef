export type CustomizationAction = {label: string; activate: () => unknown};

/** Add only supported actions; native menu activation retains its close policy. */
export function appendCustomizationActions(menu: any, actions: {
    configure?: CustomizationAction;
    hide?: CustomizationAction;
    reset?: CustomizationAction;
}): void {
    for (const action of [actions.configure, actions.hide, actions.reset]) {
        if (action)
            menu.addAction(action.label, action.activate);
    }
}
