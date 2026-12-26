import type { Rectangle } from '../../../shared/src/geometry/rectangle.js';
import { appear, disappear } from './motion.js';
import { shellModules } from './mount.js';

type Actor = any;

export interface ModalPlacement {
  /** Where the panel starts, as a part of the free height: it then grows down with its content. Centred without it. */
  readonly top?: number;
  /** The most of the free height it takes, as a part of it; all of it by default. */
  readonly height?: number;
}

/**
 * Shows a panel above everything, on the screen in use. It holds the keyboard and the pointer while it is open; Escape or a
 * press elsewhere closes it, which destroys the panel. Mark the field that takes the keyboard with `[autofocus]="true"`.
 * Needs `Main` and `Shell` in `configureShell`.
 */
export class ShellModal {
  #layer: Actor = null;
  #grab: unknown = null;
  readonly #key: (event: any) => boolean;

  /** `key` gets every key before the panel, and tells whether it used it. */
  constructor(key: (event: any) => boolean = () => false) {
    this.#key = key;
  }

  get isOpen(): boolean {
    return this.#layer !== null;
  }

  /** Opens a panel in the middle of the free area, or where the placement says; `null` for a panel that already has its place. */
  open(panel: Actor, placement: ModalPlacement | null = {}): void {
    this.close();
    const { Clutter, Shell, Main, global } = shellModules();
    if (!Main || !Shell) throw new Error('ShellModal needs Main and Shell in configureShell(modules).');
    // Not a widget of St: its focus and its place among the others would be part of the style of all that is in the panel,
    // which the Shell would then find several times.
    const layer = new Clutter.Actor({ reactive: true, width: (global.stage as any).width, height: (global.stage as any).height });
    Main.layoutManager.uiGroup.add_child(layer);
    this.#layer = layer;
    this.#grab = Main.pushModal(layer, { actionMode: Shell.ActionMode.POPUP });
    // The panel comes after the grab, which moves the keyboard to the layer.
    const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.currentMonitor.index);
    // Before the panel is on the stage, which gives a style to all that is in it.
    if (placement) limitPanel(panel, area, placement.height);
    layer.add_child(panel);
    if (placement) placePanel(panel, area, placement.top);
    layer.connect('captured-event', (_layer: unknown, event: any) => this.#handle(event, panel));
    appear(panel);
  }

  close(): void {
    const layer = this.#layer;
    if (!layer) return;
    this.#layer = null;
    shellModules().Main.popModal(this.#grab);
    this.#grab = null;
    layer.reactive = false;
    disappear(layer, () => layer.destroy());
  }

  #handle(event: any, panel: Actor): boolean {
    const { Clutter, global } = shellModules();
    const type = event.type();
    if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
      const target = (global.stage as any).get_event_actor(event);
      if (target && panel.contains(target)) return Clutter.EVENT_PROPAGATE;
      this.close();
      return Clutter.EVENT_STOP;
    }
    if (type !== Clutter.EventType.KEY_PRESS) return Clutter.EVENT_PROPAGATE;
    if (event.get_key_symbol() !== Clutter.KEY_Escape) return this.#key(event);
    this.close();
    return Clutter.EVENT_STOP;
  }
}

/** Limits a panel to a part of the free height, before it is on the stage. A style, not a height: the panel stays as small as its content, and follows it. */
export function limitPanel(panel: Actor, area: Rectangle, height = 1): void {
  const { St, global } = shellModules();
  const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
  panel.set_style(`${panel.get_style() ?? ''} max-height: ${Math.round(area.height * height / scale)}px;`);
}

/** Places a panel that is on the stage, where the theme gives it its size: centred, or `top` tells where it starts. */
export function placePanel(panel: Actor, area: Rectangle, top?: number): void {
  const [, , width, natural] = panel.get_preferred_size();
  const y = top === undefined ? Math.max(0, area.height - natural) / 2 : area.height * top;
  panel.set_position(Math.round(area.x + (area.width - width) / 2), Math.round(area.y + y));
}
