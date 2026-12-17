import { compareVersionStrings, parseRange, parseVersion, satisfies } from './semver.js';
import { test } from 'vitest';
import assert from 'node:assert/strict';

test('parses strict versions only', () => {
  assert.deepEqual(parseVersion('2.1.3-alpha.4'), { major: 2, minor: 1, patch: 3, prerelease: ['alpha', 4] });
  for (const invalid of ['2', '2.1', '02.0.0', '2.0.0+build', 'v2.0.0', '2.0.0-']) assert.equal(parseVersion(invalid), undefined, invalid);
});

test('orders releases and prereleases', () => {
  const sorted = ['2.0.0', '1.0.0', '2.0.0-alpha.10', '2.0.0-alpha.2', '2.0.0-beta', '1.10.0'].sort(compareVersionStrings);
  assert.deepEqual(sorted, ['1.0.0', '1.10.0', '2.0.0-alpha.2', '2.0.0-alpha.10', '2.0.0-beta', '2.0.0']);
});

test('checks ranges', () => {
  assert.equal(satisfies('2.3.0', '>=2.0.0 <3.0.0'), true);
  assert.equal(satisfies('3.0.0', '>=2.0.0 <3.0.0'), false);
  assert.equal(satisfies('2.9.9', '^2.1.0'), true);
  assert.equal(satisfies('3.0.0-alpha.1', '^2.1.0'), false);
  assert.equal(satisfies('0.3.1', '^0.3.0'), true);
  assert.equal(satisfies('0.4.0', '^0.3.0'), false);
  assert.equal(satisfies('2.1.5', '~2.1.0'), true);
  assert.equal(satisfies('2.2.0', '~2.1.0'), false);
  assert.equal(satisfies('1.5.0', '^1.0.0 || ^2.0.0'), true);
  assert.equal(parseRange('>=2.0.0 <'), undefined);
});

test('prereleases match only ranges that name one of the same version', () => {
  assert.equal(satisfies('2.0.0-alpha.3', '>=2.0.0 <3.0.0'), false);
  assert.equal(satisfies('2.0.0-alpha.3', '>=2.0.0-alpha.0 <3.0.0'), true);
  assert.equal(satisfies('2.1.0-alpha.0', '>=2.0.0-alpha.0 <3.0.0'), false);
});
