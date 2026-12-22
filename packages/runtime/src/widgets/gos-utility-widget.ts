import type { GosWidgetContext } from './gos-widget.js';

/**
 * Base of the g-os utility widgets, drawn as a card on the desktop, a tile in the Dock and a line of text in the top
 * bar: what their templates ask about the surface they are on.
 */
export abstract class GosUtilityWidget {
  /** Declared by each widget as `input.required<GosWidgetContext<...>>()`. */
  abstract readonly context: () => GosWidgetContext<any, any>;
  /** The style class of the widget, added to the ones of its card. */
  protected abstract readonly cardClass: string;

  isTopbar(): boolean {
    return this.context().target === 'topbar';
  }

  isDesktop(): boolean {
    return this.context().target === 'desktop';
  }

  isDock(): boolean {
    return this.context().target === 'dock';
  }

  /** The 1x1 Dock format, which shows an icon instead of the content. */
  isSquareDock(): boolean {
    return this.isDock() && this.context().square;
  }

  iconSize(): number {
    return this.context().iconSize ?? 24;
  }

  rootClass(): string {
    if (this.isTopbar()) return '';
    const frame = this.isDesktop() ? 'g-os-desktop-widget g-os-utility-widget' : 'g-os-utility-widget g-os-utility-dock';
    return `${frame} card ${this.cardClass}`;
  }
}
