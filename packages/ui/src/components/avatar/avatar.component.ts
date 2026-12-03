import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefAvatar {
  readonly #iconName = signal('avatar-default-symbolic');
  readonly #size = signal(32);

  get iconName(): string {
    return this.#iconName.get();
  }

  set iconName(value: string) {
    if (!value.trim()) throw new Error('GefAvatar iconName must not be empty.');
    this.#iconName.set(value);
  }

  get size(): number {
    return this.#size.get();
  }

  set size(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new RangeError('GefAvatar size must be a positive integer.');
    }
    this.#size.set(value);
  }
}

Input()(GefAvatar.prototype, 'iconName');
Input()(GefAvatar.prototype, 'size');
Component({
  selector: 'GefAvatar',
  template: '<StIcon></StIcon>',
})(GefAvatar);
