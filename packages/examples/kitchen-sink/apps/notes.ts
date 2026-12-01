import { signal } from '../../../runtime/src/index.js';

export interface Note {
  readonly id: number;
  readonly title: string;
  readonly body: string;
}

export interface NoteStorage {
  read(): string | undefined;
  write(contents: string): void;
}

function decodeNotes(source: string): readonly Note[] {
  const parsed: unknown = JSON.parse(source);
  if (!Array.isArray(parsed)) throw new Error('Expected a list of notes.');
  const ids = new Set<number>();
  for (const note of parsed) {
    if (!note || typeof note !== 'object' || !Number.isSafeInteger(note.id) || note.id < 1
      || typeof note.title !== 'string' || !note.title.trim() || typeof note.body !== 'string'
      || ids.has(note.id)) throw new Error('Invalid note or duplicate identifier.');
    ids.add(note.id);
  }
  return parsed.map((note) => ({ id: note.id, title: note.title, body: note.body }));
}

export class NotesApp {
  readonly notes = signal<readonly Note[]>([]);
  readonly query = signal('');
  readonly selectedId = signal<number | null>(null);
  readonly title = signal('');
  readonly body = signal('');
  readonly status = signal('');
  private loadFailed = false;

  constructor(private readonly storage: NoteStorage) {
    try {
      const source = storage.read();
      this.notes.set(source === undefined ? [
        { id: 1, title: 'Welcome', body: 'Edit this note and choose Save to keep it on this computer.' },
        { id: 2, title: 'Ideas', body: 'Try signals, keyed lists and GEF input components.' },
      ] : decodeNotes(source));
      this.load(this.notes.get()[0]);
    } catch (error) {
      this.loadFailed = true;
      this.status.set(`Could not load notes: ${String(error)}. The existing file will not be overwritten.`);
    }
  }

  get filteredNotes(): readonly Note[] {
    const query = this.query.get().trim().toLowerCase();
    return this.notes.get().filter((note) => `${note.title}\n${note.body}`.toLowerCase().includes(query));
  }

  get dirty(): boolean {
    const note = this.notes.get().find((item) => item.id === this.selectedId.get());
    return this.title.get() !== (note?.title ?? '') || this.body.get() !== (note?.body ?? '');
  }

  select(id: number): void {
    if (id === this.selectedId.get()) return;
    if (!this.canLeave()) return;
    const note = this.notes.get().find((item) => item.id === id);
    if (note) this.load(note);
  }

  create(): void {
    if (this.canLeave()) this.load(undefined);
  }

  discard(): void {
    this.load(this.notes.get().find((note) => note.id === this.selectedId.get()));
  }

  save(): boolean {
    const title = this.title.get().trim();
    if (!title) { this.status.set('Enter a note title before saving.'); return false; }
    const id = this.selectedId.get() ?? Math.max(0, ...this.notes.get().map((note) => note.id)) + 1;
    if (!Number.isSafeInteger(id)) { this.status.set('No more note identifiers are available.'); return false; }
    const note: Note = { id, title, body: this.body.get() };
    const notes = this.selectedId.get() === null
      ? [...this.notes.get(), note]
      : this.notes.get().map((item) => item.id === id ? note : item);
    if (!this.persist(notes)) return false;
    this.notes.set(notes);
    this.load(note);
    this.status.set('Saved locally.');
    return true;
  }

  remove(): void {
    const id = this.selectedId.get();
    if (id === null) return;
    if (this.dirty) { this.status.set('Save or discard your changes before deleting this note.'); return; }
    const notes = this.notes.get().filter((note) => note.id !== id);
    if (!this.persist(notes)) return;
    this.notes.set(notes);
    this.load(notes[0]);
    this.status.set('Note deleted.');
  }

  private canLeave(): boolean {
    if (!this.dirty) return true;
    this.status.set('Save or discard your changes before selecting another note.');
    return false;
  }

  private load(note: Note | undefined): void {
    this.selectedId.set(note?.id ?? null);
    this.title.set(note?.title ?? '');
    this.body.set(note?.body ?? '');
    if (!this.loadFailed) this.status.set('');
  }

  private persist(notes: readonly Note[]): boolean {
    if (this.loadFailed) {
      this.status.set('Saving is disabled because loading failed. Repair the notes file and restart the application.');
      return false;
    }
    try {
      this.storage.write(JSON.stringify(notes, null, 2));
      return true;
    } catch (error) {
      this.status.set(`Could not save notes: ${String(error)}. Your changes are still in the editor.`);
      return false;
    }
  }
}
