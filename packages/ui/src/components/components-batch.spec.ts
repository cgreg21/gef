import { describe, expect, it } from 'vitest';
import { Injector } from '../../../runtime/src/di/injector.js';
import { getComponentMetadata } from '../../../shared/src/components/metadata.js';
import type { GtplRenderRuntime } from '../../../runtime/src/rendering/gtpl-runtime.js';
import type { GtkActor } from '../../../runtime/src/renderers/gtk/gtk-render-host.js';
import type { StActor } from '../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import { createGtkUiRegistry } from '../platform/gtk.js';
import { createStUiRegistry } from '../platform/gnome-shell.js';
import { GefCard } from './card/card.component.js';
import { GefBadge } from './badge/badge.component.js';
import { GefAlert } from './alert/alert.component.js';
import { GefSpinner } from './spinner/spinner.component.js';
import { GefListItem } from './list-item/list-item.component.js';
import { GefTabs } from './tabs/tabs.component.js';
import { GefDialog } from './dialog/dialog.component.js';

function createRuntime<Node>() {
  const calls: Array<{ name: string; attributes: Readonly<Record<string, unknown>> }> = [];
  const element = (name: string, attributes: Readonly<Record<string, unknown>> = {}) => {
    calls.push({ name, attributes });
    return {} as Node;
  };
  const bind = <T>(get: () => T) => ({ kind: 'binding' as const, get });
  const text = (_value: unknown) => ({});
  return { runtime: { element, bind, text } as unknown as GtplRenderRuntime<Node>, calls };
}

describe('new GEF UI components', () => {
  it('declares public component metadata', () => {
    expect(getComponentMetadata(GefCard)).toMatchObject({ selector: 'GefCard', inputs: ['title', 'subtitle'], outputs: [] });
    expect(getComponentMetadata(GefBadge)).toMatchObject({ selector: 'GefBadge', inputs: ['text', 'tone'], outputs: [] });
    expect(getComponentMetadata(GefAlert)).toMatchObject({ selector: 'GefAlert', inputs: ['title', 'message', 'tone'], outputs: [] });
    expect(getComponentMetadata(GefSpinner)).toMatchObject({ selector: 'GefSpinner', inputs: ['active', 'size'], outputs: [] });
    expect(getComponentMetadata(GefListItem)).toMatchObject({ selector: 'GefListItem', inputs: ['title', 'subtitle', 'iconName', 'selected'], outputs: ['clicked', 'selectedChange'] });
    expect(getComponentMetadata(GefTabs)).toMatchObject({ selector: 'GefTabs', inputs: ['labels', 'selectedIndex'], outputs: ['selectedIndexChange'] });
    expect(getComponentMetadata(GefDialog)).toMatchObject({ selector: 'GefDialog', inputs: ['title', 'message', 'open'], outputs: ['openChange', 'confirmed', 'cancelled'] });
  });

  it('maps the components to GTK native elements', () => {
    const registry = createGtkUiRegistry();
    const cases = [
      [GefCard, 'GtkFrame'],
      [GefBadge, 'GtkLabel'],
      [GefAlert, 'GtkBox'],
      [GefSpinner, 'GtkSpinner'],
      [GefListItem, 'GtkListBoxRow'],
      [GefTabs, 'GtkNotebook'],
      [GefDialog, 'GtkDialog'],
    ] as const;
    for (const [type, nativeName] of cases) {
      const definition = registry.match(type.name, {});
      expect(definition).toBeDefined();
      const instance = definition!.create(new Injector());
      const { runtime, calls } = createRuntime<GtkActor>();
      definition!.render(instance, runtime);
      expect(calls[0]?.name).toBe(nativeName);
    }
  });

  it('maps the components to GNOME Shell native elements', () => {
    const registry = createStUiRegistry();
    const cases = [
      [GefCard, 'StBoxLayout'],
      [GefBadge, 'StLabel'],
      [GefAlert, 'StBoxLayout'],
      [GefSpinner, 'StSpinner'],
      [GefListItem, 'StButton'],
      [GefTabs, 'StBoxLayout'],
      [GefDialog, 'StModalDialog'],
    ] as const;
    for (const [type, nativeName] of cases) {
      const definition = registry.match(type.name, {});
      expect(definition).toBeDefined();
      const instance = definition!.create(new Injector());
      const { runtime, calls } = createRuntime<StActor>();
      definition!.render(instance, runtime);
      expect(calls[0]?.name).toBe(nativeName);
    }
  });

  it('validates tone and index values', () => {
    const badge = new GefBadge();
    expect(() => { (badge as unknown as { tone: string }).tone = 'critical'; }).toThrow('GefBadge tone');
    const alert = new GefAlert();
    expect(() => { (alert as unknown as { tone: string }).tone = 'critical'; }).toThrow('GefAlert tone');
    const tabs = new GefTabs();
    expect(() => { tabs.selectedIndex = -1; }).toThrow('GefTabs selectedIndex');
  });
});
