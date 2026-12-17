import type { ComponentDefinition } from '../../../runtime/src/components/component-ref.js';
import type { InputProps } from '../../../runtime/src/components/input-props.js';
import { input } from '../../../runtime/src/components/signal-io.js';
import { mountActor, mountShellComponent } from './mount.js';
import { setChildWhenMapped, type ShellActor } from './actor-utils.js';

/*
 * The small Shell components of the extensions. Each one is a class with signal inputs and a render
 * function (the same template, written in TypeScript), so it needs no AOT build step in this package.
 */

/** Scroll policies of St: 1 scrolls when needed, 2 never. */
export type ScrollPolicy = 1 | 2;

/** A push button with a text label, centred on the row that holds it. */
export class ShellTextButton {
  readonly label = input('');
  readonly styleClass = input('button');
  readonly accessibleName = input('');
  readonly xExpand = input(false);
  readonly onClick = input<() => void>(() => {});
}

/**
 * A scroll view whose content is attached once GNOME has mapped it: St.ScrollView may allocate its child while
 * it is set, before the view is on stage.
 */
export class ShellScrollBox {
  readonly content = input<ShellActor | null>(null);
  readonly styleClass = input('');
  readonly hPolicy = input<ScrollPolicy>(2);
  readonly vPolicy = input<ScrollPolicy>(1);
  readonly overlay = input(false);
  readonly reactive = input(false);
  readonly clip = input(false);
  readonly expand = input(false);
  readonly style = input('');
}

/** Children stacked on top of each other, each placed by its own alignment. */
export class ShellOverlayHolder {
  readonly styleClass = input('');
  readonly width = input(-1);
  readonly height = input(-1);
  readonly expand = input(false);
}

/** Children placed at their own x and y (desktop icons, a stack fanned out). */
export class ShellFixedBox {
  readonly styleClass = input('');
  readonly width = input(-1);
  readonly height = input(-1);
}

/** The icon shown for a window or an app that has no picture of its own. */
export class ShellFallbackIcon {
  readonly size = input(48);
}

/** The icon at the start of a native popup-menu item. */
export class ShellMenuIcon {
  readonly iconName = input('');
}

/** An invisible point that a popup menu points to; its owner moves it. */
export class ShellMenuAnchor {}

const names = (list: readonly string[]) => list.map(name => ({ publicName: name, member: name }));

const textButton: ComponentDefinition<ShellTextButton, any> = {
  inputs: names(['label', 'styleClass', 'accessibleName', 'xExpand', 'onClick']),
  create: () => new ShellTextButton(),
  render: (instance, runtime) => runtime.element('StButton', {
    class: runtime.bind(() => instance.styleClass()),
    label: runtime.bind(() => instance.label()),
    accessibleName: runtime.bind(() => instance.accessibleName()),
    reactive: true,
    canFocus: true,
    trackHover: true,
    xExpand: runtime.bind(() => instance.xExpand()),
    yAlign: 2,
    clicked: () => instance.onClick()(),
  }, undefined),
};

const scrollBox: ComponentDefinition<ShellScrollBox, any> = {
  inputs: names(['content', 'styleClass', 'hPolicy', 'vPolicy', 'overlay', 'reactive', 'clip', 'expand', 'style']),
  create: () => new ShellScrollBox(),
  render: (instance, runtime) => runtime.element('StScrollView', {
    class: runtime.bind(() => instance.styleClass()),
    hscrollbarPolicy: runtime.bind(() => instance.hPolicy()),
    vscrollbarPolicy: runtime.bind(() => instance.vPolicy()),
    overlayScrollbars: runtime.bind(() => instance.overlay()),
    reactive: runtime.bind(() => instance.reactive()),
    clipToAllocation: runtime.bind(() => instance.clip()),
    xExpand: runtime.bind(() => instance.expand()),
    yExpand: runtime.bind(() => instance.expand()),
    style: runtime.bind(() => instance.style()),
    // The content is attached once the view is mapped (see setChildWhenMapped).
    // A binding, not a plain function: the host applies `ref` with set_property, as it does for templates.
    ref: runtime.bind(() => (scroll: ShellActor) => {
      const content = instance.content();
      if (content)
        setChildWhenMapped(scroll, content);
    }),
  }, undefined),
};

