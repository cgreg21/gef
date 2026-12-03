import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefDialog {
  readonly #title = signal('');
  readonly #message = signal('');
  readonly #open = signal(false);
  readonly openChange = new EventEmitter<boolean>();
  readonly confirmed = new EventEmitter<void>();
  readonly cancelled = new EventEmitter<void>();

  get title(): string { return this.#title.get(); }
  set title(value: string) { this.#title.set(value); }

  get message(): string { return this.#message.get(); }
  set message(value: string) { this.#message.set(value); }

  get open(): boolean { return this.#open.get(); }
  set open(value: boolean) { this.#open.set(value); }
}

Input()(GefDialog.prototype, 'title');
Input()(GefDialog.prototype, 'message');
Input()(GefDialog.prototype, 'open');
Output()(GefDialog.prototype, 'openChange');
Output()(GefDialog.prototype, 'confirmed');
Output()(GefDialog.prototype, 'cancelled');
Component({ selector: 'GefDialog', template: '<GtkDialog></GtkDialog>' })(GefDialog);
