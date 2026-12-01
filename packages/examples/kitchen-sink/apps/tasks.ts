import { signal } from '../../../runtime/src/index.js';

export interface Task {
  readonly id: number;
  readonly title: string;
  readonly completed: boolean;
}

export type TaskFilter = 'all' | 'active' | 'completed';

export class TasksApp {
  readonly tasks = signal<readonly Task[]>([
    { id: 1, title: 'Explore the GEF components', completed: true },
    { id: 2, title: 'Build a native application', completed: false },
  ]);
  readonly draft = signal('');
  readonly filter = signal<TaskFilter>('all');
  readonly editingId = signal<number | null>(null);
  readonly editDraft = signal('');
  readonly error = signal('');
  private nextId = 3;

  get visibleTasks(): readonly Task[] {
    const filter = this.filter.get();
    return this.tasks.get().filter((task) => filter === 'all'
      || (filter === 'completed' ? task.completed : !task.completed));
  }

  get summary(): string {
    const tasks = this.tasks.get();
    return `${tasks.filter((task) => !task.completed).length} active / ${tasks.length} tasks`;
  }

  add(): void {
    const title = this.draft.get().trim();
    if (!title) { this.error.set('Enter a task title.'); return; }
    this.tasks.update((tasks) => [...tasks, { id: this.nextId++, title, completed: false }]);
    this.draft.set('');
    this.error.set('');
  }

  toggle(id: number, completed: boolean): void {
    this.tasks.update((tasks) => tasks.map((task) => task.id === id ? { ...task, completed } : task));
  }

  edit(id: number): void {
    const task = this.tasks.get().find((task) => task.id === id);
    if (!task) return;
    this.editDraft.set(task.title);
    this.editingId.set(id);
    this.error.set('');
  }

  saveEdit(): void {
    const title = this.editDraft.get().trim();
    if (!title) { this.error.set('A task title cannot be empty.'); return; }
    const id = this.editingId.get();
    this.tasks.update((tasks) => tasks.map((task) => task.id === id ? { ...task, title } : task));
    this.cancelEdit();
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.editDraft.set('');
    this.error.set('');
  }

  remove(id: number): void {
    this.tasks.update((tasks) => tasks.filter((task) => task.id !== id));
    if (this.editingId.get() === id) this.cancelEdit();
  }
}
