import { ResourceScope } from '../resources/resource-scope.js';
import { Signal, effect } from '../reactivity/signal.js';

export interface GSettingsSource {
  connect(signal: string, callback: (...args: unknown[]) => void): number;
  disconnect(handlerId: number): void;
}

export interface GSettingsBooleanSource extends GSettingsSource {
  get_boolean(key: string): boolean;
  set_boolean(key: string, value: boolean): void;
}

export interface GSettingsIntSource extends GSettingsSource {
  get_int(key: string): number;
  set_int(key: string, value: number): void;
}

export interface GSettingsStringSource extends GSettingsSource {
  get_string(key: string): string;
  set_string(key: string, value: string): void;
}

export interface GSettingsStrvSource extends GSettingsSource {
  get_strv(key: string): string[];
  set_strv(key: string, value: string[]): void;
}

/** Bridges any GSettings value type to a writable reactive signal. */
export function bindGSettingsValue<T>(
  settings: GSettingsSource,
  key: string,
  read: (key: string) => T,
  write: (key: string, value: T) => void,
  scope?: ResourceScope,
  equals: (left: T, right: T) => boolean = Object.is,
): Signal<T> & { dispose(): void } {
  if (!/^[a-z][a-z0-9-]*$/.test(key)) throw new TypeError(`Invalid GSettings key "${key}".`);
  const value = new Signal(read(key));
  const handlerId = settings.connect(`changed::${key}`, () => value.set(read(key)));
  let active = true;
  const disconnect = () => {
    if (!active) return;
    active = false;
    settings.disconnect(handlerId);
  };
  const stopEffect = effect(() => {
    const next = value.get();
    if (!equals(read(key), next)) write(key, next);
  });
  const dispose = () => { stopEffect(); disconnect(); };
  scope?.add(dispose);
  Object.defineProperty(value, 'dispose', { value: dispose, enumerable: false });
  return value as Signal<T> & { dispose(): void };
}

export function bindGSettingsBoolean(settings: GSettingsBooleanSource, key: string, scope?: ResourceScope) {
  return bindGSettingsValue(settings, key, (name) => settings.get_boolean(name), (name, value) => settings.set_boolean(name, value), scope);
}

export function bindGSettingsInt(settings: GSettingsIntSource, key: string, scope?: ResourceScope) {
  return bindGSettingsValue(settings, key, (name) => settings.get_int(name), (name, value) => settings.set_int(name, value), scope);
}

export function bindGSettingsString(settings: GSettingsStringSource, key: string, scope?: ResourceScope) {
  return bindGSettingsValue(settings, key, (name) => settings.get_string(name), (name, value) => settings.set_string(name, value), scope);
}

export function bindGSettingsStrv(settings: GSettingsStrvSource, key: string, scope?: ResourceScope) {
  const equalStrings = (left: string[], right: string[]) =>
    left.length === right.length && left.every((value, index) => value === right[index]);
  return bindGSettingsValue(settings, key, (name) => settings.get_strv(name), (name, value) => settings.set_strv(name, value), scope, equalStrings);
}

/** A GLib.Variant as returned by `Gio.Settings.get_value()`. */
export interface GSettingsVariant {
  recursiveUnpack(): unknown;
}

export interface GSettingsVariantSource extends GSettingsSource {
  get_value(key: string): GSettingsVariant;
  set_value(key: string, value: GSettingsVariant): boolean | void;
}

/** The GLib namespace, or just a `Variant` constructor, used to pack values written back to GSettings. */
export interface GSettingsVariantNamespace {
  readonly Variant: new (signature: string, value: unknown) => GSettingsVariant;
}

const variantSignature = /^[a-z{}()?*@&^vgsoybnqiuxtdh]+$/;

/** Structural equality for unpacked GVariant values (plain objects, arrays and primitives). */
export function equalUnpackedVariants(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  const rightRecord = right as Record<string, unknown>;
  const leftRecord = left as Record<string, unknown>;
  return leftKeys.every((key) => Object.hasOwn(rightRecord, key) && equalUnpackedVariants(leftRecord[key], rightRecord[key]));
}

/**
 * Bridges a GSettings key of any GVariant type (for example `a{si}`, `a{ss}` or `a{sa{si}}`) to a writable
 * reactive signal. Values are read with `recursiveUnpack()` and written back with `new GLib.Variant(signature, value)`.
 * Replace the signal value instead of mutating it in place: equality is structural, so a mutated object is not written.
 */
export function bindGSettingsVariant<T>(
  settings: GSettingsVariantSource,
  key: string,
  signature: string,
  GLib: GSettingsVariantNamespace,
  scope?: ResourceScope,
) {
  if (!variantSignature.test(signature)) throw new TypeError(`Invalid GVariant signature "${signature}".`);
  return bindGSettingsValue<T>(
    settings,
    key,
    (name) => settings.get_value(name).recursiveUnpack() as T,
    (name, value) => { settings.set_value(name, new GLib.Variant(signature, value)); },
    scope,
    equalUnpackedVariants,
  );
}

/** Binds an `a{si}` key, such as a per-item position or size map. */
export function bindGSettingsIntMap(settings: GSettingsVariantSource, key: string, GLib: GSettingsVariantNamespace, scope?: ResourceScope) {
  return bindGSettingsVariant<Readonly<Record<string, number>>>(settings, key, 'a{si}', GLib, scope);
}

/** Binds an `a{ss}` key, such as an identifier-to-name map. */
export function bindGSettingsStringMap(settings: GSettingsVariantSource, key: string, GLib: GSettingsVariantNamespace, scope?: ResourceScope) {
  return bindGSettingsVariant<Readonly<Record<string, string>>>(settings, key, 'a{ss}', GLib, scope);
}
