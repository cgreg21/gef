import { describe, expect, it } from 'vitest';
import { configureShell } from './mount.js';
import { gioIcon } from './icons.js';

class FakeActor {}
const St = {
  Button: FakeActor, Icon: FakeActor, Widget: FakeActor, BoxLayout: FakeActor, Bin: FakeActor, Label: FakeActor,
  ScrollView: FakeActor, Entry: FakeActor, DrawingArea: FakeActor, Viewport: FakeActor,
  ThemeContext: { get_for_stage: () => ({ scale_factor: 1 }) },
};
const Clutter = { BinLayout: class {}, BoxLayout: class {} };
const GObject = { registerClass: (_options: unknown, type: unknown) => type };

class ThemedIcon { constructor(public options: { name: string }) {} }
class FileIcon { constructor(public options: { file: unknown }) {} }
const Gio = {
  ThemedIcon,
  FileIcon,
  File: { new_for_uri: (uri: string) => ({ uri }) },
};

describe('gioIcon', () => {
  it('converts icon names, file URIs and existing icons', () => {
    configureShell({ St, Clutter, GObject, PopupMenu: {}, global: { stage: {} }, Gio } as any);

    const themed = gioIcon('folder');
    expect(themed).toBeInstanceOf(ThemedIcon);
    expect(themed.options).toEqual({ name: 'folder' });

    const file = gioIcon('file:///tmp/icon.png');
    expect(file).toBeInstanceOf(FileIcon);
    expect(file.options.file).toEqual({ uri: 'file:///tmp/icon.png' });

    const existing = new ThemedIcon({ name: 'x' });
    expect(gioIcon(existing)).toBe(existing);
    expect(gioIcon(null)).toBeNull();
    expect(gioIcon(undefined)).toBeNull();
  });
});
