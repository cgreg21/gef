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

// A growing cell spans one native grid track per unit of weight. Both grids
// distribute surplus across expanding tracks after measuring their contents.
function weight(value: unknown): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 64) throw new Error('Flex grow must be an integer from 0 to 64.');
  return n;
}

const trackLimit = 4096;

export class FlexWeights<Node extends object> {
  private readonly values = new WeakMap<Node, unknown>();
  set(node: Node, value: unknown): void { this.values.set(node, isGtplBinding(value) ? value : weight(value)); }
  get(node: Node): number | undefined { return this.values.has(node) ? weight(read(this.values.get(node))) : undefined; }
  uses(nodes: readonly Node[], attrs: Attributes, wrap: boolean): boolean {
    if (!nodes.some(node => this.values.has(node))) return false;
    if (nodes.length > trackLimit) throw new Error(`Weighted Flex is limited to ${trackLimit} tracks.`);
    if (wrap) throw new Error('Flex grow requires a single line (wrap="false").');
    if ('justify' in attrs && attrs.justify !== 'start') throw new Error('Weighted Flex supports only static justify="start".');
    if ('homogeneous' in attrs && attrs.homogeneous !== false && attrs.homogeneous !== 'false') {
      throw new Error('Weighted Flex requires static homogeneous="false".');
    }
    return true;
  }
}

interface CellPlacement {
  axis: Axis; column: number; row: number; columns: number; rows: number;
  xExpand: boolean; yExpand: boolean; left: number; top: number; visible: boolean;
}
export type FlexState<Node> = Pick<FlexBox<Node>, 'visible' | 'expands' | 'watch' | 'inheritExpand' | 'orientation'>;
interface WeightedGrid<Node> extends FlexState<Node> {
  attach(node: Node, index: number): (cell: CellPlacement) => void;
}

export function mountWeightedFlex<Node extends object>(attrs: Attributes, nodes: readonly Node[], weights: FlexWeights<Node>,
  scope: ResourceScope, grid: WeightedGrid<Node>): void {
  // Native grid measurement allocates an array per track. Bound the total
  // before changing any placements, including on an invalid reactive update.
  const last: CellPlacement[] = [];
  const cells = nodes.map((node, i) => grid.attach(node, i));
  function update(): void {
    const axis = direction(read('direction' in attrs ? attrs.direction : 'row'));
    const spacing = gap(read('gap' in attrs ? attrs.gap : 0));
    const cross = axis === 0 ? 1 : 0;
    const items = nodes.map(node => ({ visible: grid.visible(node), grow: weights.get(node) ?? Number(grid.expands(node, axis)), cross: grid.expands(node, cross) }));
    if (items.reduce((sum, item) => sum + (item.visible ? Math.max(1, item.grow) : 0), 0) > trackLimit) {
      throw new Error(`Weighted Flex is limited to ${trackLimit} tracks.`);
    }
    grid.orientation(axis);
    grid.inheritExpand(axis, items.some(item => item.visible && item.grow > 0));
    grid.inheritExpand(cross, items.some(item => item.visible && item.cross));
    let offset = 0;
    items.forEach(({ visible, grow }, i) => {
      const span = visible ? Math.max(1, grow) : 1;
      const leading = visible && offset ? spacing : 0;
      const next = { axis, column: axis === 0 ? offset : 0, row: axis === 1 ? offset : 0,
        columns: axis === 0 ? span : 1, rows: axis === 1 ? span : 1,
        xExpand: axis === 1 || grow > 0, yExpand: axis === 0 || grow > 0,
        left: axis === 0 ? leading : 0, top: axis === 1 ? leading : 0, visible };
      if (visible) offset += span;
      const prev = last[i];
      if (prev && prev.axis === axis && prev.column === next.column && prev.row === next.row && prev.columns === next.columns && prev.rows === next.rows &&
        prev.left === next.left && prev.top === next.top && prev.xExpand === next.xExpand && prev.yExpand === next.yExpand && prev.visible === visible) return;
      cells[i]!(next);
      last[i] = next;
    });
  }
  for (const node of nodes) grid.watch(node, update);
  scope.add(effect(update));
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
