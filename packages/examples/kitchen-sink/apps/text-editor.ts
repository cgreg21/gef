import { signal } from '../../../runtime/src/index.js';

export interface TextFiles {
  read(path: string): string;
  /** undefined means create a new file; otherwise replace only this saved version. */
  write(path: string, contents: string, previous: string | undefined): void;
}

export class TextEditorApp {
  readonly path = signal('');
  readonly openedPath = signal('');
  readonly text = signal('Welcome to the GEF text editor.\nOpen a UTF-8 file or edit this sample and save it to a new path.\n');
  readonly status = signal('');
  private readonly savedText = signal(this.text.get());

  constructor(private readonly files: TextFiles) {}

  get dirty(): boolean { return this.text.get() !== this.savedText.get(); }
  get summary(): string {
    const text = this.text.get();
    return `${text.length} characters / ${text.split('\n').length} lines`;
  }

  open(): boolean {
    if (!this.canLeave()) return false;
    const path = this.target();
    if (!path) return false;
    try {
      const contents = this.files.read(path);
      this.load(path, contents);
      this.status.set('File opened.');
      return true;
    } catch (error) {
      this.status.set(`Could not open file: ${String(error)}`);
      return false;
    }
  }

  save(): boolean {
    const path = this.target();
    if (!path) return false;
    try {
      this.files.write(path, this.text.get(), path === this.openedPath.get() ? this.savedText.get() : undefined);
      this.load(path, this.text.get());
      this.status.set('File saved.');
      return true;
    } catch (error) {
      this.status.set(`Could not save file: ${String(error)}. Your text is still in the editor.`);
      return false;
    }
  }

  create(): void {
    if (this.canLeave()) { this.load('', ''); this.path.set(''); this.status.set('New document.'); }
  }

  discard(): void {
    this.text.set(this.savedText.get());
    this.status.set('Restored the last opened or saved text.');
  }

  private load(path: string, contents: string): void {
    this.openedPath.set(path);
    this.savedText.set(contents);
    this.text.set(contents);
  }

  private target(): string | undefined {
    const path = this.path.get().trim();
    if (!path) { this.status.set('Enter a file path first.'); return undefined; }
    return path;
  }

  private canLeave(): boolean {
    if (!this.dirty) return true;
    this.status.set('Save or discard your changes before opening another document.');
    return false;
  }
}
