import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input } from '../../../../shared/src/components/metadata.js';

export type GefBadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'info';

export class GefBadge {
  readonly #text = signal('');
  readonly #tone = signal<GefBadgeTone>('neutral');

  get text(): string { return this.#text.get(); }
  set text(value: string) { this.#text.set(value); }

  get tone(): GefBadgeTone { return this.#tone.get(); }
  set tone(value: GefBadgeTone) {
    if (!['neutral', 'success', 'warning', 'error', 'info'].includes(value)) {
      throw new RangeError('GefBadge tone must be neutral, success, warning, error or info.');
    }
    this.#tone.set(value);
  }
}

Input()(GefBadge.prototype, 'text');
Input()(GefBadge.prototype, 'tone');
Component({ selector: 'GefBadge', template: '<GtkLabel></GtkLabel>' })(GefBadge);
