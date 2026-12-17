import { shellModules } from './mount.js';
import { toGioIcon } from '../icons.js';

/** The Gio icon of a value, with the `Gio` given to `configureShell` (see `toGioIcon`). */
export function gioIcon(icon: string | object | null | undefined): any {
  const Gio = shellModules().Gio;
  if (!Gio && typeof icon === 'string') throw new Error('configureShell({Gio}) must run before gioIcon() converts an icon name.');
  return toGioIcon(Gio, icon);
}
