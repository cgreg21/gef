/**
 * The GNOME Shell modules a Shell extension hands to GEF. The UI package never imports `gi://` or
 * `resource:///` itself: the extension passes what it already loaded (the same rule as the Shell helpers).
 */
export interface ShellModules {
  /** `gi://St`. */
  readonly St: any;
  /** `gi://Clutter`. */
  readonly Clutter: any;
  /** `gi://GObject`, for the custom actor classes GEF needs. */
  readonly GObject: any;
  /** `gi://Gio`, for the icons of the Shell components (`gioIcon`). Optional for components that do not use icons. */
  readonly Gio?: any;
  /** `gi://GLib`, for the timers of the Shell components. Optional for components that do not use it. */
  readonly GLib?: any;
  /** `gi://Pango`, for the text layout of the Shell components. Optional for components that do not use it. */
  readonly Pango?: any;
  /** `resource:///org/gnome/shell/ui/popupMenu.js`, for the popup menu elements. */
  readonly PopupMenu: any;
  /** The Shell's `global`, for the stage scale factor used by the spacing of fragments. */
  readonly global: { readonly stage: unknown };
  /** `resource:///org/gnome/shell/ui/dnd.js`, for drag and drop (`makeDraggable`, drag monitors). */
  readonly DND?: any;
  /** `resource:///org/gnome/shell/ui/main.js`, for the window capture of the blur effects. */
  readonly Main?: any;
  /** `gi://Meta`, `gi://Mtk` and `gi://Cogl`, for the blur effects. */
  readonly Meta?: any;
  readonly Mtk?: any;
  readonly Cogl?: any;
}
