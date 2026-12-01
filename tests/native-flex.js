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
