import { describe, expect, it } from 'vitest';
import { compileGtplToUiIr } from '../../ir/ui.js';
import { emitGtkRust } from './emit.js';

describe('GTK4 Rust backend', () => {
  it('emits a static GTK application from supported UI IR', () => {
    const ir = compileGtplToUiIr('<GtkBox orientation="vertical" spacing="8"><GtkLabel label="Hello" /><GtkButton label="Save" /></GtkBox>');
    expect(ir.success).toBe(true);
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_application_window_new(app)');
    expect(result.source).toContain('gtk_box_new(1, 8)');
    expect(result.source).toContain('gtk_label_new(b"Hello\\x00".as_ptr() as *const c_char)');
    expect(result.source).toContain('gtk_button_new_with_label(b"Save\\x00".as_ptr() as *const c_char)');
    expect(result.source).toContain('gtk_box_append(widget_0, widget_1)');
  });

  it('escapes UTF-8 GTK strings into valid Rust byte literals', () => {
    const ir = compileGtplToUiIr('<GtkLabel>caf\u00e9 "GTK"</GtkLabel>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_label_new(b"caf\\xc3\\xa9 \\"GTK\\"\\x00".as_ptr() as *const c_char)');
  });

  it('emits GtkGrid children with validated cell positions and spans', () => {
    const ir = compileGtplToUiIr('<GtkGrid><GtkLabel label="Name" row="0" column="0" /><GtkEntry text="Ada" row="0" column="1" columnSpan="2" /><GtkButton label="Save" row="1" column="0" rowSpan="2" /></GtkGrid>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('let widget_0 = gtk_grid_new();');
    expect(result.source).toContain('gtk_grid_attach(widget_0, widget_1, 0, 0, 1, 1);');
    expect(result.source).toContain('gtk_grid_attach(widget_0, widget_2, 1, 0, 2, 1);');
    expect(result.source).toContain('gtk_grid_attach(widget_0, widget_3, 0, 1, 1, 2);');
  });

  it('rejects invalid GtkGrid child coordinates and spans', () => {
    const ir = compileGtplToUiIr('<GtkGrid><GtkLabel label="Bad" row="-1" columnSpan="0" /></GtkGrid>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('GtkGrid child row must be an integer greater than or equal to 0; received "-1".');
    expect(result.diagnostics).toContain('GtkGrid child columnSpan must be an integer greater than or equal to 1; received "0".');
  });

  it('emits GtkScrolledWindow with one child and validated scrolling properties', () => {
    const ir = compileGtplToUiIr('<GtkScrolledWindow hscrollbarPolicy="never" vscrollbarPolicy="always" minContentWidth="320" minContentHeight="200"><GtkBox><GtkLabel label="Scrollable" /></GtkBox></GtkScrolledWindow>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_scrolled_window_new()');
    expect(result.source.indexOf('let widget_0 = gtk_scrolled_window_new();')).toBeLessThan(
      result.source.indexOf('gtk_scrolled_window_set_policy(widget_0, 0, 1);'),
    );
    expect(result.source).toContain('gtk_scrolled_window_set_policy(widget_0, 0, 1);');
    expect(result.source).toContain('gtk_scrolled_window_set_min_content_width(widget_0, 320);');
    expect(result.source).toContain('gtk_scrolled_window_set_min_content_height(widget_0, 200);');
    expect(result.source).toContain('gtk_scrolled_window_set_child(widget_0, widget_1);');
  });

  it('defaults both GtkScrolledWindow scrollbar policies to automatic', () => {
    const ir = compileGtplToUiIr('<GtkScrolledWindow><GtkLabel /></GtkScrolledWindow>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_scrolled_window_set_policy(widget_0, 3, 3);');
  });

  it('rejects invalid GtkScrolledWindow policies, dimensions and multiple children', () => {
    const ir = compileGtplToUiIr('<GtkScrolledWindow hscrollbarPolicy="sometimes" minContentWidth="-1"><GtkLabel /><GtkButton /></GtkScrolledWindow>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('GtkScrolledWindow hscrollbarPolicy must be one of: never, automatic, always, external; received "sometimes".');
    expect(result.diagnostics).toContain('GtkScrolledWindow minContentWidth must be a non-negative integer; received "-1".');
    expect(result.diagnostics).toContain('GtkScrolledWindow accepts exactly one child widget.');
  });

  it('emits horizontal and vertical GtkSeparator widgets', () => {
    const ir = compileGtplToUiIr('<GtkBox><GtkSeparator /><GtkSeparator orientation="vertical" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_separator_new(0)');
    expect(result.source).toContain('gtk_separator_new(1)');
    expect(result.source).toContain('gtk_box_append(widget_0, widget_1)');
    expect(result.source).toContain('gtk_box_append(widget_0, widget_2)');
  });

  it('rejects invalid GtkSeparator properties and children', () => {
    const ir = compileGtplToUiIr('<GtkSeparator orientation="diagonal"><GtkLabel /></GtkSeparator>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('GtkSeparator orientation must be "horizontal" or "vertical"; received "diagonal".');
    expect(result.diagnostics).toContain('GtkSeparator child nodes are not supported.');
  });

  it('emits common static GTK widget properties', () => {
    const ir = compileGtplToUiIr('<GtkBox marginTop="12" halign="center" visible="false"><GtkLabel label="Hello" marginStart="4" valign="end" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_widget_set_margin_top(widget_0, 12);');
    expect(result.source).toContain('gtk_widget_set_halign(widget_0, 3);');
    expect(result.source).toContain('gtk_widget_set_visible(widget_0, 0);');
    expect(result.source).toContain('gtk_widget_set_margin_start(widget_1, 4);');
    expect(result.source).toContain('gtk_widget_set_valign(widget_1, 2);');
  });

  it('emits static GTK entry and check button widgets', () => {
    const ir = compileGtplToUiIr('<GtkBox><GtkEntry text="Ada" placeholderText="Name" editable="false" visibility="false" /><GtkCheckButton label="Enabled" active="true" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_entry_new()');
    expect(result.source).toContain('gtk_editable_set_text(widget_1, b"Ada\\x00".as_ptr() as *const c_char);');
    expect(result.source).toContain('gtk_entry_set_placeholder_text(widget_1, b"Name\\x00".as_ptr() as *const c_char);');
    expect(result.source).toContain('gtk_editable_set_editable(widget_1, 0);');
    expect(result.source).toContain('gtk_entry_set_visibility(widget_1, 0);');
    expect(result.source).toContain('gtk_check_button_new_with_label(b"Enabled\\x00".as_ptr() as *const c_char)');
    expect(result.source).toContain('gtk_check_button_set_active(widget_2, 1);');
  });

  it('connects GtkButton clicked events to explicitly mapped native callbacks', () => {
    const ir = compileGtplToUiIr('<GtkButton label="Save" (clicked)="this.save()" />');
    const result = emitGtkRust(ir.nodes, { callbacks: { save: 'gef_on_save' } });
    expect(result.success).toBe(true);
    expect(result.source).toContain('#[link_name = "gef_on_save"] fn gef_callback_0(button: *mut c_void, user_data: *mut c_void);');
    expect(result.source).toContain('g_signal_connect_data(widget_0, b"clicked\\x00".as_ptr() as *const c_char, gef_callback_0 as *const () as *const c_void');
  });

  it('rejects unsupported event handlers and invalid callback symbols', () => {
    const unsupported = emitGtkRust(compileGtplToUiIr('<GtkButton (clicked)="this.save(value)" />').nodes, { callbacks: { save: 'gef_on_save' } });
    expect(unsupported.success).toBe(false);
    expect(unsupported.diagnostics[0]).toContain('requires a zero-argument this.method() handler');
    const invalid = emitGtkRust(compileGtplToUiIr('<GtkButton (clicked)="this.save()" />').nodes, { callbacks: { save: 'gef-on-save' } });
    expect(invalid.success).toBe(false);
    expect(invalid.diagnostics[0]).toContain('requires a valid native callback symbol');
  });

  it('rejects invalid entry and check button boolean values', () => {
    const ir = compileGtplToUiIr('<GtkBox><GtkEntry editable="yes" /><GtkCheckButton active="1" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('GtkEntry editable must be "true" or "false"; received "yes".');
    expect(result.diagnostics).toContain('GtkCheckButton active must be "true" or "false"; received "1".');
  });

  it('rejects invalid common property values', () => {
    const ir = compileGtplToUiIr('<GtkLabel marginTop="-2" halign="middle" visible="yes" />');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.source).toBe('');
    expect(result.diagnostics).toContain('GtkLabel marginTop must be a non-negative integer; received "-2".');
    expect(result.diagnostics).toContain('GtkLabel halign must be one of: fill, start, end, center, baseline; received "middle".');
    expect(result.diagnostics).toContain('GtkLabel visible must be "true" or "false"; received "yes".');
  });

  it('rejects bindings and unsupported control flow instead of emitting incomplete Rust', () => {
    const ir = compileGtplToUiIr('<GtkLabel [label]="title" />');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.source).toBe('');
    expect(result.diagnostics).toContain('Property binding "label" is not a compile-time constant supported by the static Rust backend.');
  });


  it('emits literal property bindings as static GTK values', () => {
    const ir = compileGtplToUiIr('<GtkBox [spacing]="4"><GtkLabel [label]="\'Hello\'" [visible]="false" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_box_new(0, 4)');
    expect(result.source).toContain('gtk_label_new(b"Hello\\x00".as_ptr() as *const c_char)');
    expect(result.source).toContain('gtk_widget_set_visible(widget_1, 0);');
  });

  it('evaluates constant unary, binary and conditional property expressions', () => {
    const ir = compileGtplToUiIr(`<GtkBox [spacing]="2 + 3 * 4"><GtkLabel [label]="'GEF' + ' GTK'" [visible]="!(1 > 2)" /></GtkBox>`);
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(true);
    expect(result.source).toContain('gtk_box_new(0, 14)');
    expect(result.source).toContain('gtk_label_new(b"GEF GTK\\x00".as_ptr() as *const c_char)');
    expect(result.source).toContain('gtk_widget_set_visible(widget_1, 1);');
  });

  it('rejects non-finite numeric constant expressions', () => {
    const ir = compileGtplToUiIr('<GtkBox [spacing]="10 ** 10000" />');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('Property binding "spacing" is not a compile-time constant supported by the static Rust backend.');
  });

  it('rejects runtime and unsupported property expressions', () => {
    const ir = compileGtplToUiIr(`<GtkBox><GtkLabel [label]="title" /><GtkEntry [text]="null" /><GtkLabel [label]="1 + title" /></GtkBox>`);
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('Property binding "label" is not a compile-time constant supported by the static Rust backend.');
    expect(result.diagnostics).toContain('Property binding "text" is not a compile-time constant supported by the static Rust backend.');
  });
  it('rejects non-literal and null property bindings', () => {
    const ir = compileGtplToUiIr('<GtkBox><GtkLabel [label]="title" /><GtkEntry [text]="null" /></GtkBox>');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics).toContain('Property binding "label" is not a compile-time constant supported by the static Rust backend.');
    expect(result.diagnostics).toContain('Property binding "text" is not a compile-time constant supported by the static Rust backend.');
  });

  it('rejects unsupported widget names', () => {
    const ir = compileGtplToUiIr('<GtkTextView />');
    const result = emitGtkRust(ir.nodes);
    expect(result.success).toBe(false);
    expect(result.diagnostics[0]).toContain('Unsupported GTK element "GtkTextView"');
  });
});
