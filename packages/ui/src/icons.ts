/**
 * The Gio icon of a value, for a `Gio` namespace passed by the caller: a theme icon name becomes a `ThemedIcon`,
 * a `file://` URI a `FileIcon`, and an icon that already is a `GIcon` is returned as it is. `null` and
 * `undefined` give `null`. The UI package never imports `gi://Gio` itself, so the caller provides it.
 */
export function toGioIcon(Gio: any, icon: string | object | null | undefined): any {
  if (icon === null || icon === undefined) return null;
  if (typeof icon !== 'string') return icon;
  return icon.startsWith('file:') ? new Gio.FileIcon({ file: Gio.File.new_for_uri(icon) }) : new Gio.ThemedIcon({ name: icon });
}
