import { createGtkRenderHost, createStRenderHost, signal } from '../dist/runtime/src/index.js';

// Count calls at the renderer/native boundary. No GI libraries or native timing involved.
export function measureRepeatOperations(size = 100) {
  const keys = Array.from({ length: size }, (_, i) => i);
  const edits = {
    unchanged: keys,
    append: [...keys, size],
    prepend: [size, ...keys],
    removeFirst: keys.slice(1),
    rotateLeft: [...keys.slice(1), keys[0]],
    rotateRight: [keys.at(-1), ...keys.slice(0, -1)],
    reverse: [...keys].reverse(),
  };
  const results = [];
  for (const [edit, next] of Object.entries(edits)) {
    for (const renderer of ['GTK', 'St']) {
      const calls = { insert: 0, move: 0, remove: 0 };
      class GtkBox {
        insert_child_after() { calls.insert++; }
        reorder_child_after() { calls.move++; }
        remove() { calls.remove++; }
      }
      class StBox {
        insert_child_at_index() { calls.insert++; }
        set_child_at_index() { calls.move++; }
        remove_child() { calls.remove++; }
        connect(_signal, callback) { this.onDestroy = callback; }
        destroy() { this.onDestroy(); }
      }
      const host = renderer === 'GTK' ? createGtkRenderHost({ Box: GtkBox }) : createStRenderHost({ BoxLayout: StBox });
      const rows = signal(keys);
      const list = host.repeat({ kind: 'binding', get: () => ({ items: rows.get().map((key, index) => ({
        key, index, render: () => ({ destroy() {} }),
      })) }) });
      calls.insert = calls.move = calls.remove = 0;
      rows.set(next);
      results.push({ renderer, rows: size, edit, ...calls });
      host.destroy(list);
    }
  }
  return results;
}
