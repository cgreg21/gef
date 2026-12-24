/**
 * Registers a GObject class under a name of its own. Type names belong to the whole process, and GNOME Shell reads the
 * modules of an extension again each time it is enabled: a fixed name would be registered twice, which GJS refuses.
 */
export function registerUniqueClass<T>(GObject: any, name: string, cls: T): T {
  return GObject.registerClass({ GTypeName: `${name}${Math.random().toString(36).slice(2, 10)}` }, cls);
}
