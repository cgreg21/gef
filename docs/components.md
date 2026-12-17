# Components, directives and pipes

GEF decorators are runtime-safe declarations that produce immutable metadata.
The compiler and GJS runtime share the same metadata module; no TypeScript
compiler or reflection is needed in the installed extension.

## Component

Declare the component in TypeScript:

```ts
import { Component, Input, Output, EventEmitter } from 'gnome-extension-framework/runtime';

@Component({
  selector: 'GefCounter',
  template: '<StButton (clicked)="increment()">{{ count }}</StButton>',
})
export class CounterComponent {
  @Input() count = 0;
  @Output() readonly changed = new EventEmitter<number>();

  increment(): void {
    this.changed.emit(this.count + 1);
  }
}
```

`gef build` compiles the template ahead of time, as Angular's compiler does:
it reads `template` or `templateUrl`, validates the template against every
component of the project and writes the generated render function into the
emitted class. Application code only imports TypeScript modules; there is no
generated view module to import.

### Standalone imports

Like an Angular standalone component, a component lists the components,
directives and pipes its template uses in `imports`:

```ts
@Component({
  selector: 'app-root',
  templateUrl: './app.component.gtpl',
  imports: [CounterComponent, TruncatePipe],
})
export class AppComponent {}
```

Each imported component gets its own template scope built from its own
`imports`. Application-wide registries (for example `createStUiRegistry()`)
can still be passed to `bootstrapApplication` and act as a fallback.

### Bootstrap

Platform entry points register the GEF UI components and mount the application
automatically, as Angular does:

```ts
// GNOME Shell extension (src/extension.ts)
import { createShellApplication } from 'gnome-extension-framework/platform-gnome-shell';

export default class MyExtension extends Extension {
  private readonly app = createShellApplication(AppComponent, { ...appConfig, shell: { St, Clutter, PopupMenu, PanelMenu, Main } });
  override enable(): void { this.app.enable(this); }
  override disable(): void { this.app.disable(); }
}

// Node-GTK application (src/main.ts)
import { bootstrapGtkApplication } from 'gnome-extension-framework/platform-gtk';
bootstrapGtkApplication(AppComponent, { ...appConfig, gtk: { Gtk, Adw } });

// g-os widget (src/widget.ts)
import { bootstrapGosWidget } from 'gnome-extension-framework/platform-gnome-shell';
export const create = bootstrapGosWidget(WidgetComponent, { St, clutter: Clutter });
```

`createShellApplication` creates nothing before `enable()`; it then creates the
St renderer, the GEF UI registry, the application and a panel indicator named
after the extension metadata, and `disable()` destroys them in reverse order.
`bootstrapGtkApplication` creates the libadwaita application and window and
destroys the application when the window closes. GEF UI components can be
listed in `imports` (`imports: [GefButton]`); they are provided by the platform.

The lower-level API remains available:

`bootstrapApplication(AppComponent, { host, providers, router })` creates the
root injector, mounts the root component and, when routes are configured, its
router outlet. It returns `{ node, component, injector, router, destroy() }`:
the platform entry point (`src/extension.ts` or `src/main.ts`) attaches `node`
to the panel or window and calls `destroy()` on shutdown.

Without `gef build`, a render function can still be passed explicitly to
`ComponentRegistry.registerType(type, render)` or
`mountDecoratedComponent(type, render, injector, host)`.

Input bindings are assigned before `onInit` (or `ngOnInit`) and reactive bindings stop updating when the component is destroyed; output subscriptions are
disconnected and emitters cleared when the component is destroyed. Component
instances, child injectors and views share one deterministic lifetime.

## Dependency injection

A decorated component can receive services from the injector it is mounted in. Declare its constructor
dependencies with `deps`, in order, and component-scoped services with `providers`; or call `inject()` from a
constructor or a field initializer. Class and factory providers can use `inject()` too.

```ts
import { Component, InjectionToken, inject } from 'gnome-extension-framework/runtime';

export const SETTINGS = new InjectionToken<Gio.Settings>('SETTINGS');

export class ClockFormatter {
  readonly #settings = inject(SETTINGS);
  format(date: GLib.DateTime): string { return date.format(this.#settings.get_string('clock-format') === '12h' ? '%I:%M %p' : '%H:%M'); }
}

@Component({
  selector: 'app-clock',
  templateUrl: './clock.component.gtpl',
  providers: [{ provide: ClockFormatter, useClass: ClockFormatter }],
  deps: [ClockFormatter],
})
export class ClockComponent {
  readonly settings = inject(SETTINGS);
  constructor(readonly formatter: ClockFormatter) {}
}
```

`providers` are registered in the component's own child injector and destroyed with it; tokens are resolved
from there, then from the parent injectors (for example the extension's root `Injector`). `inject()` only works
while GEF creates the object; calling it later, from a method or a callback, throws. `deps` without `providers`
needs the tokens to be provided by a parent. A `deps` entry that is `undefined` (usually a circular import) is
rejected when the class is decorated. Components without `deps` are still created with `new Type()`.

## Generate a component

`gef generate component UserCard src/components` creates a TypeScript class with `@Component` metadata, a `@Input() title` property, and an external GTPL template that interpolates `title`. The generated pair is a starting point: compile the template with the component member list, then register the decorated class and generated render function with `ComponentRegistry`. No per-component `create` factory is needed for ordinary zero-argument components.

## Directive

```ts
import {
  Directive, Input, HostBinding, HostListener,
} from 'gnome-extension-framework/runtime';
import { DirectiveRegistry, type StActor } from 'gnome-extension-framework/runtime';

@Directive({ selector: '[gefTooltip]' })
class TooltipDirective {
  @Input() text = '';
  @HostBinding('accessible-name') accessibleName = '';
  @HostListener('button-press', ['$event']) activate(event: unknown): void {}
}

const directives = new DirectiveRegistry<StActor>().registerType(
  TooltipDirective,
  { create: () => new TooltipDirective() },
);
```

The initial selector matcher supports element names, attribute presence/value
and class selectors. Host properties, listeners and outputs are owned by the
native actor's destruction lifecycle.

## Pipes

Register a pipe class with its decorator metadata and an explicit factory:

```ts
import { Pipe } from 'gnome-extension-framework/runtime';
import { PipeRegistry } from 'gnome-extension-framework/runtime';

@Pipe({ name: 'uppercase' })
class UppercasePipe {
  transform(value: unknown): string {
    return String(value).toUpperCase();
  }
}

const pipes = new PipeRegistry().registerType(
  UppercasePipe,
  () => new UppercasePipe(),
);
```

Pure pipes cache the last result by input and argument identity. Set
`pure: false` when a transform must run on every evaluation.
