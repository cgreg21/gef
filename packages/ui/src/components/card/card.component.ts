import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export class GefCard {
  readonly #title = signal('');
  readonly #subtitle = signal('');

  get title(): string { return this.#title.get(); }
  set title(value: string) { this.#title.set(value); }

  get subtitle(): string { return this.#subtitle.get(); }
  set subtitle(value: string) { this.#subtitle.set(value); }
}

Input()(GefCard.prototype, 'title');
Input()(GefCard.prototype, 'subtitle');
Component({ selector: 'GefCard', template: '<GtkFrame></GtkFrame>' })(GefCard);
