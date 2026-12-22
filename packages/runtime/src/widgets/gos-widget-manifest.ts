/*
 * The g-os widget package description (`widget.json`), API version 1.
 *
 * These rules mirror g-os `validateWidgetDescription` and its importer limits so a package that passes
 * `validateGosWidgetManifest` is accepted by the g-os widget manager. GEF only produces JavaScript widgets
 * (`entry: "widget.js"`); Simple widgets keep their own g-os format.
 */

export const GOS_WIDGET_API_VERSION = 1;

/** Limits applied by the g-os importer to a widget package directory. */
export const GOS_WIDGET_PACKAGE_LIMITS = Object.freeze({
  /** Files and directories, counted together. */
  maxEntries: 512,
  maxTotalBytes: 32 * 1024 * 1024,
  maxManifestBytes: 1024 * 1024,
  maxConfigurationFields: 128,
  /** Serialized per-instance state (`api.saveState`). */
  maxStateBytes: 16384,
});

/** Configuration keys g-os adds to every widget for its card appearance; a package cannot redeclare them. */
export const GOS_WIDGET_RESERVED_CONFIGURATION_KEYS: readonly string[] = Object.freeze(['background-style', 'background-color', 'shadow', 'text-shadow', 'icon-shadow']);

/** Surfaces a widget can run on: the desktop, the Dock, or the top bar (one widget per bar item). */
export type GosWidgetTarget = 'desktop' | 'dock' | 'topbar';

interface GosWidgetFieldBase<Type extends string, Value> {
  readonly key: string;
  readonly title: string;
  readonly type: Type;
  readonly default?: Value;
}

export type GosWidgetConfigurationField =
  | GosWidgetFieldBase<'switch', boolean>
  | GosWidgetFieldBase<'text', string>
  /** A font family name; empty means the theme font. */
  | GosWidgetFieldBase<'font', string>
  | GosWidgetFieldBase<'color', string>
  | (GosWidgetFieldBase<'number', number> & { readonly min: number; readonly max: number; readonly step?: number })
  | (GosWidgetFieldBase<'select', string> & { readonly choices: readonly string[] });

export interface GosWidgetManifest {
  readonly apiVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly entry: 'widget.js';
  readonly preview: string;
  readonly css?: string;
  readonly icon?: string;
  readonly targets: readonly GosWidgetTarget[];
  /** Default size on the desktop grid, in cells. */
  readonly size?: { readonly columns: number; readonly rows: number };
  /** Minimum size in pixels (1 to 320). */
  readonly minimum?: { readonly width: number; readonly height: number };
  readonly configuration?: readonly GosWidgetConfigurationField[];
}

/** Returns an error message when `path` is not a safe relative path inside the package. */
export function gosWidgetAssetPathError(path: unknown): string | undefined {
  if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('\\')
    || path.split('/').some((part) => !part || part === '.' || part === '..')) {
    return `invalid package path ${JSON.stringify(path)}: use a relative path without "..", "." or backslashes.`;
  }
  return undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Validates a parsed `widget.json`. Returns every problem found, or an empty list. */
