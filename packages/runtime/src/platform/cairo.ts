import { ResourceScope } from '../resources/resource-scope.js';

export interface CairoContext {
  arc(x: number, y: number, radius: number, angle1: number, angle2: number): void;
  closePath(): void;
  fill(): void;
  lineTo(x: number, y: number): void;
  moveTo(x: number, y: number): void;
  paint(): void;
  rectangle(x: number, y: number, width: number, height: number): void;
  restore(): void;
  save(): void;
  setLineWidth(width: number): void;
  setSourceRGB(red: number, green: number, blue: number): void;
  setSourceRGBA(red: number, green: number, blue: number, alpha: number): void;
  stroke(): void;
  translate(x: number, y: number): void;
}

export interface StCairoContext extends CairoContext {
  $dispose(): void;
}

export type CairoDrawFunction<Context> = (context: Context, width: number, height: number) => void;

/** The function a template gives to `[draw]`; `area` is the native drawing area, for its theme colours. */
export type DrawFunction<Context = CairoContext, Area = unknown> =
  (context: Context, width: number, height: number, area: Area) => void;

export interface GtkCairoDrawingArea<Context = CairoContext> {
  set_draw_func(
    callback: ((area: unknown, context: Context, width: number, height: number) => void) | null,
    userData?: unknown,
    destroy?: (() => void) | null,
  ): void;
  queue_draw(): void;
}

export interface StCairoDrawingArea<Context extends StCairoContext = StCairoContext> {
  connect(signal: 'repaint', callback: (...args: unknown[]) => unknown): number;
  disconnect(handlerId: number): void;
  get_context(): Context;
  get_surface_size(): readonly [number, number];
  queue_repaint(): void;
}

export interface CairoDrawHandle {
  queueDraw(): void;
  dispose(): void;
}

/** Attaches a Cairo callback to Gtk.DrawingArea and owns its draw function. */
export function connectGtkCairoDraw<Context>(
  area: GtkCairoDrawingArea<Context>,
  draw: CairoDrawFunction<Context>,
  scope?: ResourceScope,
): CairoDrawHandle {
  let active = true;
  area.set_draw_func((_source, context, width, height) => {
    if (active) draw(context, width, height);
  });

  const dispose = () => {
    if (!active) return;
    active = false;
    area.set_draw_func(null);
  };
  scope?.add(dispose);

  return {
    queueDraw: () => { if (active) area.queue_draw(); },
    dispose,
  };
}

/** Connects to St.DrawingArea's repaint signal and owns the signal handler. */
export function connectStCairoDraw<Context extends StCairoContext>(
  area: StCairoDrawingArea<Context>,
  draw: CairoDrawFunction<Context>,
  scope?: ResourceScope,
): CairoDrawHandle {
  let active = true;
  const handlerId = area.connect('repaint', () => {
    if (!active) return;
    const [width, height] = area.get_surface_size();
    const context = area.get_context();
    try {
      draw(context, width, height);
    } finally {
      context.$dispose();
    }
  });

  const dispose = () => {
    if (!active) return;
    active = false;
    area.disconnect(handlerId);
  };
  scope?.add(dispose);

  return {
    queueDraw: () => { if (active) area.queue_repaint(); },
    dispose,
  };
}
