import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefListItem {
  readonly #title = signal('');
  readonly #subtitle = signal('');
  readonly #iconName = signal('');
  readonly #selected = signal(false);
  readonly clicked = new EventEmitter<void>();
  readonly selectedChange = new EventEmitter<boolean>();

  get title(): string { return this.#title.get(); }
  set title(value: string) { this.#title.set(value); }

  get subtitle(): string { return this.#subtitle.get(); }
  set subtitle(value: string) { this.#subtitle.set(value); }

  get iconName(): string { return this.#iconName.get(); }
  set iconName(value: string) { this.#iconName.set(value); }

  get selected(): boolean { return this.#selected.get(); }
  set selected(value: boolean) { this.#selected.set(value); }
}

Input()(GefListItem.prototype, 'title');
Input()(GefListItem.prototype, 'subtitle');
Input()(GefListItem.prototype, 'iconName');
Input()(GefListItem.prototype, 'selected');
Output()(GefListItem.prototype, 'clicked');
Output()(GefListItem.prototype, 'selectedChange');
Component({ selector: 'GefListItem', template: '<GtkListBoxRow></GtkListBoxRow>' })(GefListItem);
