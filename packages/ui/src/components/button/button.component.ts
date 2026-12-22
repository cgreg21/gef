import { signal } from '../../../../runtime/src/reactivity/signal.js';
import { Component, Input, Output } from '../../../../shared/src/components/metadata.js';
import { EventEmitter } from '../../../../shared/src/events/event-emitter.js';

export class GefButton {
  readonly #label = signal('');
  readonly #disabled = signal(false);
  readonly #iconName = signal('');
  readonly #gicon = signal<unknown>(null);
  readonly #fallbackIconName = signal('');
  readonly #iconSize = signal(16);
  readonly #iconStyleClass = signal('');
  readonly #styleClass = signal('');
  readonly #accessibleName = signal('');
  readonly #visible = signal(true);
  readonly #opacity = signal(255);
  readonly #width = signal(-1);
  readonly #height = signal(-1);
  readonly #yAlign = signal(0);

  readonly clicked = new EventEmitter<void>();

  get label(): string {
    return this.#label.get();
  }

  set label(value: string) {
    this.#label.set(value);
  }

  get disabled(): boolean {
    return this.#disabled.get();
  }

  set disabled(value: boolean) {
    this.#disabled.set(value);
  }

  /** Icon shown instead of the label when there is no label (Shell): a flat icon button. */
  get iconName(): string {
    return this.#iconName.get();
  }

  set iconName(value: string) {
    this.#iconName.set(value);
  }

  /** A Gio icon shown instead of iconName (Shell), e.g. a cover. */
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

  /** Size of the icon in pixels (Shell). */
  get iconSize(): number {
    return this.#iconSize.get();
  }

  set iconSize(value: number) {
    this.#iconSize.set(value);
  }

  /** Style classes of the icon inside the button (Shell). */
  get iconStyleClass(): string {
    return this.#iconStyleClass.get();
  }

  set iconStyleClass(value: string) {
    this.#iconStyleClass.set(value);
  }

  /** Style classes of the St button (Shell), e.g. `icon-button flat`. */
  get styleClass(): string {
    return this.#styleClass.get();
  }

  set styleClass(value: string) {
    this.#styleClass.set(value);
  }

  /** Name read by assistive technologies; the label when empty. */
  get accessibleName(): string {
    return this.#accessibleName.get();
  }

  set accessibleName(value: string) {
    this.#accessibleName.set(value);
  }

  get visible(): boolean {
    return this.#visible.get();
  }

  set visible(value: boolean) {
    this.#visible.set(value);
  }

  /** From 0 (transparent) to 255 (opaque) (Shell). */
  get opacity(): number {
    return this.#opacity.get();
  }

  set opacity(value: number) {
    this.#opacity.set(value);
  }

  /** Fixed width in pixels, -1 for the natural width (Shell). */
  get width(): number {
    return this.#width.get();
  }

  set width(value: number) {
    this.#width.set(value);
  }

  /** Fixed height in pixels, -1 for the natural height (Shell). */
  get height(): number {
    return this.#height.get();
  }

  set height(value: number) {
    this.#height.set(value);
  }

  /** Vertical alignment in the parent: 0 fill, 1 start, 2 centre, 3 end (Shell). */
  get yAlign(): number {
    return this.#yAlign.get();
  }

  set yAlign(value: number) {
    this.#yAlign.set(value);
  }
}

Input()(GefButton.prototype, 'label');
Input()(GefButton.prototype, 'disabled');
Input()(GefButton.prototype, 'iconName');
Input()(GefButton.prototype, 'gicon');
Input()(GefButton.prototype, 'fallbackIconName');
Input()(GefButton.prototype, 'iconSize');
Input()(GefButton.prototype, 'iconStyleClass');
Input()(GefButton.prototype, 'styleClass');
Input()(GefButton.prototype, 'accessibleName');
Input()(GefButton.prototype, 'visible');
Input()(GefButton.prototype, 'opacity');
Input()(GefButton.prototype, 'width');
Input()(GefButton.prototype, 'height');
Input()(GefButton.prototype, 'yAlign');
Output()(GefButton.prototype, 'clicked');
Component({
  selector: 'GefButton',
  template: '<StButton></StButton>',
})(GefButton);
