import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefIcon {
  readonly #iconName = signal('');
  readonly #size = signal(16);
  readonly #styleClass = signal('');
  readonly #cssStyle = signal('');
  readonly #gicon = signal<unknown>(null);
  readonly #fallbackIconName = signal('');

  get iconName(): string {
    return this.#iconName.get();
  }

  set iconName(value: string) {
    this.#iconName.set(value);
  }

  /** Icon size in pixels (Shell). */
  get size(): number {
    return this.#size.get();
  }

  set size(value: number) {
    this.#size.set(value);
  }

  /** Style classes of the St icon (Shell). */
  get styleClass(): string {
    return this.#styleClass.get();
  }

  set styleClass(value: string) {
    this.#styleClass.set(value);
  }

  /** Inline St style of the icon (Shell), e.g. `-st-icon-style: regular;`. */
  get cssStyle(): string {
    return this.#cssStyle.get();
  }

  set cssStyle(value: string) {
    this.#cssStyle.set(value);
  }

  /** A Gio icon, e.g. the cover of a media player (Shell); takes precedence over iconName. */
  get gicon(): unknown {
    return this.#gicon.get();
  }

  set gicon(value: unknown) {
    this.#gicon.set(value);
  }

  /** Icon name used when the gicon cannot be loaded (Shell). */
  get fallbackIconName(): string {
    return this.#fallbackIconName.get();
  }

  set fallbackIconName(value: string) {
    this.#fallbackIconName.set(value);
  }
}

Input()(GefIcon.prototype, 'iconName');
Input()(GefIcon.prototype, 'size');
Input()(GefIcon.prototype, 'styleClass');
Input()(GefIcon.prototype, 'cssStyle');
Input()(GefIcon.prototype, 'gicon');
Input()(GefIcon.prototype, 'fallbackIconName');
Component({
  selector: 'GefIcon',
  template: '<StIcon></StIcon>',
})(GefIcon);
