/**
 * Minimal semantic versioning used by the widget system: strict `MAJOR.MINOR.PATCH[-prerelease]` versions and
 * ranges made of comparators (`>=2.0.0 <3.0.0`), caret (`^2.1.0`), tilde (`~2.1.0`) or exact versions, joined
 * by `||`. Build metadata is not accepted.
 */
export interface SemVer {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/;

export function parseVersion(value: string): SemVer | undefined {
  const match = VERSION.exec(value.trim());
  if (!match) return undefined;
  const prerelease = match[4] ? match[4].split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part)) : [];
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease };
}

export function compareVersions(left: SemVer, right: SemVer): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return right.prerelease.length - left.prerelease.length === 0 ? 0 : left.prerelease.length === 0 ? 1 : -1;
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index++) {
    const a = left.prerelease[index];
    const b = right.prerelease[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1;
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return a < b ? -1 : 1;
  }
  return 0;
}

/** Compares two version strings; throws on an invalid version. */
export function compareVersionStrings(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) throw new Error(`Version invalide : ${a ? right : left}`);
  return compareVersions(a, b);
}

type Comparator = { readonly operator: '<' | '<=' | '>' | '>=' | '='; readonly version: SemVer };

function expand(token: string): Comparator[] | undefined {
  const match = /^(\^|~|>=|<=|>|<|=)?(.+)$/.exec(token);
  if (!match) return undefined;
  const version = parseVersion(match[2]!);
  if (!version) return undefined;
  const operator = match[1] ?? '=';
  if (operator === '^') {
    const upper = version.major > 0 ? { major: version.major + 1, minor: 0, patch: 0 }
      : version.minor > 0 ? { major: 0, minor: version.minor + 1, patch: 0 }
        : { major: 0, minor: 0, patch: version.patch + 1 };
    return [{ operator: '>=', version }, { operator: '<', version: { ...upper, prerelease: [0] } }];
  }
  if (operator === '~') {
    return [{ operator: '>=', version }, { operator: '<', version: { major: version.major, minor: version.minor + 1, patch: 0, prerelease: [0] } }];
  }
  return [{ operator: operator as Comparator['operator'], version }];
}

/** Parses a range into alternatives of comparator sets. Returns undefined when the range is invalid. */
export function parseRange(range: string): Comparator[][] | undefined {
  const alternatives = range.split('||').map((part) => part.trim());
  if (alternatives.some((part) => part.length === 0)) return undefined;
  const parsed: Comparator[][] = [];
  for (const alternative of alternatives) {
    const comparators: Comparator[] = [];
    for (const token of alternative.split(/\s+/)) {
      const expanded = expand(token);
      if (!expanded) return undefined;
      comparators.push(...expanded);
    }
    parsed.push(comparators);
  }
  return parsed;
}

function test(version: SemVer, comparator: Comparator): boolean {
  const order = compareVersions(version, comparator.version);
  switch (comparator.operator) {
    case '<': return order < 0;
    case '<=': return order <= 0;
    case '>': return order > 0;
    case '>=': return order >= 0;
    default: return order === 0;
  }
}

/**
 * True when `version` satisfies `range`. As with npm, a prerelease version only matches a comparator set that
 * names a prerelease of the same `MAJOR.MINOR.PATCH`, so `2.1.0-alpha.1` does not satisfy `>=2.0.0`.
 */
export function satisfies(version: string, range: string): boolean {
  const parsed = parseVersion(version);
  const alternatives = parseRange(range);
  if (!parsed || !alternatives) return false;
  return alternatives.some((comparators) => comparators.every((comparator) => test(parsed, comparator))
    && (parsed.prerelease.length === 0 || comparators.some(({ version: bound }) => bound.prerelease.length > 0
      && bound.major === parsed.major && bound.minor === parsed.minor && bound.patch === parsed.patch)));
}
