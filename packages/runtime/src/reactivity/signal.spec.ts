import { describe, expect, it, vi } from 'vitest';
import { afterNextRender, batch, computed, effect, isSignal, linkedSignal, Signal, signal, untracked } from './signal.js';

describe('signals', () => {
  it('notifies subscribers only when the value changes', () => {
    const value = signal(1);
    const listener = vi.fn();
    const unsubscribe = value.subscribe(listener);
    value.set(1);
    value.set(2);
    unsubscribe();
    value.set(3);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(2, 1);
  });

  it('reruns effects when a dependency changes', () => {
    const value = signal(2);
    const result: number[] = [];
    const dispose = effect(() => result.push(value.get() * 2));
    value.set(3);
    dispose();
    value.set(4);
    expect(result).toEqual([4, 6]);
  });

  it('tracks only dependencies read during the latest effect run', () => {
    const chooseLeft = signal(true);
    const left = signal('left');
    const right = signal('right');
    const result: string[] = [];
    const dispose = effect(() => result.push(chooseLeft.get() ? left.get() : right.get()));
    chooseLeft.set(false);
    left.set('ignored');
    right.set('selected');
    dispose();
    expect(result).toEqual(['left', 'right', 'selected']);
  });

  it('updates computed values and can dispose their dependency effect', () => {
    const count = signal(2);
    const doubled = computed(() => count.get() * 2);
    const values: number[] = [];
    doubled.subscribe((value) => values.push(value));
    count.set(3);
    doubled.dispose();
    count.set(4);
    expect(doubled.get()).toBe(6);
    expect(values).toEqual([6]);
  });

  it('continues notifying observers when one subscriber throws', () => {
    const value = signal(0);
    const listener = vi.fn();
    value.subscribe(() => { throw new Error('listener failed'); });
    value.subscribe(listener);
    expect(() => value.set(1)).toThrow('listener failed');
    expect(listener).toHaveBeenCalledWith(1, 0);
  });

  it('cleans dependencies when an effect throws during its initial run', () => {
    const value = signal(0);
    const callback = vi.fn(() => {
      value.get();
      throw new Error('initial effect failed');
    });
    expect(() => effect(callback)).toThrow('initial effect failed');
    expect(callback).toHaveBeenCalledTimes(1);
    value.set(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('handles a signal update requested from inside an effect without recursion', () => {
    const value = signal(0);
    const observed: number[] = [];
    const dispose = effect(() => {
      const current = value.get();
      observed.push(current);
      if (current === 1) value.set(2);
    });
    value.set(1);
    dispose();
    expect(observed).toEqual([0, 1, 2]);
  });

  it('reads signals by calling them, like Angular', () => {
    const count = signal(1);
    const doubled = computed(() => count() * 2);
    expect(count()).toBe(1);
    expect(doubled()).toBe(2);
    count.set(5);
    expect(doubled()).toBe(10);
    expect(count).toBeInstanceOf(Signal);
    expect(isSignal(count)).toBe(true);
    expect(isSignal(doubled)).toBe(true);
    expect(isSignal(() => 1)).toBe(false);
    expect(new Signal('legacy')()).toBe('legacy');
  });

  it('evaluates computed values lazily and memoizes them', () => {
    const count = signal(1);
    const compute = vi.fn(() => count() * 2);
    const doubled = computed(compute);
    expect(compute).not.toHaveBeenCalled();
    expect(doubled()).toBe(2);
    expect(doubled()).toBe(2);
    expect(compute).toHaveBeenCalledTimes(1);
    count.set(2);
    count.set(3);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(doubled()).toBe(6);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('runs effects once per change without glitches in a diamond graph', () => {
    const first = signal('Ada');
    const upper = computed(() => first().toUpperCase());
    const lower = computed(() => first().toLowerCase());
    const seen: string[] = [];
    const dispose = effect(() => seen.push(`${upper()}/${lower()}`));
    first.set('Grace');
    dispose();
    expect(seen).toEqual(['ADA/ada', 'GRACE/grace']);
  });

  it('skips effects when a computed recomputes to an equal value', () => {
    const count = signal(1);
    const parity = computed(() => count() % 2);
    const run = vi.fn(() => parity());
    const dispose = effect(run);
    count.set(3);
    count.set(5);
    expect(run).toHaveBeenCalledTimes(1);
    count.set(6);
    expect(run).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('honors a custom equality function', () => {
    const point = signal({ x: 1 }, { equal: (left, right) => left.x === right.x });
    const run = vi.fn(() => point());
    const dispose = effect(run);
    point.set({ x: 1 });
    expect(run).toHaveBeenCalledTimes(1);
    point.set({ x: 2 });
    expect(run).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('batches several writes into one effect run', () => {
    const left = signal(1);
    const right = signal(2);
    const sums: number[] = [];
    const dispose = effect(() => sums.push(left() + right()));
    const result = batch(() => {
      left.set(10);
      right.set(20);
      return 'done';
    });
    expect(result).toBe('done');
    expect(sums).toEqual([3, 30]);
    dispose();
  });

  it('does not track reads made inside untracked', () => {
    const tracked = signal(1);
    const ignored = signal(1);
    const run = vi.fn(() => tracked() + untracked(() => ignored()));
    const dispose = effect(run);
    ignored.set(2);
    expect(run).toHaveBeenCalledTimes(1);
    tracked.set(2);
    expect(run).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('runs effect cleanups before each rerun and on destroy', () => {
    const value = signal(1);
    const log: string[] = [];
    const ref = effect((onCleanup) => {
      const current = value();
      log.push(`run:${current}`);
      onCleanup(() => log.push(`cleanup:${current}`));
    });
    value.set(2);
    ref.destroy();
    value.set(3);
    expect(log).toEqual(['run:1', 'cleanup:1', 'run:2', 'cleanup:2']);
  });

  it('does not keep an unobserved computed subscribed to its sources', () => {
    const source = signal(1);
    const compute = vi.fn(() => source() + 1);
    const derived = computed(compute);
    const stop = effect(() => derived());
    expect(compute).toHaveBeenCalledTimes(1);
    stop();
    source.set(2);
    source.set(3);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(derived()).toBe(4);
  });

  it('propagates computed errors to readers and recovers', () => {
    const value = signal(0);
    const inverse = computed(() => {
      if (value() === 0) throw new Error('division by zero');
      return 1 / value();
    });
    expect(() => inverse()).toThrow('division by zero');
    value.set(4);
    expect(inverse()).toBe(0.25);
  });

  it('rejects writes inside computed and detects cycles', () => {
    const value = signal(0);
    const writer = computed(() => { value.set(1); return 1; });
    expect(() => writer()).toThrow('inside computed');
    const cyclic: { read?: () => number } = {};
    const loop = computed(() => cyclic.read!() + 1);
    cyclic.read = loop;
    expect(() => loop()).toThrow('cycle');
  });

  it('exposes read-only views', () => {
    const value = signal(1);
    const view = value.asReadonly();
    expect(view()).toBe(1);
    expect('set' in view).toBe(false);
    value.set(2);
    expect(view.get()).toBe(2);
  });

  it('resets a linked signal when its source changes', () => {
    const options = signal(['a', 'b']);
    const selected = linkedSignal(() => options()[0]!);
    expect(selected()).toBe('a');
    selected.set('b');
    expect(selected()).toBe('b');
    const seen: string[] = [];
    const dispose = effect(() => seen.push(selected()));
    options.set(['c', 'd']);
    expect(selected()).toBe('c');
    selected.update((value) => value + '!');
    expect(seen).toEqual(['b', 'c', 'c!']);
    dispose();

    const kept = linkedSignal({
      source: options,
      computation: (next: string[], previous?: { source: string[]; value: string }) =>
        previous && next.includes(previous.value) ? previous.value : next[0]!,
    });
    kept.set('d');
    options.set(['d', 'e']);
    expect(kept()).toBe('d');
  });
});

describe('effect memory', () => {
  it('releases the callback of an effect that read no signal', async () => {
    let captured: { payload: number[] } | undefined = { payload: [1, 2, 3] };
    const weak = new WeakRef(captured);
    const runs: number[] = [];
    const stop = effect(() => { runs.push(captured!.payload.length); });
    captured = undefined;
    const gc = (globalThis as { gc?: () => void }).gc;
    if (gc) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      gc();
      expect(weak.deref()).toBeUndefined();
    }
    expect(runs).toEqual([3]);
    stop();
  });

  it('keeps an effect without dependencies that registered a cleanup', () => {
    const cleanup = vi.fn();
    const stop = effect((onCleanup) => { onCleanup(cleanup); });
    expect(cleanup).not.toHaveBeenCalled();
    stop();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe('afterNextRender', () => {
  it('runs once the effects of the current batch are applied, or at once', () => {
    const value = signal(0);
    let shown = -1;
    const seen: number[] = [];
    const stop = effect(() => { shown = value(); });
    batch(() => {
      value.set(1);
      afterNextRender(() => seen.push(shown));
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual([1]);
    afterNextRender(() => seen.push(shown));
    value.set(2);
    expect(seen).toEqual([1, 1]);
    stop();
  });
});

describe('effect loops', () => {
  it('reports an effect that keeps invalidating itself instead of hanging', () => {
    const value = signal(0);
    let stop: (() => void) | undefined;
    expect(() => { stop = effect(() => { value.set(value() + 1); }); }).toThrow('infinite loop');
    stop?.();
    const later = signal(0);
    const runs: number[] = [];
    const dispose = effect(() => runs.push(later()));
    later.set(1);
    expect(runs).toEqual([0, 1]);
    dispose();
  });
});
