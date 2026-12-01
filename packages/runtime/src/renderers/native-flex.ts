import { effect } from '../reactivity/signal.js';
import { isGtplBinding } from '../rendering/gtpl-runtime.js';
import type { ResourceScope } from '../resources/resource-scope.js';

type Attributes = Readonly<Record<string, unknown>>;
type Axis = 0 | 1;
function read(value: unknown): unknown { return isGtplBinding(value) ? value.get() : value; }

function direction(value: unknown): Axis {
  if (value === 'row') return 0;
  if (value === 'column') return 1;
  throw new Error('Flex direction must be "row" or "column".');
}
function homogeneous(value: unknown): boolean {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new Error('Flex homogeneous must be "true" or "false".');
}
function gap(value: unknown): number {
  const size = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) throw new Error('Flex gap must be a non-negative integer.');
  return size;
}

interface FlexBox<Node> {
  append(node: Node): void;
  separator(): Node;
  place(node: Node, axis: Axis, size: number, expand: boolean, visible: boolean): void;
  visible(node: Node): boolean;
  expands(node: Node, axis: Axis): boolean;
  watch(node: Node, update: () => void): void;
  orientation(axis: Axis): void;
  spacing(size: number): void;
  homogeneous(enabled: boolean): void;
  // Synthetic separators should never make the Flex itself request surplus space.
  inheritExpand(axis: Axis, expand: boolean): void;
}

export const flexAttributes = new Set(['direction', 'gap', 'homogeneous', 'justify']);

// The layout is chosen when the native container is constructed.
export function wrappingFlex(attrs: Attributes): boolean {
  if (!('wrap' in attrs) || attrs.wrap === false || attrs.wrap === 'false') return false;
  if (attrs.wrap !== true && attrs.wrap !== 'true') throw new Error('Flex wrap must be a static "true" or "false".');
  if ('justify' in attrs && attrs.justify !== 'start') throw new Error('Wrapping Flex supports only static justify="start".');
  return true;
}

export function configureFlow(attrs: Attributes, scope: ResourceScope,
  configure: (axis: Axis, gap: number, equal: boolean) => void): void {
  const update = (): void => configure(direction(read('direction' in attrs ? attrs.direction : 'row')),
    gap(read('gap' in attrs ? attrs.gap : 0)), homogeneous(read('homogeneous' in attrs ? attrs.homogeneous : false)));
  if (['direction', 'gap', 'homogeneous'].some(key => isGtplBinding(attrs[key]))) scope.add(effect(update));
  else update();
}

export function mountFlex<Node>(attrs: Attributes, nodes: readonly Node[], scope: ResourceScope, box: FlexBox<Node>): void {
  const justified = 'justify' in attrs;
  const separators: Node[] = [];
  function appendSeparator(): void {
    const node = box.separator();
    box.append(node);
    separators.push(node);
  }
  for (const node of nodes) {
    if (justified) appendSeparator();
    box.append(node);
  }
  if (justified && nodes.length) appendSeparator();

  let axis: Axis = 0, equal = false, size = 0;
  let mode: 'start' | 'center' | 'end' | 'space-between' = 'start';
  const placements: Array<{ axis: Axis; size: number; expand: boolean; visible: boolean }> = [];
  const inherited: boolean[] = [];
  function placeChildren(): void {
    const visible = nodes.map(node => box.visible(node));
    const expands = (axis: Axis): boolean => nodes.some((node, i) => visible[i] && box.expands(node, axis));
    const expandX = expands(0), expandY = expands(1);
    for (const axis of [0, 1] as const) {
      const expand = axis === 0 ? expandX : expandY;
      if (inherited[axis] !== expand) { inherited[axis] = expand; box.inheritExpand(axis, expand); }
    }
    const distribute = !equal && !(axis === 0 ? expandX : expandY);
    const first = visible.indexOf(true);
    for (const [i, node] of separators.entries()) {
      // Each visible child after the first owns its preceding gap.
      const interior = !equal && first !== -1 && i > first && visible[i] === true;
      const leading = i === first && (mode === 'center' || mode === 'end');
      const trailing = i === nodes.length && first !== -1 && mode === 'center';
      const flexible = distribute && (leading || trailing || (interior && mode === 'space-between'));
      const width = interior ? size : 0, show = flexible || width > 0;
      const last = placements[i];
      if (last && last.axis === axis && last.size === width && last.expand === flexible && last.visible === show) continue;
      box.place(node, axis, width, flexible, show);
      placements[i] = { axis, size: width, expand: flexible, visible: show };
    }
  }
  function update(): void {
    const nextAxis = direction(read('direction' in attrs ? attrs.direction : 'row'));
    const nextEqual = homogeneous(read('homogeneous' in attrs ? attrs.homogeneous : false));
    const nextSize = gap(read('gap' in attrs ? attrs.gap : 0));
    const nextMode = read(justified ? attrs.justify : 'start');
    if (nextMode !== 'start' && nextMode !== 'center' && nextMode !== 'end' && nextMode !== 'space-between') {
      throw new Error('Flex justify must be "start", "center", "end" or "space-between".');
    }
    axis = nextAxis; equal = nextEqual; size = nextSize; mode = nextMode;
    if ('direction' in attrs || justified) box.orientation(axis);
    if ('homogeneous' in attrs) box.homogeneous(equal);
    if ('gap' in attrs || justified) box.spacing(justified && !equal ? 0 : size);
    if (justified) placeChildren();
  }
  if (justified) for (const node of nodes) box.watch(node, placeChildren);
  if ([...flexAttributes].some(name => isGtplBinding(attrs[name]))) scope.add(effect(update));
  else update();
}
