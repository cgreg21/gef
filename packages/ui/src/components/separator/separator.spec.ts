import { describe, expect, it } from 'vitest';
import { getComponentMetadata } from '../../../../shared/src/components/metadata.js';
import { Injector } from '../../../../runtime/src/di/injector.js';
import type { GtplRenderRuntime } from '../../../../runtime/src/rendering/gtpl-runtime.js';
import type { StActor } from '../../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import type { GtkActor } from '../../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { createStUiRegistry } from '../../platform/gnome-shell.js';
import { createGtkUiRegistry } from '../../platform/gtk.js';
import { GefSeparator } from './separator.component.js';

describe('GefSeparator', () => {
  it('declares a component without inputs or outputs', () => {
    expect(getComponentMetadata(GefSeparator)).toMatchObject({
      selector: 'GefSeparator',
      inputs: [],
      outputs: [],
    });
  });

  it.each([
    ['GNOME Shell', createStUiRegistry, 'StWidget'],
    ['GTK4', createGtkUiRegistry, 'GtkSeparator'],
  ])('renders a native horizontal separator on %s', (_platform, createRegistry, nativeName) => {
    const definition = createRegistry().match('GefSeparator', {});
    expect(definition).toBeDefined();
    const separator = definition!.create(new Injector()) as GefSeparator;
    const element = (name: string, attributes: Readonly<Record<string, unknown>>) => ({ name, attributes });
    const runtime = { element } as unknown as GtplRenderRuntime<StActor | GtkActor>;
    const rendered = definition!.render(separator, runtime as never);

    expect(rendered).toMatchObject({
      name: nativeName,
      attributes: nativeName === 'StWidget' ? { class: 'popup-separator-menu-item' } : {},
    });
  });
});
