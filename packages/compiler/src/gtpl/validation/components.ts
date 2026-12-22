import type { ElementNode, GtplNode } from '../ast/types.js';
import type { Diagnostic } from '../diagnostics/diagnostic.js';

/** Marks where a component template shows the children written inside the component's element. */
export const CONTENT_ELEMENT = 'ng-content';

export interface GtplComponentDefinition {
  readonly selector: string;
  readonly inputs?: readonly string[];
  readonly outputs?: readonly string[];
}

export interface GtplComponentValidationOptions {
  readonly components: readonly GtplComponentDefinition[];
  /** Explicit native element names accepted alongside registered components. */
  readonly nativeElements?: readonly string[];
  /** Unknown elements are allowed by default for native St actors. */
  readonly strict?: boolean;
}

export function validateGtplComponents(nodes: readonly GtplNode[], options: GtplComponentValidationOptions): readonly Diagnostic[] {
  const registry = new Map(options.components.map((component) => [component.selector, component]));
  const nativeElements = new Set(options.nativeElements ?? []);
  const diagnostics: Diagnostic[] = [];
  let contentElements = 0;
  // The content is created once, by the parent template: a block could neither repeat it nor create it again.
  const visitBlock = (children: readonly GtplNode[]): void => children.forEach((child) => visit(child, true));
  const visit = (node: GtplNode, inBlock: boolean): void => {
    if (node.kind === 'element' && node.name === CONTENT_ELEMENT) {
      contentElements += 1;
      const problem = inBlock ? 'cannot be inside a control-flow block'
        : contentElements > 1 ? 'can be used only once in a template'
          : node.attributes.length > 0 || node.children.length > 0 ? 'accepts neither attributes nor children' : undefined;
      if (problem) diagnostics.push({ code: 'GTPL4104', message: `<ng-content /> ${problem}.`, span: node.span });
    } else if (node.kind === 'element') {
      validateElement(node, registry, nativeElements, options.strict ?? false, diagnostics);
      node.children.forEach((child) => visit(child, inBlock));
    } else if (node.kind === 'if-block') {
      node.branches.forEach((branch) => visitBlock(branch.children));
    } else if (node.kind === 'for-block') {
      visitBlock(node.children);
      visitBlock(node.empty);
    } else if (node.kind === 'switch-block') {
      node.cases.forEach((branch) => visitBlock(branch.children));
      visitBlock(node.defaultCase?.children ?? []);
    } else if (node.kind === 'defer-block') {
      visitBlock(node.children);
      visitBlock(node.placeholder);
    }
  };
  nodes.forEach((node) => visit(node, false));
  return diagnostics;
}

function validateElement(
  node: ElementNode,
  registry: ReadonlyMap<string, GtplComponentDefinition>,
  nativeElements: ReadonlySet<string>,
  strict: boolean,
  diagnostics: Diagnostic[],
): void {
  const component = registry.get(node.name);
  if (!component) {
    if (strict && !nativeElements.has(node.name)) diagnostics.push({ code: 'GTPL4101', message: `Unknown component selector "${node.name}".`, span: node.span });
    return;
  }
  const inputs = new Set(component.inputs ?? []);
  const outputs = new Set(component.outputs ?? []);
  for (const attribute of node.attributes) {
    if (attribute.kind === 'property' && !inputs.has(attribute.name)) {
      diagnostics.push({ code: 'GTPL4102', message: `Component "${node.name}" has no input named "${attribute.name}".`, span: attribute.span });
    } else if (attribute.kind === 'event' && !outputs.has(attribute.name)) {
      diagnostics.push({ code: 'GTPL4103', message: `Component "${node.name}" has no output named "${attribute.name}".`, span: attribute.span });
    } else if (attribute.kind === 'two-way') {
      if (!inputs.has(attribute.name)) diagnostics.push({ code: 'GTPL4102', message: `Component "${node.name}" has no input named "${attribute.name}".`, span: attribute.span });
      if (!outputs.has(`${attribute.name}Change`)) diagnostics.push({ code: 'GTPL4103', message: `Component "${node.name}" has no output named "${attribute.name}Change".`, span: attribute.span });
    }
  }
}
