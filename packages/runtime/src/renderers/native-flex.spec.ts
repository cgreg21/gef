import { describe, expect, it, vi } from 'vitest';
import { signal } from '../reactivity/signal.js';
import { ResourceScope } from '../resources/resource-scope.js';
import { FlexWeights, mountWeightedFlex } from './native-flex.js';

describe('weighted Flex', () => {
  it('rejects invalid weights and an oversized update before touching native placements', () => {
    const nodes = Array.from({ length: 65 }, () => ({}));
    const value = signal(63), growth = new FlexWeights<object>();
    nodes.forEach((node, i) => growth.set(node, i === 0 ? { kind: 'binding', get: () => value.get() } : i === 64 ? 64 : 63));
    const scope = new ResourceScope(), place = vi.fn();
    expect(growth.uses(nodes, {}, false)).toBe(true);
    mountWeightedFlex({}, nodes, growth, scope, { attach: () => place, visible: () => true,
      expands: () => false, watch() {}, inheritExpand() {}, orientation() {} });
    expect(place).toHaveBeenCalledTimes(65); // 4096 tracks, exactly at the limit.
    place.mockClear();
    expect(() => value.set(64)).toThrow(/4096 tracks/);
    expect(() => value.set(0.5)).toThrow(/integer/);
    expect(place).not.toHaveBeenCalled();
    value.set(62);
    expect(place).toHaveBeenCalled();
    scope.dispose();
    expect(() => value.set(65)).not.toThrow();
  });
});
