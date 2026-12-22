import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefInput {
  readonly #value = signal('');
  readonly #placeholder = signal('');
  readonly #disabled = signal(false);
  readonly #styleClass = signal('');
  readonly #cssStyle = signal('');

  readonly valueChange = new EventEmitter<string>();
  /** Enter pressed in the entry (Shell), with the text. */
  readonly activated = new EventEmitter<string>();

  get placeholder(): string {
    return this.#placeholder.get();
  }

  set placeholder(value: string) {
    this.#placeholder.set(value);
  }

  get disabled(): boolean {
    return this.#disabled.get();
  }

  set disabled(value: boolean) {
    this.#disabled.set(value);
  }

  get value(): string {
    return this.#value.get();
  }

  set value(value: string) {
    this.#value.set(value);
  }

  /** Style classes of the St entry (Shell). */
  get styleClass(): string {
    return this.#styleClass.get();
  }

  set styleClass(value: string) {
    this.#styleClass.set(value);
  }

  /** Inline St style of the entry (Shell). */
  get cssStyle(): string {
    return this.#cssStyle.get();
  }

  set cssStyle(value: string) {
    this.#cssStyle.set(value);
  }
}

Input()(GefInput.prototype, 'value');
Input()(GefInput.prototype, 'placeholder');
Input()(GefInput.prototype, 'disabled');
Input()(GefInput.prototype, 'styleClass');
Input()(GefInput.prototype, 'cssStyle');
Output()(GefInput.prototype, 'valueChange');
Output()(GefInput.prototype, 'activated');
Component({
  selector: 'GefInput',
  template: '<StEntry></StEntry>',
})(GefInput);
