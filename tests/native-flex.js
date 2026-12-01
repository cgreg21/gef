// Same allocations and assertions on GTK widgets and on St actors in a live Shell.
export function checkNativeFlex({ host, runtime, signal, item, mount, allocate, bounds, visible }) {
  const justify = signal('start'), direction = signal('row'), gap = signal(10);
  const homogeneous = signal(false), expand = signal(false);
  const a = item(), b = item({ expand: runtime.bind(() => expand.get()) }), c = item();
  const attrs = Object.fromEntries(Object.entries({ justify, direction, gap, homogeneous })
    .map(([key, value]) => [key, runtime.bind(() => value.get())]));
  const box = host.element('Flex', attrs, host.fragment([a, b, c]));
  try {
    mount(box);
    function check(expected, children = [a, b, c], centers = false, size = 200) {
      allocate(box, size);
      const actual = children.map(node => {
        const [start, size] = bounds(node, direction.get());
        return centers ? start + size / 2 : start;
      });
      if (expected.some((value, i) => Math.abs(actual[i] - value) > 1 || !Number.isFinite(actual[i]))) {
        throw new Error(`Flex ${direction.get()} ${justify.get()} (gap ${gap.get()}, homogeneous ${homogeneous.get()}, expand ${expand.get()}): expected [${expected}], got [${actual}]`);
      }
    }
    check([0, 30, 60]);
    justify.set('center'); check([60, 90, 120]);
    justify.set('end'); check([120, 150, 180]);
    justify.set('space-between'); check([0, 90, 180]);
    check([0, 30, 60], [a, b, c], false, 80); // Exactly the minimum size.
    check([0, 140, 280], [a, b, c], false, 300);
    visible(b, false); check([0, 180], [a, c]);
    visible(a, false); check([0], [c]);
    justify.set('center'); check([90], [c]);
    visible(a, true); visible(b, true);
    expand.set(true); check([0, 30, 180]);
    expand.set(false); check([60, 90, 120]);
    homogeneous.set(true); check([30, 100, 170], [a, b, c], true);
    homogeneous.set(false);
    direction.set('column'); gap.set(20); check([50, 90, 130]);
    justify.set('end'); check([100, 140, 180]);
  } finally { host.destroy(box); }
}

// Native themes may add padding to a flow cell. Verify order, line breaks and
// minimum gaps in the allocated rectangles instead of assuming exact offsets.
export function checkNativeWrap({ host, runtime, signal, item, mount, allocate, rect, visible }) {
  const direction = signal('row'), gap = signal(8), equal = signal(false);
  const items = [item(), item(), item()];
  const box = host.element('Flex', { wrap: 'true', direction: runtime.bind(() => direction.get()),
    gap: runtime.bind(() => gap.get()), homogeneous: runtime.bind(() => equal.get()),
  }, host.fragment(items));
  try {
    mount(box);
    function check(main, lines) {
      const row = direction.get() === 'row';
      allocate(box, row ? main : 240, row ? 240 : main, row);
      let previousLineEnd;
      for (const line of lines) {
        let crossStart, mainEnd;
        for (const index of line) {
          const bounds = rect(items[index]);
          const [x, y, w, h] = bounds;
          const [along, cross, width, height] = row ? bounds : [y, x, h, w];
          if (!bounds.every(Number.isFinite) || width <= 0 || height <= 0 ||
            (crossStart !== undefined && Math.abs(cross - crossStart) > 1) ||
            (mainEnd !== undefined && along < mainEnd + gap.get() - 1) ||
            (crossStart === undefined && previousLineEnd !== undefined && cross < previousLineEnd + gap.get() - 1)) {
            throw new Error(`Wrapping Flex ${direction.get()}, size ${main}, gap ${gap.get()}: expected lines ${JSON.stringify(lines)}, got ${JSON.stringify(lines.flat().map(i => rect(items[i])))}`);
          }
          crossStart = cross;
          mainEnd = along + width;
          previousLineEnd = cross + height;
        }
      }
    }
    check(240, [[0, 1, 2]]);
    check(70, [[0, 1], [2]]);
    visible(items[1], false); check(70, [[0, 2]]);
    visible(items[1], true); check(70, [[0, 1], [2]]);
    gap.set(40); check(70, [[0], [1], [2]]);
    gap.set(8); equal.set(true); check(70, [[0, 1], [2]]);
    direction.set('column'); check(70, [[0, 1], [2]]);
    check(240, [[0, 1, 2]]);
  } finally { host.destroy(box); }
}

export function checkNativeGrow({ host, runtime, signal, item, mount, allocate, bounds, visible }) {
  const weight = signal(2), gap = signal(10), axis = signal('row');
  const a = item(20, { grow: '1' }), b = item(50, { grow: runtime.bind(() => weight.get()) }), c = item(10, {});
  const box = host.element('Flex', { direction: runtime.bind(() => axis.get()), gap: runtime.bind(() => gap.get()) }, host.fragment([a, b, c]));
  try {
    mount(box);
    function check(size, children, expected) {
      allocate(box, size);
      const actual = children.flatMap(node => bounds(node, axis.get()));
      if (actual.some((v, i) => !Number.isFinite(v) || Math.abs(v - expected[i]) > 1)) {
        throw new Error(`Flex grow ${axis.get()}, size ${size}, gap ${gap.get()}, weight ${weight.get()}: expected ${expected}; got ${actual}`);
      }
    }
    check(100, [a, b, c], [0, 20, 30, 50, 90, 10]);
    check(220, [a, b, c], [0, 60, 70, 130, 210, 10]);
    check(340, [a, b, c], [0, 100, 110, 210, 330, 10]);
    weight.set(3); check(220, [a, b, c], [0, 50, 60, 140, 210, 10]);
    visible(b, false); check(220, [a, c], [0, 200, 210, 10]);
    visible(a, false); check(220, [c], [0, 10]);
    visible(a, true); visible(b, true);
    weight.set(0); check(220, [a, b, c], [0, 140, 150, 50, 210, 10]);
    axis.set('column'); gap.set(4); weight.set(2);
    check(208, [a, b, c], [0, 60, 64, 130, 198, 10]);
  } finally { host.destroy(box); }
  weight.set(-1); // The disposed layout must no longer evaluate the binding.
}
