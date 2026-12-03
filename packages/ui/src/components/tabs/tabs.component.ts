import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefTabs {
  readonly #labels = signal<string[]>([]);
  readonly #selectedIndex = signal(0);
  readonly selectedIndexChange = new EventEmitter<number>();

  get labels(): string[] { return this.#labels.get(); }
  set labels(value: string[]) { this.#labels.set([...value]); }

  get selectedIndex(): number { return this.#selectedIndex.get(); }
  set selectedIndex(value: number) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError('GefTabs selectedIndex must be a non-negative integer.');
    this.#selectedIndex.set(value);
  }
}

Input()(GefTabs.prototype, 'labels');
Input()(GefTabs.prototype, 'selectedIndex');
Output()(GefTabs.prototype, 'selectedIndexChange');
Component({ selector: 'GefTabs', template: '<GtkNotebook></GtkNotebook>' })(GefTabs);
