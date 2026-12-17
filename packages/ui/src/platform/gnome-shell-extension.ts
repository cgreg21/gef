import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension as ShellExtension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { createShellApplication, type ShellApplication, type ShellExtensionConfig } from './bootstrap-gnome-shell.js';

/** The base class of an extension, typed here so that projects need no declaration of the Shell module. */
export interface ExtensionBase {
  readonly uuid: string;
  readonly metadata: { readonly uuid?: string; readonly name?: string; readonly [key: string]: unknown };
  enable(): void;
  disable(): void;
}

export const Extension = ShellExtension as unknown as new (...args: any[]) => ExtensionBase;

/**
 * The GNOME Shell modules of an extension, imported here so that the extension's own file needs no
 * `resource:///` or `gi://` import. Their names are fixed by the Shell, so the framework owns them.
 */
const shell = { St, Clutter, Gio, GLib, Pango, PopupMenu, PanelMenu, Main };

/**
 * The application of an extension: the root component is mounted in a panel indicator on enable() and
 * destroyed on disable(). Call `enable(this)` and `disable()` from the extension class, as the generated
 * `src/extension.ts` does; the GEF UI components are registered automatically.
 */
export function defineShellApplication<Instance>(
  rootComponent: new (...dependencies: any[]) => Instance,
  config: Omit<ShellExtensionConfig, 'shell'> = {},
): ShellApplication<Instance> {
  return createShellApplication(rootComponent, { ...config, shell });
}
