import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefHeading {
  readonly #text = signal('');
  readonly #level = signal(2);

  get text(): string {
    return this.#text.get();
  }

  set text(value: string) {
    this.#text.set(value);
  }

  get level(): number {
    return this.#level.get();
  }

  set level(value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 6) {
      throw new RangeError('GefHeading level must be an integer from 1 to 6.');
    }
    this.#level.set(value);
  }
}

Input()(GefHeading.prototype, 'text');
Input()(GefHeading.prototype, 'level');
Component({
  selector: 'GefHeading',
  template: '<StLabel></StLabel>',
})(GefHeading);
