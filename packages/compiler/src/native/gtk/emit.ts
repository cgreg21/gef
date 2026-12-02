import { Buffer } from 'node:buffer';
import type { ExpressionNode } from '../../gtpl/ast/expression.js';
import type { UiElement, UiNode } from '../../ir/ui.js';

export interface GtkRustOptions {
  /** Maps TypeScript handler method names to externally implemented C callback symbols. */
  readonly callbacks?: Readonly<Record<string, string>>;
}

export interface GtkRustResult {
  readonly success: boolean;
  readonly source: string;
  readonly diagnostics: readonly string[];
}

const alignments = ['fill', 'start', 'end', 'center', 'baseline'] as const;
const margins = ['marginTop', 'marginBottom', 'marginStart', 'marginEnd'] as const;
const booleanValues = ['true', 'false'];

/** Native element names accepted by the static GTK4 Rust backend. */
export const GTK_NATIVE_ELEMENTS = [
  'GtkBox', 'GtkGrid', 'GtkScrolledWindow', 'GtkLabel',
  'GtkButton', 'GtkEntry', 'GtkCheckButton', 'GtkSeparator',
] as const;

function rustCString(value: string): string {
  const bytes = Buffer.from(`${value}\0`, 'utf8');
  const literal = [...bytes].map((byte) => {
    if (byte === 0x22) return '\\"';
    if (byte === 0x5c) return '\\\\';
    if (byte >= 0x20 && byte <= 0x7e) return String.fromCharCode(byte);
    return `\\x${byte.toString(16).padStart(2, '0')}`;
  }).join('');
  return `b"${literal}".as_ptr() as *const c_char`;
}

type StaticValue = string | number | boolean | null;

function evaluateStaticExpression(expression: ExpressionNode): StaticValue | undefined {
  if (expression.kind === 'literal') {
    return typeof expression.value === 'number' && !Number.isFinite(expression.value)
      ? undefined
      : expression.value;
  }
  if (expression.kind === 'unary') {
    const value = evaluateStaticExpression(expression.argument);
    if (expression.operator === '!' && typeof value === 'boolean') return !value;
    if (expression.operator === '+' && typeof value === 'number') return value;
    if (expression.operator === '-' && typeof value === 'number') {
      const result = -value;
      return Number.isFinite(result) ? result : undefined;
    }
    return undefined;
  }
  if (expression.kind === 'conditional') {
    const test = evaluateStaticExpression(expression.test);
    if (typeof test !== 'boolean') return undefined;
    return evaluateStaticExpression(test ? expression.consequent : expression.alternate);
  }
  if (expression.kind !== 'binary') return undefined;
  const left = evaluateStaticExpression(expression.left);
  const right = evaluateStaticExpression(expression.right);
  if (left === undefined || right === undefined) return undefined;
  const operator = expression.operator;
  if (operator === '&&' || operator === '||' || operator === '??') {
    if (operator === '??') return left ?? right;
    if (typeof left !== 'boolean' || typeof right !== 'boolean') return undefined;
    return operator === '&&' ? left && right : left || right;
  }
  if (operator === '===' || operator === '!==') {
    const equal = typeof left === typeof right && left === right;
    return operator === '===' ? equal : !equal;
  }
  if (typeof left === 'number' && typeof right === 'number') {
    switch (operator) {
      case '<': return left < right;
      case '>': return left > right;
      case '<=': return left <= right;
      case '>=': return left >= right;
      default: {
        let result: number;
        switch (operator) {
          case '+': result = left + right; break;
          case '-': result = left - right; break;
          case '*': result = left * right; break;
          case '/': if (right === 0) return undefined; result = left / right; break;
          case '%': if (right === 0) return undefined; result = left % right; break;
          case '**': result = left ** right; break;
          default: return undefined;
        }
        return Number.isFinite(result) ? result : undefined;
      }
    }
  }
  if (operator === '+' && typeof left === 'string' && typeof right === 'string') return left + right;
  return undefined;
}

function staticProperty(element: UiElement, name: string): string | undefined {
  const property = element.properties.find((item) => item.name === name);
  if (!property) return undefined;
  if (property.value.kind === 'static') return property.value.value;
  const value = evaluateStaticExpression(property.value.expression);
  return value === undefined || value === null ? undefined : String(value);
}

