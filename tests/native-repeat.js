// Shared by the Node-GTK smoke test and a test extension inside GNOME Shell.
export function checkNativeRepeat({ host, runtime, signal, childrenOf, labelOf }) {
  const initial = ['a', 'b', 'c', 'd'];
  const rows = signal(initial);
  const list = runtime.for(runtime.bind(() => rows.get()), (key) => host.text(key), (key) => key, () => host.text('empty'));
  let previous = new Map();
  function check(expected) {
    const children = childrenOf(list);
    const actual = children.map(labelOf);
    if (actual.length !== expected.length || expected.some((key, index) => actual[index] !== key)) {
      throw new Error(`@for: expected [${expected}], got [${actual}]`);
    }
    const next = new Map();
    children.forEach((child, index) => {
      const key = expected[index];
      if (previous.has(key) && previous.get(key) !== child) throw new Error(`@for: retained row ${key} was replaced`);
      next.set(key, child);
    });
    previous = next;
  }
  try {
    check(initial);
    for (const keys of [['b', 'c', 'd', 'a'], ['d', 'x', 'a'], ['x', 'a'], [], ['y']]) {
      rows.set(keys);
      check(keys.length ? keys : ['empty']);
    }
  } finally {
    host.destroy(list);
  }
}
