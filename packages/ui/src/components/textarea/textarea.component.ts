import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefTextArea {
  readonly #value = signal('');
  readonly #styleClass = signal('');
  readonly #cssStyle = signal('');

  readonly valueChange = new EventEmitter<string>();

  get value(): string {
    return this.#value.get();
  }

  set value(value: string) {
    this.#value.set(value);
  }

  /** Style classes of the St text area (Shell). */
  get styleClass(): string {
    return this.#styleClass.get();
  }

  set styleClass(value: string) {
    this.#styleClass.set(value);
  }

  /** Inline St style of the text area (Shell), e.g. `min-height: 136px;`. */
  get cssStyle(): string {
    return this.#cssStyle.get();
  }

  set cssStyle(value: string) {
    this.#cssStyle.set(value);
  }
}

Input()(GefTextArea.prototype, 'value');
Input()(GefTextArea.prototype, 'styleClass');
Input()(GefTextArea.prototype, 'cssStyle');
Output()(GefTextArea.prototype, 'valueChange');
Component({
  selector: 'GefTextArea',
  template: '<GtkScrolledWindow><GtkTextView></GtkTextView></GtkScrolledWindow>',
})(GefTextArea);