function emitCommonProperties(element: UiElement, id: string, lines: string[], report: (message: string) => void): void {
  for (const name of margins) {
    const value = staticProperty(element, name);
    if (value === undefined) continue;
    if (!/^[0-9]+$/.test(value)) {
      report(`${element.component} ${name} must be a non-negative integer; received "${value}".`);
      continue;
    }
    const setter = name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    lines.push(`gtk_widget_set_${setter}(${id}, ${value});`);
  }

  for (const name of ['halign', 'valign'] as const) {
    const value = staticProperty(element, name);
    if (value === undefined) continue;
    if (!(alignments as readonly string[]).includes(value)) {
      report(`${element.component} ${name} must be one of: ${alignments.join(', ')}; received "${value}".`);
      continue;
    }
    const alignmentsByValue = { fill: 0, start: 1, end: 2, center: 3, baseline: 4 } as const;
    lines.push(`gtk_widget_set_${name}(${id}, ${alignmentsByValue[value as keyof typeof alignmentsByValue]});`);
  }

  const visible = staticProperty(element, 'visible');
  if (visible !== undefined) {
    if (!['true', 'false'].includes(visible)) {
      report(`${element.component} visible must be "true" or "false"; received "${visible}".`);
    } else {
      lines.push(`gtk_widget_set_visible(${id}, ${visible === 'true' ? 1 : 0});`);
    }
  }
}

