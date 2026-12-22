import { describe, expect, it } from 'vitest';
import { GosUtilityWidget } from './gos-utility-widget.js';

class Timer extends GosUtilityWidget {
  protected readonly cardClass = 'timer-widget';
  readonly context: () => any;
  constructor(target: string, more: object = {}) {
    super();
    this.context = () => ({ target, square: false, iconSize: undefined, ...more });
  }
}

describe('GosUtilityWidget', () => {
  it('gives the classes of each surface', () => {
    expect(new Timer('desktop').rootClass()).toBe('g-os-desktop-widget g-os-utility-widget card timer-widget');
    expect(new Timer('dock').rootClass()).toBe('g-os-utility-widget g-os-utility-dock card timer-widget');
    expect(new Timer('topbar').rootClass()).toBe('');
  });

  it('is square only in the Dock, with a default icon size', () => {
    expect(new Timer('dock', { square: true }).isSquareDock()).toBe(true);
    expect(new Timer('desktop', { square: true }).isSquareDock()).toBe(false);
    expect(new Timer('dock').iconSize()).toBe(24);
    expect(new Timer('dock', { iconSize: 48 }).iconSize()).toBe(48);
  });
});
