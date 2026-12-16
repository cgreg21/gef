import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefTabs {
  readonly #labels = signal<string[]>([]);
  readonly #selectedIndex = signal(0);
  readonly selectedIndexChange = new EventEmitter<number>();

  get labels(): string[] { return this.#labels.get(); }
  set labels(value: string[]) { this.#labels.set([...value]); }

  /** The selected tab, kept within the current labels: it falls back to the last tab when labels shrink. */
  get selectedIndex(): number {
    const count = this.#labels.get().length;
    const index = this.#selectedIndex.get();
    return count === 0 ? index : Math.min(index, count - 1);
  }
  set selectedIndex(value: number) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError('GefTabs selectedIndex must be a non-negative integer.');
    const count = this.#labels.get().length;
    if (count > 0 && value >= count) throw new RangeError(`GefTabs selectedIndex ${value} is out of range for ${count} tabs.`);
    this.#selectedIndex.set(value);
  }
}

Input()(GefTabs.prototype, 'labels');
Input()(GefTabs.prototype, 'selectedIndex');
Output()(GefTabs.prototype, 'selectedIndexChange');
Component({ selector: 'GefTabs', template: '<GtkNotebook></GtkNotebook>' })(GefTabs);