export function validateGosWidgetManifest(value: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) return ['widget.json must contain a JSON object.'];
  if (value.apiVersion !== GOS_WIDGET_API_VERSION) errors.push(`apiVersion must be ${GOS_WIDGET_API_VERSION}.`);
  if (typeof value.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(value.id)) {
    errors.push('id must start with a lowercase letter, then use up to 63 lowercase letters, digits or dashes.');
  }
  if (typeof value.name !== 'string' || !value.name.trim()) errors.push('name must be a non-empty string.');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description must be a string.');
  if (value.language !== undefined) errors.push('language must be omitted: GEF builds JavaScript widgets.');
  if (value.entry !== 'widget.js') errors.push('entry must be "widget.js".');
  if (value.preview === undefined) errors.push('preview is required for JavaScript widgets.');
  else {
    const error = gosWidgetAssetPathError(value.preview);
    if (error) errors.push(`preview: ${error}`);
  }
  if (value.css !== undefined) {
    const error = gosWidgetAssetPathError(value.css);
    if (error) errors.push(`css: ${error}`);
  }
  if (value.icon !== undefined && (typeof value.icon !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value.icon))) {
    errors.push('icon must be a themed icon name.');
  }
  if (!Array.isArray(value.targets) || value.targets.length === 0
    || value.targets.some((target) => target !== 'desktop' && target !== 'dock' && target !== 'topbar')) {
    errors.push('targets must list "desktop", "dock", "topbar" or several of them.');
  } else if (new Set(value.targets).size !== value.targets.length) {
    errors.push('targets must not repeat a surface.');
  }
  if (value.size !== undefined && (!isRecord(value.size)
    || ['columns', 'rows'].some((key) => !Number.isInteger((value.size as Record<string, unknown>)[key])
      || ((value.size as Record<string, number>)[key] ?? 0) < 1 || ((value.size as Record<string, number>)[key] ?? 0) > 40))) {
    errors.push('size.columns and size.rows must be integers from 1 to 40.');
  }
  if (value.minimum !== undefined && (!isRecord(value.minimum)
    || ['width', 'height'].some((key) => !Number.isInteger((value.minimum as Record<string, unknown>)[key])
      || ((value.minimum as Record<string, number>)[key] ?? 0) < 1 || ((value.minimum as Record<string, number>)[key] ?? 0) > 320))) {
    errors.push('minimum.width and minimum.height must be integers from 1 to 320 pixels.');
  }

  const configuration = value.configuration ?? [];
  if (!Array.isArray(configuration)) {
    errors.push('configuration must be a list of fields.');
    return errors;
  }
  if (configuration.length > GOS_WIDGET_PACKAGE_LIMITS.maxConfigurationFields) {
    errors.push(`configuration accepts at most ${GOS_WIDGET_PACKAGE_LIMITS.maxConfigurationFields} fields.`);
  }
  const keys = new Set(GOS_WIDGET_RESERVED_CONFIGURATION_KEYS);
  configuration.forEach((field: unknown, index) => {
    const where = `configuration[${index}]`;
    if (!isRecord(field)) {
      errors.push(`${where} must be an object.`);
      return;
    }
    if (typeof field.key !== 'string' || !/^[a-z][a-z0-9-]*$/.test(field.key)) {
      errors.push(`${where}.key must start with a lowercase letter and use lowercase letters, digits or dashes.`);
    } else if (keys.has(field.key)) {
      errors.push(`${where}.key "${field.key}" is ${GOS_WIDGET_RESERVED_CONFIGURATION_KEYS.includes(field.key) ? 'reserved by g-os' : 'duplicated'}.`);
    } else {
      keys.add(field.key);
    }
    if (typeof field.title !== 'string') errors.push(`${where}.title must be a string.`);
    switch (field.type) {
      case 'switch':
        if (field.default !== undefined && typeof field.default !== 'boolean') errors.push(`${where}.default must be a boolean.`);
        break;
      case 'text':
      case 'font':
        if (field.default !== undefined && typeof field.default !== 'string') errors.push(`${where}.default must be a string.`);
        break;
      case 'color':
        if (field.default !== undefined && (typeof field.default !== 'string' || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(field.default))) {
          errors.push(`${where}.default must be a #rrggbb or #rrggbbaa color.`);
        }
        break;
      case 'number':
        if (typeof field.min !== 'number' || typeof field.max !== 'number' || !Number.isFinite(field.min) || !Number.isFinite(field.max) || field.min > field.max) {
          errors.push(`${where} needs finite min and max with min <= max.`);
        } else if (field.default !== undefined && (typeof field.default !== 'number' || field.default < field.min || field.default > field.max)) {
          errors.push(`${where}.default must be a number between min and max.`);
        }
        break;
      case 'select':
        if (!Array.isArray(field.choices) || field.choices.length === 0 || field.choices.some((choice) => typeof choice !== 'string')) {
          errors.push(`${where}.choices must be a non-empty list of strings.`);
        } else if (field.default !== undefined && !field.choices.includes(field.default)) {
          errors.push(`${where}.default must be one of its choices.`);
        }
        break;
      default:
        errors.push(`${where}.type must be switch, number, text, font, select or color.`);
    }
  });
  return errors;
}
