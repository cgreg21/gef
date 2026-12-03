import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefSpinner {
  readonly #active = signal(true);
  readonly #size = signal(32);

  get active(): boolean { return this.#active.get(); }
  set active(value: boolean) { this.#active.set(value); }

  get size(): number { return this.#size.get(); }
  set size(value: number) {
    if (!Number.isInteger(value) || value < 1) throw new RangeError('GefSpinner size must be a positive integer.');
    this.#size.set(value);
  }
}

Input()(GefSpinner.prototype, 'active');
Input()(GefSpinner.prototype, 'size');
Component({ selector: 'GefSpinner', template: '<GtkSpinner></GtkSpinner>' })(GefSpinner);
