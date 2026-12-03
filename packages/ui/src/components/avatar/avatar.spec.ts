import { describe, expect, it } from 'vitest';
import { getComponentMetadata } from '../../../../shared/src/components/metadata.js';
import { Injector } from '../../../../runtime/src/di/injector.js';
import type { GtplRenderRuntime } from '../../../../runtime/src/rendering/gtpl-runtime.js';
import type { StActor } from '../../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import type { GtkActor } from '../../../../runtime/src/renderers/gtk/gtk-render-host.js';
import { createStUiRegistry } from '../../platform/gnome-shell.js';
import { createGtkUiRegistry } from '../../platform/gtk.js';
import { GefAvatar } from './avatar.component.js';

function createRuntime<Node>() {
  const calls: Array<{ name: string; attributes: Readonly<Record<string, unknown>> }> = [];
  const element = (name: string, attributes: Readonly<Record<string, unknown>>) => {
    calls.push({ name, attributes });
    return {} as Node;
  };
  const bind = <T>(get: () => T) => ({ kind: 'binding' as const, get });
  return { runtime: { element, bind } as unknown as GtplRenderRuntime<Node>, calls };
}

describe('GefAvatar', () => {
  it('declares iconName and size inputs', () => {
    expect(getComponentMetadata(GefAvatar)).toMatchObject({
      selector: 'GefAvatar',
      inputs: ['iconName', 'size'],
      outputs: [],
    });
  });

  it.each([
    ['GNOME Shell', createStUiRegistry, 'StIcon', 'icon-size'],
    ['GTK4', createGtkUiRegistry, 'GtkImage', 'pixel-size'],
  ])('renders a reactive native avatar on %s', (_platform, createRegistry, nativeName, sizeProperty) => {
    const definition = createRegistry().match('GefAvatar', {});
    expect(definition).toBeDefined();
    const avatar = definition!.create(new Injector()) as GefAvatar;
    avatar.iconName = 'user-home-symbolic';
    avatar.size = 48;
    const { runtime, calls } = createRuntime<StActor | GtkActor>();
    definition!.render(avatar, runtime as never);

    expect(calls[0]?.name).toBe(nativeName);
    const attributes = calls[0]!.attributes;
    expect((attributes['icon-name'] as { get(): string }).get()).toBe('user-home-symbolic');
    expect((attributes[sizeProperty] as { get(): number }).get()).toBe(48);
  });

  it('rejects invalid icon names and sizes', () => {
    const avatar = new GefAvatar();
    expect(() => { avatar.iconName = '  '; }).toThrow('GefAvatar iconName must not be empty.');
    expect(() => { avatar.size = 0; }).toThrow('GefAvatar size must be a positive integer.');
  });
});
