import { ResourceScope } from '../resources/resource-scope.js';

/** The subset of `Adw.AlertDialog` (libadwaita 1.5+) used by {@link presentAdwAlertDialog}. */
export interface AdwAlertDialogActor {
  add_response(id: string, label: string): void;
  set_response_appearance(id: string, appearance: unknown): void;
  set_response_enabled?(id: string, enabled: boolean): void;
  set_default_response(id: string | null): void;
  set_close_response(id: string): void;
  set_extra_child?(child: unknown): void;
  connect(signal: string, callback: (...args: unknown[]) => unknown): number;
  disconnect(handlerId: number): void;
  present(parent: unknown): void;
  force_close?(): void;
}

/** The `Adw` namespace entries used to build an alert dialog, injected by the caller (GJS preferences process). */
export interface AdwAlertDialogNamespace {
  readonly AlertDialog: new (properties: { heading: string; body: string; body_use_markup?: boolean }) => AdwAlertDialogActor;
  readonly ResponseAppearance: {
    readonly DEFAULT: unknown;
    readonly SUGGESTED: unknown;
    readonly DESTRUCTIVE: unknown;
  };
}

export type AdwAlertResponseAppearance = 'default' | 'suggested' | 'destructive';

export interface AdwAlertResponse {
  readonly id: string;
  readonly label: string;
  readonly appearance?: AdwAlertResponseAppearance;
  readonly enabled?: boolean;
}

export interface AdwAlertDialogOptions {
  readonly heading: string;
  readonly body?: string;
  readonly bodyUseMarkup?: boolean;
  /** At least one response. The first one is the default close response unless `closeResponse` is set. */
  readonly responses: readonly AdwAlertResponse[];
  readonly defaultResponse?: string;
  readonly closeResponse?: string;
  /** Optional widget shown under the body, for example a `Gtk.Entry` for a rename dialog. */
  readonly extraChild?: unknown;
}

const responseIdPattern = /^[a-z][a-z0-9_-]*$/;

/**
 * Presents a native `Adw.AlertDialog` and resolves with the chosen response id.
 *
 * Disposing `scope` while the dialog is open closes it and resolves with the close response, so preferences
 * windows can be destroyed without leaving a pending promise or a connected signal behind.
 */
export function presentAdwAlertDialog(
  Adw: AdwAlertDialogNamespace,
  parent: unknown,
  options: AdwAlertDialogOptions,
  scope?: ResourceScope,
): Promise<string> {
  if (options.responses.length === 0) throw new TypeError('An Adw.AlertDialog needs at least one response.');
  const ids = new Set<string>();
  for (const response of options.responses) {
    if (!responseIdPattern.test(response.id)) throw new TypeError(`Invalid Adw.AlertDialog response id "${response.id}".`);
    if (ids.has(response.id)) throw new TypeError(`Duplicate Adw.AlertDialog response id "${response.id}".`);
    ids.add(response.id);
  }
  const closeResponse = options.closeResponse ?? options.responses[0]!.id;
  for (const id of [closeResponse, options.defaultResponse]) {
    if (id !== undefined && !ids.has(id)) throw new TypeError(`Unknown Adw.AlertDialog response id "${id}".`);
  }

  const dialog = new Adw.AlertDialog({
    heading: options.heading,
    body: options.body ?? '',
    ...(options.bodyUseMarkup ? { body_use_markup: true } : {}),
  });
  const appearances: Record<AdwAlertResponseAppearance, unknown> = {
    default: Adw.ResponseAppearance.DEFAULT,
    suggested: Adw.ResponseAppearance.SUGGESTED,
    destructive: Adw.ResponseAppearance.DESTRUCTIVE,
  };
  for (const response of options.responses) {
    dialog.add_response(response.id, response.label);
    if (response.appearance && response.appearance !== 'default') {
      dialog.set_response_appearance(response.id, appearances[response.appearance]);
    }
    if (response.enabled === false) {
      if (!dialog.set_response_enabled) throw new Error('This Adw.AlertDialog cannot disable responses.');
      dialog.set_response_enabled(response.id, false);
    }
  }
  dialog.set_close_response(closeResponse);
  if (options.defaultResponse !== undefined) dialog.set_default_response(options.defaultResponse);
  if (options.extraChild !== undefined) {
    if (!dialog.set_extra_child) throw new Error('This Adw.AlertDialog cannot show an extra child.');
    dialog.set_extra_child(options.extraChild);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (id: string) => {
      if (settled) return;
      settled = true;
      dialog.disconnect(handlerId);
      resolve(id);
    };
    const handlerId = dialog.connect('response', (_dialog: unknown, response: unknown) => {
      finish(typeof response === 'string' && ids.has(response) ? response : closeResponse);
    });
    scope?.add(() => {
      if (settled) return;
      dialog.force_close?.();
      finish(closeResponse);
    });
    if (!settled) dialog.present(parent);
  });
}
