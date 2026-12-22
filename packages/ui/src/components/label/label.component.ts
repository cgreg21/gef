import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefLabel {
  readonly #text = signal('');
  readonly #styleClass = signal('');
  readonly #cssStyle = signal('');
  readonly #expand = signal(false);
  readonly #xAlign = signal(0);
  readonly #yAlign = signal(0);

  get text(): string {
    return this.#text.get();
  }

  set text(value: string) {
    this.#text.set(value);
  }

  /** Style classes of the St label (Shell), e.g. `g-os-utility-value`. */
  get styleClass(): string {
    return this.#styleClass.get();
  }

  set styleClass(value: string) {
    this.#styleClass.set(value);
  }

  /** Inline St style of the label (Shell), e.g. `color: #fff;`. */
  get cssStyle(): string {
    return this.#cssStyle.get();
  }

  set cssStyle(value: string) {
    this.#cssStyle.set(value);
  }

  /** Takes the free width of its parent (Shell). */
  get expand(): boolean {
    return this.#expand.get();
  }

  set expand(value: boolean) {
    this.#expand.set(value);
  }

  /** Horizontal alignment of the label in its box (Shell): 0 fill, 1 start, 2 centre, 3 end. */
  get xAlign(): number {
    return this.#xAlign.get();
  }

  set xAlign(value: number) {
    this.#xAlign.set(value);
  }

  /** Vertical alignment of the label in its box (Shell), with the same values as xAlign. */
  get yAlign(): number {
    return this.#yAlign.get();
  }

  set yAlign(value: number) {
    this.#yAlign.set(value);
  }
}

Input()(GefLabel.prototype, 'text');
Input()(GefLabel.prototype, 'styleClass');
Input()(GefLabel.prototype, 'cssStyle');
Input()(GefLabel.prototype, 'expand');
Input()(GefLabel.prototype, 'xAlign');
Input()(GefLabel.prototype, 'yAlign');
Component({
  selector: 'GefLabel',
  template: '<StLabel></StLabel>',
})(GefLabel);
