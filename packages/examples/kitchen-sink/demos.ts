import {
  mountGtplTemplate, signal,
  type ComponentRegistry,
  type GtplRenderFunction,
  type GtplRenderHost,
  type GtplRenderView,
  type GtkActor,
} from '../../runtime/src/index.js';
import overview from './demos/overview.js';
import actions from './demos/actions.js';
import forms from './demos/forms.js';
import preferences from './demos/preferences.js';
import layouts from './demos/layouts.js';
import tasks from './demos/tasks.js';
import notes from './demos/notes.js';
import calculator from './demos/calculator.js';
import editor from './demos/editor.js';
import recipes from './demos/recipes.js';
import { TasksApp } from './apps/tasks.js';
import { NotesApp, type NoteStorage } from './apps/notes.js';
import { CalculatorApp } from './apps/calculator.js';
import { TextEditorApp, type TextFiles } from './apps/text-editor.js';
import { RecipesApp } from './apps/recipes.js';

export interface KitchenSinkDemo {
  readonly id: string;
  readonly title: string;
  readonly sources: readonly string[];
  readonly hasUnsavedChanges?: () => boolean;
  mount(host: GtplRenderHost<GtkActor>, components: ComponentRegistry<GtkActor>): GtplRenderView<GtkActor>;
}

function demo<Context extends object>(
  id: string,
  title: string,
  render: GtplRenderFunction<Context, GtkActor>,
  context: Context,
  sources: readonly string[] = [],
): KitchenSinkDemo {
  return {
    id, title, sources: [`demos/${id}.gtpl`, ...sources],
    mount: (host, components) => mountGtplTemplate(
      context, render, host, undefined, undefined, undefined, components,
    ),
  };
}

/** Each window owns its models; navigation preserves the mounted demo state. */
export function createKitchenSinkDemos(storage: NoteStorage, files: TextFiles): readonly KitchenSinkDemo[] {
  const notesApp = new NotesApp(storage);
  const editorApp = new TextEditorApp(files);
  return [
    demo('overview', 'Overview', overview, {}),
    demo('actions', 'Actions', actions, {}),
    demo('forms', 'Forms', forms, {}),
    demo('preferences', 'Preferences', preferences, {}),
    demo('layouts', 'Layouts', layouts, { modes: ['start', 'center', 'end', 'space-between'], justify: signal('space-between') }),
    demo('tasks', 'Tasks', tasks, new TasksApp(), ['apps/tasks.ts']),
    {
      ...demo('notes', 'Notes', notes, notesApp, ['apps/notes.ts', 'apps/note-storage.ts']),
      hasUnsavedChanges: () => notesApp.dirty,
    },
    demo('calculator', 'Calculator', calculator, new CalculatorApp(), ['apps/calculator.ts']),
    {
      ...demo('editor', 'Text editor', editor, editorApp, ['apps/text-editor.ts', 'apps/text-files.ts']),
      hasUnsavedChanges: () => editorApp.dirty,
    },
    demo('recipes', 'Recipes', recipes, new RecipesApp(), ['apps/recipes.ts']),
  ];
}
