import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export type GefAlertTone = 'success' | 'warning' | 'error' | 'info';

export class GefAlert {
  readonly #title = signal('');
  readonly #message = signal('');
  readonly #tone = signal<GefAlertTone>('info');

  get title(): string { return this.#title.get(); }
  set title(value: string) { this.#title.set(value); }

  get message(): string { return this.#message.get(); }
  set message(value: string) { this.#message.set(value); }

  get tone(): GefAlertTone { return this.#tone.get(); }
  set tone(value: GefAlertTone) {
    if (!['success', 'warning', 'error', 'info'].includes(value)) {
      throw new RangeError('GefAlert tone must be success, warning, error or info.');
    }
    this.#tone.set(value);
  }
}

Input()(GefAlert.prototype, 'title');
Input()(GefAlert.prototype, 'message');
Input()(GefAlert.prototype, 'tone');
Component({ selector: 'GefAlert', template: '<GtkBox></GtkBox>' })(GefAlert);
