import { describe, expect, it } from 'vitest';
import { toGioIcon } from './icons.js';

class ThemedIcon { constructor(public options: { name: string }) {} }
class FileIcon { constructor(public options: { file: unknown }) {} }
const Gio = { ThemedIcon, FileIcon, File: { new_for_uri: (uri: string) => ({ uri }) } };

describe('toGioIcon', () => {
  it('converts theme names and file URIs, keeps existing icons, and maps empty values to null', () => {
    const themed = toGioIcon(Gio, 'folder');
    expect(themed).toBeInstanceOf(ThemedIcon);
    expect(themed.options).toEqual({ name: 'folder' });

    const file = toGioIcon(Gio, 'file:///tmp/icon.png');
    expect(file).toBeInstanceOf(FileIcon);
    expect(file.options.file).toEqual({ uri: 'file:///tmp/icon.png' });

    const existing = new ThemedIcon({ name: 'x' });
    expect(toGioIcon(Gio, existing)).toBe(existing);
    expect(toGioIcon(Gio, null)).toBeNull();
    expect(toGioIcon(Gio, undefined)).toBeNull();
  });
});
