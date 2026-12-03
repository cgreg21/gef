import { describe, expect, it } from 'vitest';
import { getComponentMetadata } from '../../../../shared/src/components/metadata.js';
import { Injector } from '../../../../runtime/src/di/injector.js';
import type { GtplRenderRuntime } from '../../../../runtime/src/rendering/gtpl-runtime.js';
import type { StActor } from '../../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import type { GtkActor } from '../../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { createStUiRegistry } from '../../platform/gnome-shell.js';
import { createGtkUiRegistry } from '../../platform/gtk.js';
import { GefHeading } from './heading.component.js';

function createRuntime<Node>() {
  const calls: Array<{ name: string; attributes: Readonly<Record<string, unknown>> }> = [];
  const element = (name: string, attributes: Readonly<Record<string, unknown>>) => {
    calls.push({ name, attributes });
    return {} as Node;
  };
  const bind = <T>(get: () => T) => ({ kind: 'binding' as const, get });
  return { runtime: { element, bind } as unknown as GtplRenderRuntime<Node>, calls };
}

describe('GefHeading', () => {
  it('declares text and level inputs', () => {
    expect(getComponentMetadata(GefHeading)).toMatchObject({
      selector: 'GefHeading',
      inputs: ['text', 'level'],
      outputs: [],
    });
  });

  it.each([
    ['GNOME Shell', createStUiRegistry, 'StLabel', 'title'],
    ['GTK4', createGtkUiRegistry, 'GtkLabel', 'title-1'],
  ])('renders a native heading on %s', (_platform, createRegistry, nativeName, expectedClass) => {
    const definition = createRegistry().match('GefHeading', {});
    expect(definition).toBeDefined();
    const heading = definition!.create(new Injector()) as GefHeading;
    heading.text = 'Preferences';
    heading.level = 1;
    const { runtime, calls } = createRuntime<StActor | GtkActor>();
    definition!.render(heading, runtime as never);

    expect(calls[0]?.name).toBe(nativeName);
    expect((calls[0]!.attributes.text ?? calls[0]!.attributes.label) as { get(): string }).toBeDefined();
    const classValue = calls[0]!.attributes.class as { get(): string };
    expect(classValue.get()).toBe(expectedClass);
  });

  it('rejects levels outside one through six', () => {
    const heading = new GefHeading();
    expect(() => { heading.level = 7; }).toThrow('GefHeading level must be an integer from 1 to 6.');
  });
});