/** Emit a small, deliberately static GTK4 Rust application from UI IR. */
export function emitGtkRust(nodes: readonly UiNode[], options: GtkRustOptions = {}): GtkRustResult {
  const diagnostics: string[] = [];
  const lines: string[] = [];
  let nextId = 0;
  const callbackBindings = new Map<string, string>();
  const report = (message: string): void => { diagnostics.push(message); };
  const commonProperties = [...margins, 'halign', 'valign', 'visible'];

  function emitElement(element: UiElement, parent?: { id: string; component: string }, position?: { row: number; column: number; rowSpan: number; columnSpan: number }): string | undefined {
    if (!(GTK_NATIVE_ELEMENTS as readonly string[]).includes(element.component)) {
      report(`Unsupported GTK element "${element.component}".`);
      return undefined;
    }
    if (element.references.length) {
      report(`${element.component} references are not supported by the static Rust backend.`);
    }
    for (const property of element.properties) {
      if (property.value.kind === 'binding' && staticProperty(element, property.name) === undefined) {
        report(`Property binding "${property.name}" is not a compile-time constant supported by the static Rust backend.`);
      }
    }

    const id = `widget_${nextId++}`;
    const placementProperties = parent?.component === 'GtkGrid' ? ['row', 'column', 'rowSpan', 'columnSpan'] : [];
    const label = staticProperty(element, 'label');
    const text = staticProperty(element, 'text');
    if (element.component === 'GtkScrolledWindow') {
      lines.push(`let ${id} = gtk_scrolled_window_new();`);
      const policies = ['never', 'automatic', 'always', 'external'];
      const scrollbarPolicies = (['hscrollbarPolicy', 'vscrollbarPolicy'] as const).map((name) => {
        const value = staticProperty(element, name) ?? 'automatic';
        if (!policies.includes(value)) {
          report(`GtkScrolledWindow ${name} must be one of: ${policies.join(', ')}; received "${value}".`);
        }
        const values = { never: 0, always: 1, external: 2, automatic: 3 } as const;
        return String(values[value as keyof typeof values] ?? values.automatic);
      });
      lines.push(`gtk_scrolled_window_set_policy(${id}, ${scrollbarPolicies[0]}, ${scrollbarPolicies[1]});`);
      for (const name of ['minContentWidth', 'minContentHeight'] as const) {
        const value = staticProperty(element, name);
        if (value === undefined) continue;
        if (!/^[0-9]+$/.test(value)) {
          report(`GtkScrolledWindow ${name} must be a non-negative integer; received "${value}".`);
        } else {
          lines.push(`gtk_scrolled_window_set_${name === 'minContentWidth' ? 'min_content_width' : 'min_content_height'}(${id}, ${value});`);
        }
      }
      for (const property of element.properties) {
        if (!['hscrollbarPolicy', 'vscrollbarPolicy', 'minContentWidth', 'minContentHeight', ...commonProperties].includes(property.name)) {
          report(`Unsupported GtkScrolledWindow property "${property.name}".`);
        }
      }
      if (element.children.filter((child) => child.kind === 'element').length > 1) {
        report('GtkScrolledWindow accepts exactly one child widget.');
      }
    } else if (element.component === 'GtkGrid') {
      for (const property of element.properties) {
        if (!commonProperties.includes(property.name)) report(`Unsupported GtkGrid property "${property.name}".`);
      }
      lines.push(`let ${id} = gtk_grid_new();`);
    } else if (element.component === 'GtkBox') {
      const orientation = staticProperty(element, 'orientation') ?? 'horizontal';
      const spacing = staticProperty(element, 'spacing') ?? '0';
      if (!['horizontal', 'vertical'].includes(orientation)) report(`Invalid GtkBox orientation "${orientation}".`);
      if (!/^-?[0-9]+$/.test(spacing)) report(`GtkBox spacing must be an integer; received "${spacing}".`);
      for (const property of element.properties) {
        if (!['orientation', 'spacing', ...commonProperties, ...placementProperties].includes(property.name)) {
          report(`Unsupported GtkBox property "${property.name}".`);
        }
      }
      lines.push(`let ${id} = gtk_box_new(${orientation === 'vertical' ? 1 : 0}, ${/^-?[0-9]+$/.test(spacing) ? spacing : '0'});`);
    } else if (element.component === 'GtkLabel') {
      for (const property of element.properties) {
        if (property.name !== 'label' && ![...commonProperties, ...placementProperties].includes(property.name)) report(`Unsupported GtkLabel property "${property.name}".`);
      }
      const childText = element.children.filter((node) => node.kind === 'text')
        .flatMap((node) => node.parts)
        .map((part) => part.kind === 'text' ? part.value : '');
      const hasExpression = element.children.some((node) => node.kind === 'text'
        && node.parts.some((part) => part.kind === 'expression'));
      if (hasExpression) report('GtkLabel interpolation is not supported by the static Rust backend.');
      if (element.children.some((node) => node.kind !== 'text')) report('GtkLabel element children are not supported by the static Rust backend.');
      const content = childText.join('');
      if (label !== undefined && content.trim()) report('GtkLabel cannot combine a label property with child text.');
      lines.push(`let ${id} = gtk_label_new(${rustCString(label ?? content)});`);
    } else if (element.component === 'GtkButton' || element.component === 'GtkCheckButton') {
      for (const property of element.properties) {
        if (property.name !== 'label' && !(element.component === 'GtkCheckButton' && property.name === 'active') && ![...commonProperties, ...placementProperties].includes(property.name)) report(`Unsupported ${element.component} property "${property.name}".`);
      }
      if (element.children.length) report(`${element.component} child nodes are not supported; use its static label property.`);
      const constructor = element.component === 'GtkButton' ? 'gtk_button_new_with_label' : 'gtk_check_button_new_with_label';
      lines.push(`let ${id} = ${constructor}(${rustCString(label ?? '')});`);
      if (element.component === 'GtkCheckButton') {
        const active = staticProperty(element, 'active');
        if (active !== undefined) {
          if (!booleanValues.includes(active)) report(`GtkCheckButton active must be "true" or "false"; received "${active}".`);
          else lines.push(`gtk_check_button_set_active(${id}, ${active === 'true' ? 1 : 0});`);
        }
      }
    } else if (element.component === 'GtkEntry') {
      for (const property of element.properties) {
        if (!['text', 'placeholderText', 'editable', 'visibility'].includes(property.name) && ![...commonProperties, ...placementProperties].includes(property.name)) report(`Unsupported GtkEntry property "${property.name}".`);
      }
      if (element.children.length) report('GtkEntry child nodes are not supported.');
      lines.push(`let ${id} = gtk_entry_new();`);
      if (text !== undefined) lines.push(`gtk_editable_set_text(${id}, ${rustCString(text)});`);
      const placeholder = staticProperty(element, 'placeholderText');
      if (placeholder !== undefined) lines.push(`gtk_entry_set_placeholder_text(${id}, ${rustCString(placeholder)});`);
      for (const name of ['editable', 'visibility'] as const) {
        const value = staticProperty(element, name);
        if (value === undefined) continue;
        if (!booleanValues.includes(value)) report(`GtkEntry ${name} must be "true" or "false"; received "${value}".`);
        else if (name === 'editable') lines.push(`gtk_editable_set_editable(${id}, ${value === 'true' ? 1 : 0});`);
        else lines.push(`gtk_entry_set_visibility(${id}, ${value === 'true' ? 1 : 0});`);
      }
    } else {
      const orientation = staticProperty(element, 'orientation') ?? 'horizontal';
      if (!['horizontal', 'vertical'].includes(orientation)) {
        report(`GtkSeparator orientation must be "horizontal" or "vertical"; received "${orientation}".`);
      }
      for (const property of element.properties) {
        if (property.name !== 'orientation' && ![...commonProperties, ...placementProperties].includes(property.name)) {
          report(`Unsupported GtkSeparator property "${property.name}".`);
        }
      }
      if (element.children.length) report('GtkSeparator child nodes are not supported.');
      lines.push(`let ${id} = gtk_separator_new(${orientation === 'vertical' ? 1 : 0});`);
    }

    for (const event of element.events) {
      if (element.component !== 'GtkButton' || event.name !== 'clicked'
        || event.handler.kind !== 'call' || event.handler.optional
        || event.handler.arguments.length !== 0 || event.handler.callee.kind !== 'member'
        || event.handler.callee.optional || event.handler.callee.computed
        || event.handler.callee.object.kind !== 'identifier'
        || event.handler.callee.object.name !== 'this'
        || typeof event.handler.callee.property !== 'string') {
        report(`${element.component} event "${event.name}" requires a zero-argument this.method() handler on GtkButton.`);
        continue;
      }
      const method = event.handler.callee.property;
      const symbol = options.callbacks?.[method];
      if (!symbol || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(symbol)) {
        report(`GtkButton event handler "${method}" requires a valid native callback symbol in GtkRustOptions.callbacks.`);
        continue;
      }
      let binding = callbackBindings.get(symbol);
      if (!binding) {
        binding = `gef_callback_${callbackBindings.size}`;
        callbackBindings.set(symbol, binding);
      }
      lines.push(`g_signal_connect_data(${id}, ${rustCString('clicked')}, ${binding} as *const () as *const c_void, std::ptr::null_mut(), std::ptr::null(), 0);`);
    }

    emitCommonProperties(element, id, lines, report);
    if (parent) {
      if (parent.component === 'GtkGrid' && position) {
        lines.push(`gtk_grid_attach(${parent.id}, ${id}, ${position.column}, ${position.row}, ${position.columnSpan}, ${position.rowSpan});`);
      } else if (parent.component === 'GtkBox') {
        lines.push(`gtk_box_append(${parent.id}, ${id});`);
      } else if (parent.component === 'GtkScrolledWindow') {
        lines.push(`gtk_scrolled_window_set_child(${parent.id}, ${id});`);
      } else {
        report(`${parent.component} cannot contain child widgets.`);
      }
    }
    if (element.component === 'GtkBox' || element.component === 'GtkGrid' || element.component === 'GtkScrolledWindow') {
      let childIndex = 0;
      for (const child of element.children) {
        if (child.kind === 'element') {
          if (element.component === 'GtkGrid') {
            const readCoordinate = (name: string, fallback: number, minimum: number): number => {
              const value = staticProperty(child, name);
              if (value === undefined) return fallback;
              if (!/^[0-9]+$/.test(value) || Number(value) < minimum) {
                report(`GtkGrid child ${name} must be an integer greater than or equal to ${minimum}; received "${value}".`);
                return fallback;
              }
              return Number(value);
            };
            const childPosition = {
              row: readCoordinate('row', 0, 0),
              column: readCoordinate('column', childIndex, 0),
              rowSpan: readCoordinate('rowSpan', 1, 1),
              columnSpan: readCoordinate('columnSpan', 1, 1),
            };
            emitElement(child, { id, component: element.component }, childPosition);
          } else {
            emitElement(child, { id, component: element.component });
          }
          childIndex++;
        }
        else if (child.kind !== 'text' || child.parts.some((part) => part.kind !== 'text' || part.value.trim())) {
          report(`GtkBox child node "${child.kind}" is not supported by the static Rust backend.`);
        }
      }
    }
    return id;
  }

  const roots = nodes.filter((node) => node.kind !== 'text'
    || node.parts.some((part) => part.kind !== 'text' || part.value.trim()));
  if (roots.length !== 1 || roots[0]?.kind !== 'element') {
    report('The GTK Rust backend requires exactly one root element.');
  } else {
    const root = emitElement(roots[0]);
    if (root) lines.push(`gtk_window_set_child(window, ${root});`);
  }

  const declarations = [
    'use std::os::raw::{c_char, c_int, c_ulong, c_void};',
    '',
    'extern "C" {',
    '  fn gtk_application_new(application_id: *const c_char, flags: c_int) -> *mut c_void;',
    '  fn gtk_application_window_new(application: *mut c_void) -> *mut c_void;',
    '  fn gtk_window_set_child(window: *mut c_void, child: *mut c_void);',
    '  fn gtk_window_present(window: *mut c_void);',
    '  fn gtk_box_new(orientation: c_int, spacing: c_int) -> *mut c_void;',
    '  fn gtk_box_append(box_: *mut c_void, child: *mut c_void);',
    '  fn gtk_grid_new() -> *mut c_void;',
    '  fn gtk_grid_attach(grid: *mut c_void, child: *mut c_void, column: c_int, row: c_int, width: c_int, height: c_int);',
    '  fn gtk_scrolled_window_new() -> *mut c_void;',
    '  fn gtk_scrolled_window_set_policy(window: *mut c_void, horizontal: c_int, vertical: c_int);',
    '  fn gtk_scrolled_window_set_min_content_width(window: *mut c_void, width: c_int);',
    '  fn gtk_scrolled_window_set_min_content_height(window: *mut c_void, height: c_int);',
    '  fn gtk_scrolled_window_set_child(window: *mut c_void, child: *mut c_void);',
    '  fn gtk_label_new(text: *const c_char) -> *mut c_void;',
    '  fn gtk_button_new_with_label(label: *const c_char) -> *mut c_void;',
    '  fn gtk_check_button_new_with_label(label: *const c_char) -> *mut c_void;',
    '  fn gtk_check_button_set_active(button: *mut c_void, active: c_int);',
    '  fn gtk_entry_new() -> *mut c_void;',
    '  fn gtk_editable_set_text(editable: *mut c_void, text: *const c_char);',
    '  fn gtk_entry_set_placeholder_text(entry: *mut c_void, text: *const c_char);',
    '  fn gtk_editable_set_editable(editable: *mut c_void, editable: c_int);',
    '  fn gtk_entry_set_visibility(entry: *mut c_void, visible: c_int);',
    '  fn gtk_separator_new(orientation: c_int) -> *mut c_void;',
    '  fn gtk_widget_set_margin_top(widget: *mut c_void, margin: c_int);',
    '  fn gtk_widget_set_margin_bottom(widget: *mut c_void, margin: c_int);',
    '  fn gtk_widget_set_margin_start(widget: *mut c_void, margin: c_int);',
    '  fn gtk_widget_set_margin_end(widget: *mut c_void, margin: c_int);',
    '  fn gtk_widget_set_halign(widget: *mut c_void, alignment: c_int);',
    '  fn gtk_widget_set_valign(widget: *mut c_void, alignment: c_int);',
    '  fn gtk_widget_set_visible(widget: *mut c_void, visible: c_int);',
    '  fn g_signal_connect_data(instance: *mut c_void, signal: *const c_char, handler: *const c_void, data: *mut c_void, destroy_data: *const c_void, flags: c_int) -> c_ulong;',
    '  fn g_application_run(application: *mut c_void, argc: c_int, argv: *mut *mut c_char) -> c_int;',
    '  fn g_object_unref(object: *mut c_void);',
    ...[...callbackBindings.entries()].map(([symbol, binding]) => `  #[link_name = "${symbol}"] fn ${binding}(button: *mut c_void, user_data: *mut c_void);`),
    '}',
  ];
  const source = [
    ...declarations,
    '',
    'extern "C" fn activate(app: *mut c_void, _user_data: *mut c_void) {',
    '  unsafe {',
    '    let window = gtk_application_window_new(app);',
    ...lines.map((line) => `    ${line}`),
    '    gtk_window_present(window);',
    '  }',
    '}',
    '',
    'fn main() {',
    '  let status = unsafe {',
    `    let app = gtk_application_new(${rustCString('org.gef.generated')}, 0);`,
    `    g_signal_connect_data(app, ${rustCString('activate')}, activate as *const () as *const c_void, std::ptr::null_mut(), std::ptr::null(), 0);`,
    '    let status = g_application_run(app, 0, std::ptr::null_mut());',
    '    g_object_unref(app);',
    '    status',
    '  };',
    '  std::process::exit(status);',
    '}',
    '',
  ].join('\n');

  return { success: diagnostics.length === 0, source: diagnostics.length ? '' : source, diagnostics };
}