const overlayHolder: ComponentDefinition<ShellOverlayHolder, any> = {
  inputs: names(['styleClass', 'width', 'height', 'expand']),
  create: () => new ShellOverlayHolder(),
  render: (instance, runtime) => runtime.element('GosOverlay', {
    class: runtime.bind(() => instance.styleClass()),
    width: runtime.bind(() => instance.width()),
    height: runtime.bind(() => instance.height()),
    xExpand: runtime.bind(() => instance.expand()),
    yExpand: runtime.bind(() => instance.expand()),
    reactive: false,
  }, undefined),
};

const fixedBox: ComponentDefinition<ShellFixedBox, any> = {
  inputs: names(['styleClass', 'width', 'height']),
  create: () => new ShellFixedBox(),
  render: (instance, runtime) => runtime.element('StViewport', {
    class: runtime.bind(() => instance.styleClass()),
    width: runtime.bind(() => instance.width()),
    height: runtime.bind(() => instance.height()),
  }, undefined),
};

const fallbackIcon: ComponentDefinition<ShellFallbackIcon, any> = {
  inputs: names(['size']),
  create: () => new ShellFallbackIcon(),
  render: (instance, runtime) => runtime.element('StIcon', {
    'icon-name': 'application-x-executable-symbolic',
    iconSize: runtime.bind(() => instance.size()),
  }, undefined),
};

const menuIcon: ComponentDefinition<ShellMenuIcon, any> = {
  inputs: names(['iconName']),
  create: () => new ShellMenuIcon(),
  render: (instance, runtime) => runtime.element('StIcon', {
    class: 'popup-menu-icon',
    iconName: runtime.bind(() => instance.iconName()),
  }, undefined),
};

const menuAnchor: ComponentDefinition<ShellMenuAnchor, any> = {
  inputs: [],
  create: () => new ShellMenuAnchor(),
  render: (_instance, runtime) => runtime.element('StWidget', {
    width: 1,
    height: 1,
    opacity: 0,
    reactive: false,
  }, undefined),
};

/** Mounts a button; destroying its actor destroys the view. */
export function createTextButton(inputs: InputProps<Pick<ShellTextButton, 'label' | 'styleClass' | 'accessibleName' | 'xExpand' | 'onClick'>> = {}) {
  return mountShellComponent(textButton, inputs as Record<string, unknown>).view.node;
}

/** A scroll view that shows `content` once mapped; destroying it destroys the component. */
export function createScrollBox(content: ShellActor, options: InputProps<Omit<ShellScrollBox, 'content'>> = {}): any {
  return mountShellComponent(scrollBox, { ...options, content } as Record<string, unknown>).view.node;
}

/** Its children are stacked and placed by their own alignment. */
export const createOverlayHolder = (inputs: InputProps<Pick<ShellOverlayHolder, 'styleClass' | 'width' | 'height' | 'expand'>> = {}) =>
  mountShellComponent(overlayHolder, inputs as Record<string, unknown>).view.node as any;

export const createFixedBox = (inputs: InputProps<Pick<ShellFixedBox, 'styleClass' | 'width' | 'height'>> = {}) =>
  mountShellComponent(fixedBox, inputs as Record<string, unknown>).view.node as any;

export const createFallbackIcon = (size: number) => mountShellComponent(fallbackIcon, { size }).view.node as any;

export const createMenuIcon = (iconName: string) => mountShellComponent(menuIcon, { iconName }).view.node as any;

/** An invisible point that a popup menu points to; its owner moves it. */
export const createMenuAnchor = (): any => mountShellComponent(menuAnchor, {}).view.node;

export { mountActor };
