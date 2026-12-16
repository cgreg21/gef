import { describe, expect, it, vi } from 'vitest';
import { ResourceScope } from '../resources/resource-scope.js';
import { presentAdwAlertDialog } from './adw-dialog.js';

class FakeAlertDialog {
  static last: FakeAlertDialog | undefined;
  readonly responses: Array<[string, string]> = [];
  readonly appearances = new Map<string, unknown>();
  readonly disabled: string[] = [];
  closeResponse: string | undefined;
  defaultResponse: string | null | undefined;
  extraChild: unknown;
  presentedOn: unknown;
  handler: ((dialog: unknown, response: unknown) => void) | undefined;
  readonly disconnect = vi.fn(() => { this.handler = undefined; });
  readonly force_close = vi.fn();

  constructor(readonly properties: Record<string, unknown>) { FakeAlertDialog.last = this; }
  add_response(id: string, label: string) { this.responses.push([id, label]); }
  set_response_appearance(id: string, appearance: unknown) { this.appearances.set(id, appearance); }
  set_response_enabled(id: string, enabled: boolean) { if (!enabled) this.disabled.push(id); }
  set_default_response(id: string | null) { this.defaultResponse = id; }
  set_close_response(id: string) { this.closeResponse = id; }
  set_extra_child(child: unknown) { this.extraChild = child; }
  connect(_signal: string, callback: (dialog: unknown, response: unknown) => void) { this.handler = callback; return 4; }
  present(parent: unknown) { this.presentedOn = parent; }
  respond(id: string) { this.handler?.(this, id); }
}

const Adw = {
  AlertDialog: FakeAlertDialog,
  ResponseAppearance: { DEFAULT: 0, SUGGESTED: 1, DESTRUCTIVE: 2 },
};

describe('presentAdwAlertDialog', () => {
  it('builds the native dialog and resolves with the chosen response', async () => {
    const window = {};
    const entry = {};
    const result = presentAdwAlertDialog(Adw, window, {
      heading: 'Delete the folder?',
      body: 'Its apps go back to the Dock.',
      responses: [
        { id: 'cancel', label: 'Cancel' },
        { id: 'delete', label: 'Delete', appearance: 'destructive' },
        { id: 'later', label: 'Later', enabled: false },
      ],
      defaultResponse: 'delete',
      extraChild: entry,
    });
    const dialog = FakeAlertDialog.last!;
    expect(dialog.properties).toEqual({ heading: 'Delete the folder?', body: 'Its apps go back to the Dock.' });
    expect(dialog.responses).toEqual([['cancel', 'Cancel'], ['delete', 'Delete'], ['later', 'Later']]);
    expect(dialog.appearances.get('delete')).toBe(2);
    expect(dialog.disabled).toEqual(['later']);
    expect(dialog.closeResponse).toBe('cancel');
    expect(dialog.defaultResponse).toBe('delete');
    expect(dialog.extraChild).toBe(entry);
    expect(dialog.presentedOn).toBe(window);

    dialog.respond('delete');
    await expect(result).resolves.toBe('delete');
    expect(dialog.disconnect).toHaveBeenCalledWith(4);
  });

  it('closes the dialog and resolves with the close response when its scope is disposed', async () => {
    const scope = new ResourceScope();
    const result = presentAdwAlertDialog(Adw, null, {
      heading: 'Reset?',
      responses: [{ id: 'keep', label: 'Keep' }, { id: 'reset', label: 'Reset' }],
      closeResponse: 'keep',
    }, scope);
    const dialog = FakeAlertDialog.last!;
    scope.dispose();
    await expect(result).resolves.toBe('keep');
    expect(dialog.force_close).toHaveBeenCalledOnce();
    dialog.respond('reset');
    await expect(result).resolves.toBe('keep');
  });

  it('validates response ids before creating the dialog', () => {
    FakeAlertDialog.last = undefined;
    expect(() => presentAdwAlertDialog(Adw, null, { heading: 'x', responses: [] })).toThrow('at least one response');
    expect(() => presentAdwAlertDialog(Adw, null, { heading: 'x', responses: [{ id: 'Bad id', label: 'x' }] })).toThrow('Invalid');
    expect(() => presentAdwAlertDialog(Adw, null, { heading: 'x', responses: [{ id: 'ok', label: 'x' }, { id: 'ok', label: 'y' }] })).toThrow('Duplicate');
    expect(() => presentAdwAlertDialog(Adw, null, { heading: 'x', responses: [{ id: 'ok', label: 'x' }], defaultResponse: 'no' })).toThrow('Unknown');
    expect(FakeAlertDialog.last).toBeUndefined();
  });
});
