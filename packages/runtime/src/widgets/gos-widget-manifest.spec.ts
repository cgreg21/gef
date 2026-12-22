import { describe, expect, it } from 'vitest';
import { gosWidgetAssetPathError, validateGosWidgetManifest } from './gos-widget-manifest.js';

const valid = {
  apiVersion: 1,
  id: 'my-clock',
  name: 'My clock',
  description: 'Clock built with GEF',
  entry: 'widget.js',
  preview: 'preview.svg',
  css: 'widget.css',
  targets: ['desktop', 'dock'],
  size: { columns: 7, rows: 4 },
  minimum: { width: 120, height: 96 },
  configuration: [
    { key: 'format', title: 'Format', type: 'select', choices: ['24 h', '12 h'], default: '24 h' },
    { key: 'show-date', title: 'Date', type: 'switch', default: true },
    { key: 'font-size', title: 'Size', type: 'number', min: 8, max: 24, step: 1, default: 12 },
    { key: 'title', title: 'Title', type: 'text', default: 'Hi' },
    { key: 'color', title: 'Color', type: 'color', default: '#f5f6f8' },
    { key: 'family', title: 'Font', type: 'font', default: '' },
  ],
};

describe('validateGosWidgetManifest', () => {
  it('accepts the g-os JavaScript widget format', () => {
    expect(validateGosWidgetManifest(valid)).toEqual([]);
    expect(validateGosWidgetManifest({ ...valid, configuration: undefined, size: undefined, minimum: undefined, css: undefined })).toEqual([]);
  });

  it('reports every invalid top-level field', () => {
    const errors = validateGosWidgetManifest({
      apiVersion: 2, id: 'My_Widget', name: ' ', entry: 'main.js', language: 'simple', preview: '../preview.png',
      css: '/abs.css', icon: 'bad icon', targets: ['panel'], size: { columns: 0, rows: 4 }, minimum: { width: 400, height: 10 },
    });
    expect(errors).toEqual([
      'apiVersion must be 1.',
      'id must start with a lowercase letter, then use up to 63 lowercase letters, digits or dashes.',
      'name must be a non-empty string.',
      'language must be omitted: GEF builds JavaScript widgets.',
      'entry must be "widget.js".',
      expect.stringContaining('preview: invalid package path'),
      expect.stringContaining('css: invalid package path'),
      'icon must be a themed icon name.',
      'targets must list "desktop", "dock", "topbar" or several of them.',
      'size.columns and size.rows must be integers from 1 to 40.',
      'minimum.width and minimum.height must be integers from 1 to 320 pixels.',
    ]);
    expect(validateGosWidgetManifest([])).toEqual(['widget.json must contain a JSON object.']);
    expect(validateGosWidgetManifest({ ...valid, preview: undefined })).toEqual(['preview is required for JavaScript widgets.']);
    expect(validateGosWidgetManifest({ ...valid, targets: ['dock', 'dock'] })).toEqual(['targets must not repeat a surface.']);
  });

  it('validates configuration fields like the g-os manager', () => {
    const errors = validateGosWidgetManifest({
      ...valid,
      configuration: [
        { key: 'shadow', title: 'Shadow', type: 'switch' },
        { key: 'mode', title: 'Mode', type: 'select', choices: [] },
        { key: 'mode', title: 'Again', type: 'text' },
        { key: 'level', title: 'Level', type: 'number', min: 5, max: 1 },
        { key: 'size', title: 'Size', type: 'number', min: 1, max: 5, default: 9 },
        { key: 'tint', title: 'Tint', type: 'color', default: 'red' },
        { key: 'Bad', title: 3, type: 'date' },
        'nope',
      ],
    });
    expect(errors).toEqual([
      'configuration[0].key "shadow" is reserved by g-os.',
      'configuration[1].choices must be a non-empty list of strings.',
      'configuration[2].key "mode" is duplicated.',
      'configuration[3] needs finite min and max with min <= max.',
      'configuration[4].default must be a number between min and max.',
      'configuration[5].default must be a #rrggbb or #rrggbbaa color.',
      'configuration[6].key must start with a lowercase letter and use lowercase letters, digits or dashes.',
      'configuration[6].title must be a string.',
      'configuration[6].type must be switch, number, text, font, select or color.',
      'configuration[7] must be an object.',
    ]);
    const many = Array.from({ length: 129 }, (_, index) => ({ key: `k${index}`, title: 'x', type: 'text' }));
    expect(validateGosWidgetManifest({ ...valid, configuration: many })).toContain('configuration accepts at most 128 fields.');
  });

  it('accepts only safe relative package paths', () => {
    expect(gosWidgetAssetPathError('assets/icon.svg')).toBeUndefined();
    for (const path of ['', '/x', 'a\\b', 'a//b', './a', 'a/../b', 3]) expect(gosWidgetAssetPathError(path)).toBeDefined();
  });
});
