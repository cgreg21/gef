import { describe, expect, it } from 'vitest';
import { GefScrollingLabel, renderScrollingLabel } from './scrolling-label.js';

/** A render runtime that records elements and evaluates bindings at once. */
const runtime = {
  element: (name: string, attributes: Record<string, unknown>, children: unknown) => ({ name, attributes, children }),
  bind: <T>(get: () => T) => get(),
};

describe('GefScrollingLabel', () => {
  it('renders a scroll view holding a label bound to its inputs', () => {
    const instance = new GefScrollingLabel();
    instance.text = 'Titre';
    instance.styleClass = 'title';
    const attached: string[] = [];
    instance.attachLabel = (label: any) => { attached.push(label.name); };
    instance.attachScroll = (node: any) => { attached.push(node.name); };
    const view = renderScrollingLabel(instance, runtime as any) as any;
    expect(attached).toEqual(['StLabel', 'StScrollView']);
    expect(view.name).toBe('StScrollView');
    expect(view.attributes.hscrollbarPolicy).toBe(3);
    expect(view.attributes.vscrollbarPolicy).toBe(2);
    const box = view.children;
    expect(box.name).toBe('StBoxLayout');
    expect(box.children.name).toBe('StLabel');
    expect(box.children.attributes.text).toBe('Titre');
    expect(box.children.attributes.class).toBe('title');
  });

  it('hides the view with its visible input', () => {
    const instance = new GefScrollingLabel();
    instance.visible = false;
    instance.attachLabel = () => {};
    instance.attachScroll = () => {};
    const view = renderScrollingLabel(instance, runtime as any) as any;
    expect(view.attributes.visible).toBe(false);
  });
});
