# Changelog

All notable changes to GEF are documented here. GEF uses Semantic Versioning;
pre-1.0 releases may introduce breaking changes between minor versions.

## 0.1.0-alpha.13 - 2026-12-27

The first published version since 0.1.0-alpha.11: it also brings everything listed under 0.1.0-alpha.12, breaking changes included.

Added:

- GNOME Shell: `[scrollIntoView]` scrolls the scroll view around an element each time the value turns true, and `[autofocus]` gives an element the keyboard when it first appears.
- `ComponentRef.setInput(name, value)`, as in Angular: gives a mounted component a new input value.
- `ShellModal`: a panel above everything that holds the keyboard and the pointer, closed by Escape or a press elsewhere. `configureShell` takes `Main` and `Shell` for it, both optional.
- `animationsEnabled()`, and Shell motions that follow it: `appear`, `disappear`, `reveal`, `conceal`, `morph`, `settle`, `fadeIn`, `appearInTurn` and `pulse`.
- `dbusProxy(Gio, target, scope)` creates a D-Bus proxy in the background and frees it with its scope, and `PowerDevices` follows the devices of UPower: batteries, mice, headsets…
- GNOME Shell: `addShortcut(scope, settings, key, modes, run)` for a keyboard shortcut that lasts as long as its scope, `createTaskScheduler()` and `every(seconds, callback, scope)`.
- `parseColor` and `cssColor` for hexadecimal colours, `textStyle` and `coverStyle` for St styles, `rateText`, `batteryIcon`, `percentOf`, `scrollSteps` and `registerUniqueClass`.
- `runProgram(Gio, command, cancellable, input)`, `readBytes`, `readText`, `readPicture` and `readSelection` run and read in the background; `watchFile` and `watchFolder` follow files until their scope is disposed.
- `readList`, `readRecord` and `isRecord` read the JSON of a setting without ever throwing.
- `gef widget-release` zips a g-os widget for a release, and `testGosWidget` runs the tests that every widget has in common.
- `gioCall` wraps a Gio `_async`/`_finish` pair in a promise, and `folderBatches` reads a folder in batches.

Fixed:

- With `"sourcemap": true`, the source maps of the bundles lead to the right lines. They were shifted by the module path comments removed from the code.
- GNOME Shell: a fragment sets its spacing on its layout. As a CSS style, it made the Shell match the whole theme once more.
- GNOME Shell: a fragment that is destroyed stops listening to its former parent.
- `cairo` stays external in the GJS bundles.
- `npm run check` builds the packages before the unit tests, which read the compiled framework.

Changed:

- `scripts/bundle-gjs.mjs` is exported by the package.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.13`.

## 0.1.0-alpha.12 - 2026-12-22

Breaking changes:

- The Shell UI layer no longer exports the rounded backdrop, its blur shaders and the window capture (`rounded-backdrop`, `backdrop-shaders`, `window-capture`), and `configureShell` no longer takes `Main`, `Meta`, `Mtk` and `Cogl`. Native window blur is still available.
- `gef package` bundles the entry modules of extensions and g-os widgets with esbuild, a new dependency, instead of copying the framework source tree. Bundles are tree-shaken and stay readable.
- `drawTrafficGraph(samples)` returns the function to give to `[draw]`, instead of drawing on the area it received.
- g-os widgets can no longer declare configuration fields named `text-shadow` or `icon-shadow`: g-os reserves these keys.

Added:

- Build settings per project in `gef.json`: `treeShaking` (on unless `false`), `minify` and `sourcemap` (off unless `true`; extensions.gnome.org does not accept minified code), and `framework`: `bundle` (default), `shared` (one copy of the framework in `gef/`) or `marker` (the host resolves the framework, for widgets).
- g-os widgets can declare configuration fields of type `font`: a font family, empty for the theme font.
- `gef package` packages a g-os widget project itself after `npm run build`, as it does for extensions.
- Runtime: `GosUtilityWidget`, `fitOnResize`, `refitOnResize`, `copyFileTree`, calendar month arithmetic, clamping, rectangle containment and a minutes:seconds format.
- Content projection: a component template shows the children of its element at `<ng-content />`, and `mountDecoratedComponent` accepts a `content` node. Children given to a component without `<ng-content />` are now an error; they were silently dropped.
- GTK: `slot` places a child in a native container (`<GtkButton slot="end">` in a header bar, `prefix`, `top`, `sidebar`…), and Adwaita pages, groups, rows and list boxes accept several children, `@if` and `@for`.
- GTK: `AdwNavigationPage`, `AdwNavigationSplitView`, `AdwOverlaySplitView`, `AdwStatusPage`, `AdwToastOverlay` and `AdwClamp` elements.
- GNOME Shell: `ellipsize`, `lineWrap`, `lineWrapMode`, `lineAlignment`, `singleLineMode` and `textYAlign` on `StLabel` and `StEntry`.
- `[draw]` on `GtkDrawingArea` and `StDrawingArea`: a Cairo function, called again when the binding changes.
- `GtkListView` and `GtkGridView` around an `@for (...; virtual)`, with `[selected]` and `(activate)`; `GtkMenuButton` and `GtkPopover`, joined by `slot="popover"`.
- GNOME Shell: `[state.selected]` sets a theme state (`:selected`) of an element.
- A `StWidget` holds the rows of its `@for` directly and places them itself.
- `ResourceScope.connect()` and `LifecycleScope.connect()`: listen to a signal for the life of the scope. Like `connectGObjectSignal`, they leave an actor destroyed meanwhile alone.
- `afterNextRender(callback)`, as in Angular: runs once the widgets show the present signal values, even from a batched event handler.
- `TaskScheduler`: `timeoutOnce`, `idleOnce`, `interval` and `has`.
- `ComponentRef.refs()`: the elements a mounted component's template marks with `#name`, for the code that mounted it.
- Components: `onViewInit` (or `ngAfterViewInit`) runs once the template is rendered, when `viewChild` queries are set.
- Event names can be written in camelCase: `(stopSearch)` listens to `stop-search`.
- UI: `toGioIcon`, and for GNOME Shell `gioIcon`, `GefProgressRing` and `GefScrollingLabel`. `configureShell` accepts `Gio`, `GLib` and `Pango`.

Changed:

- In the GTK renderer, a `@for` beside other children of a Flex follows its direction and gap, as a `@for` alone already did.
- `GtkBox` lays out the widgets of its blocks itself, with its own orientation and spacing: a vertical box with several children was horizontal.
- The events of an element stay quiet while a binding of the same element writes a property, so `(activeChange)` only reports the user.
- An element that contains only formatting whitespace no longer gets an empty text child.
- In the GNOME Shell renderer, branches, loops and fragments follow the direction of the Flex that contains them.
- `gef ego-check` accepts bundled `export { X as default }` entries and limits its module-level check to top-level statements.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.12`.

## 0.1.0-alpha.11 - 2026-12-18

- The npm package check in CI accepts `scripts/package-shell.d.mts`, the type declarations of the published `scripts/package-shell.mjs` packager, so CI on `main` is green again.
- Removes a temporary git bundle (`alpha10.bundle`) committed by mistake to the repository, and ignores `*.bundle` files.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.11`.

## 0.1.0-alpha.10 - 2026-12-17

- Simpler GNOME Shell extension entry point: the new `gnome-extension-framework/platform-gnome-shell-extension` export provides `Extension` and `defineShellApplication(AppComponent)`, which import the Shell modules (`St`, `Clutter`, `PopupMenu`, `PanelMenu`, `Main`) for the extension. `gef new` extension projects no longer generate `src/gjs.d.ts`, `src/app/app.config.ts` or `scripts/package.mjs`, and their root component binds its label (`<GefButton [label]="greeting" />`).
- `gef package` packages an extension project itself after `npm run build` (the generated `package` script is now `gef package`, and is not called recursively).
- Runtime helpers for extensions, exported from `gnome-extension-framework/runtime`: `TaskScheduler` (keyed one-shot GLib tasks, with an injectable backend), `AnimationManager`, `DelegateManager`, `LifecycleScope`, `ChromeActorManager`, `bindContextMenu`, `ownPopupMenu`, `requestJson`, `GOSCache` (bounded LRU cache with lazy expiry), drag sessions (`PositionDragSession`, `LinearReorderAdapter`), `SystemDataService` and network traffic from `/proc`, `disconnect`, `matchesKey`, and the `InputProps` / `InputValues` types.
- Shared utilities: semantic versions and ranges (`parseVersion`, `^`, `~`, comparators, `||`), rectangles and insertion slots, clock formatting, system statistics (`cpuUsage`, `formatBytes`, `formatDuration`) and `errorMessage`.
- GNOME Shell UI layer (`packages/ui/src/shell`): `configureShell`, the Shell GTPL host, small Shell components, drag-and-drop sources and drop targets, rounded backdrops with blur shaders, window capture and native window blur, stage snapshots and a traffic graph.
- g-os widget documentation and manifest validation no longer mention the Flux widget format.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.10`.

## 0.1.0-alpha.9 - 2026-12-17

- `@for (item of items; track item.id; virtual)` creates only the visible rows with a `GtkListView` (GTK renderer; GNOME Shell renders every row). With 5000 rows through Node-GTK: mount 1.2 s → 0.19 s, JavaScript heap 27 MB → 3.2 MB, append a row 88 ms → 2.6 ms.
- `@defer` blocks, like Angular: `on idle` (default), `on immediate`, `on timer(500ms)` and `when condition` triggers, with an optional `@placeholder`.
- `resource({ params, loader })`: asynchronous data as signals (`value`, `status`, `error`, `isLoading`, `reload`, `set`), with stale responses ignored, requests aborted when `AbortController` exists, and destruction with the owning component.
- `viewChild('name')`, `viewChild.required('name')` and `viewChildren('name')` read template reference variables (`#name`) as signals that follow `@if` and `@for`. References are no longer passed to the renderer as empty attributes.
- The GTK renderer no longer wraps the children of a `GtkBox` in an extra box when the fragment has the same orientation and spacing (one widget less per multi-child box; the 1000-row list benchmark heap goes from 8.1 MB to 7.7 MB).
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.9`.

## 0.1.0-alpha.8 - 2026-12-17

Reactivity aligned on Angular signals, with lower memory and CPU use ([guide](docs/reactivity.md)):

- Signals are callable like Angular signals: `count()`; `count.get()` still works. `signal` and `computed` accept `{ equal }`, `asReadonly()` returns a read-only view, and `isSignal`, `untracked`, `batch` and `linkedSignal` are exported.
- `computed` is lazy, memoized and glitch-free: it recomputes only when read after a dependency changed, and an unobserved computed keeps no subscription, so it no longer needs `dispose()` to avoid leaks.
- `effect` runs once per change batch after every computed has settled, skips reruns when a computed recomputes to an equal value, and receives an `onCleanup` callback. It returns a handle that can be called or `destroy()`ed.
- Template event handlers run in a batch: a handler that writes several signals updates each binding once.
- Plain `@Input()` fields are now reactive: a child template or computed reading `this.label` updates when the parent value changes (previously only the field changed).
- Signal-based `input()`, `input.required()`, `model()` and `output()`, discovered without decorators by `gef build` and by the runtime. `[(value)]="name"` reads and writes a writable signal with `name()` / `name.set()`.
- `@HostBinding` members may be signals.
- `@if` and `@switch` blocks keep their widgets while the selected branch stays the same (an `@if (x; as alias)` branch also re-renders for a new value). Before, every change of a value read by the condition destroyed and rebuilt the branch. GTK and St labels skip the native call when the text is unchanged.
- `gtkWidgetMapped(widget)` and `clutterActorMapped(actor)` signals follow whether a widget is shown; `watchLinuxSystemInfo({ active })` only polls `/proc` while it is true, so a closed menu or hidden page costs no CPU.
- An effect that read no signal (a binding on a constant or plain field) releases its callback and what it captures after its first run (801 → 249 bytes per such binding in the benchmark).
- Components and directives are created outside the enclosing block's tracking context, as in Angular: signals read by a constructor, an input setter or `onInit` no longer make the parent `@if`/`@for` re-render.
- More than 100,000 effect runs in one update throw an "infinite loop" error instead of hanging or running out of memory.
- Lower memory per signal (362 → 235 bytes) and per computed (907 → 384 bytes); a binding reading 100 computed values runs once per write instead of 100 times. `npm run benchmark:reactivity` measures it.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.8`.

## 0.1.0-alpha.7 - 2026-12-17

- Local imports without extension, like Angular: sources write `import { AppComponent } from './app/app.component'`. `gef build` / `compileTypeScriptProject` append the output extension (`./app/app.component.js`) or the index file (`./shared` → `./shared/index.js`) when emitting, so GJS and Node.js load the files. Package, `gi://` and `resource:///` imports and specifiers that already end in `.js` are unchanged; `rewriteRelativeImports: false` disables the rewrite.
- Automatic registration and mounting, like Angular: `gnome-extension-framework/platform-gnome-shell` exports `createShellApplication(AppComponent, { ...appConfig, shell: { St, Clutter, PopupMenu, PanelMenu, Main } })` (the extension's `enable()` / `disable()` call `app.enable(this)` / `app.disable()`), `bootstrapShellExtension(Extension, AppComponent, config)` and `bootstrapGosWidget(WidgetComponent, { St })`; `gnome-extension-framework/platform-gtk` exports `bootstrapGtkApplication(AppComponent, { ...appConfig, gtk: { Gtk, Adw } })`. They create the renderer, register the GEF UI components, bootstrap the application and mount it (panel indicator, window or g-os widget) with its cleanup; generated projects use them.
- `imports: [GefButton]` is accepted in a component: a UI component without an AOT template is taken from the platform registry.
- `gef new` projects use `"module": "ES2022"` and `"moduleResolution": "bundler"` and import local files without extension.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.7`.

## 0.1.0-alpha.6 - 2026-12-17

Angular-aligned build and application structure ([analysis](docs/angular-alignment.md)):

- Ahead-of-time component compilation: `gef build` and `compileTypeScriptProject` compile each `@Component` template (`template` or `templateUrl`) into the emitted class, validated against every component of the project. Application code only imports TypeScript modules; generated `*.view.js` modules are no longer needed.
- `gef build [project]` is an integrated builder driven by `gef.json` (`tsConfig`, `outputPath`, `styles`, `assets`), like `ng build`. Without `gef.json` it still runs `npm run build`.
- `@Component({ imports: [...] })` declares the standalone template scope (components, directives, pipes).
- `bootstrapApplication(AppComponent, { host, providers, router })` mounts the root component and its router outlet and returns an `ApplicationRef`.
- `mountDecoratedComponent(type, injector, host)` and `defineGosWidget({ component })` use the compiled template when no render function is passed.
- `ngOnInit` and `ngOnDestroy` are called alongside `onInit` and `onDestroy`.
- `gef new` projects build with `gef build`, export `AppComponent` by name and bootstrap with `bootstrapApplication`; `gef generate component` creates a `<name>/<name>.component.ts|gtpl` folder with an `app-` selector.
- Fix: pipes in compiled templates failed at runtime with "Invalid GTPL pipe expression site" because the runtime only accepted numeric site ids.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.6`.

## 0.1.0-alpha.5 - 2026-12-16

- Dependency injection in decorated components ([guide](docs/components.md#dependency-injection)): `@Component({ providers, deps })` registers component-scoped providers and resolves constructor arguments; `inject(token)` works in constructors and field initializers of components, class providers and factories. `defineGosWidget` accepts `providers`, and `inject(GOS_WIDGET_CONTEXT)` gives the widget context anywhere in a widget.
- Real GNOME Shell 51 checks in CI for `bindShellMenu`, `addShellChrome`, `forEachShellMonitor`, the drag-and-drop helpers, `easeClutterActor`, `defineGosWidget` with the St UI registry and the Linux network and system readers; GTK4 smoke checks for `presentAdwAlertDialog` and GVariant settings (`a{si}`, `a{sa{si}}`).
- `GefTabs` keeps `selectedIndex` within its labels: an index past the last tab is refused once labels are known, and the selection falls back to the last tab when labels shrink.
- CI and publishing install dependencies with `npm ci`, so they test exactly what `package-lock.json` locks.
- Fix: the GTPL compiler drops formatting whitespace around `@if`, `@for` and `@switch` blocks placed between widgets. Before, each line break became an empty `St.Label` (or GTK label) in the rendered view, for example in the `--type g-os-widget` scaffold.
- Fix: an St single-child container (`StBin`, `StButton`, `StScrollView`) without template children no longer clears a child given through a `[child]` binding.
- Fix: the `ShellDraggable` type no longer declares a `startDrag` method, which GNOME Shell 51 does not have (drags start through its own gesture); it exposes the source `actor` instead.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.5`.

## 0.1.0-alpha.4 - 2026-12-16

- g-os widget project type ([guide](docs/g-os-widgets.md)): `gef new <name> --type g-os-widget` scaffolds a g-os JavaScript widget (`widget.json`, `src/widget.ts`, a decorated component, `widget.css`, `preview.svg`); `defineGosWidget` turns a GEF component into the g-os `create(context)` contract with a typed `GosWidgetContext` (configuration, persistent `state` signal, `tick`, surface and the typed g-os `api`); `validateGosWidgetManifest` and `gef widget-check` apply the g-os widget manager rules; `packageGosWidget` stages an importable `dist-widget/<id>/` folder with the embedded runtime.
- `scripts/package-shell.mjs` exports `copyCompiledOutput` and `embedFramework`, shared by the extension and widget packagers.
- Generated projects depend on `gnome-extension-framework@^0.1.0-alpha.4`.

## 0.1.0-alpha.3 - 2026-12-16

- `gef new` extension projects use the component-based `src/app` scaffold and register the GEF UI components (`createStUiRegistry`).
- New UI components: GefAlert, GefAvatar, GefBadge, GefCard, GefDialog, GefHeading, GefListItem, GefSeparator, GefSpinner and GefTabs.
- Linux system information readers (CPU, memory, network, disk, battery, GPU PCI IDs) and Cairo drawing helpers.
- Fix: `createGioTextFileReader` read the GJS `load_contents_finish` result as `[contents]` instead of `[ok, contents, etag]`, so every read failed in GJS.
- Fix: GefCard, GefSpinner, GefTabs and GefDialog referenced native widgets that the GTK and St render hosts did not map. GefTabs is now a row of buttons and GefDialog an inline panel on both platforms; the GTK host maps `GtkFrame` and `GtkSpinner`.
- Fix: packaged extensions now embed `gnome-extension-framework/ui`; generated extensions failed to load in GNOME Shell with "Module not found".
- GNOME Shell 51 integration helpers ([guide](docs/gnome-shell-integration.md)): `bindShellMenu` renders reactive popup menus (items, image items, switches, separators, submenus); `addShellChrome` and `forEachShellMonitor` place actors in the layout chrome with struts and rebuild per-monitor scopes on `monitors-changed`; `makeShellDraggable`, `registerShellDropTarget`, `addShellDragMonitor` and `attachShellDelegate` wrap the native `dnd.js` delegate protocol; `easeClutterActor` animates several properties with scoped cancellation.
- `presentAdwAlertDialog` presents an `Adw.AlertDialog` from preferences and resolves with the chosen response.
- `bindGSettingsVariant`, `bindGSettingsIntMap` (`a{si}`) and `bindGSettingsStringMap` (`a{ss}`) bind dictionary and other GVariant settings to reactive signals with structural equality.
- Fix: the Linux network reader no longer fails the whole sample when an interface has no hardware address (WireGuard, tun/tap): `hardwareAddress` is `null`. Interfaces that disappear between the procfs and sysfs reads are skipped.
- Fix: `animateClutterActor` removes underscore-named transitions (`translation_y`) by their dashed Clutter name.

## 0.1.0-alpha.1 - Published 2026-11-23

First alpha candidate for GNOME Shell 51 extension development.

- TypeScript and GTPL compiler with diagnostics, component validation and Source Map v3 mappings.
- Runtime foundations for GNOME Shell St actors and GTK4/libadwaita preferences.
- Reactive bindings, dependency injection, component/directive lifecycles and scoped resource cleanup.
- `gef` CLI for checking, compiling, scaffolding, styles and EGO-oriented packaging.
- EGO-oriented metadata, process-boundary and archive validation.
- npm package metadata, compiler/runtime ESM exports and `npx` CLI support.
- CI coverage for unit tests, GTK4/libadwaita integration and clean installation of the packed npm tarball.

### Known alpha limitations

- GNOME Shell integration tests require a GNOME Shell 51 host and are not run by the standard hosted CI workflow.
- EGO lifecycle and generated-code review checks are not exhaustive; passing local checks does not guarantee EGO approval.
- St/GTK-specific CSS validation, full renderer coverage and native GJS code generation/source maps remain incomplete.
- The framework is not yet a production-complete replacement for GNOME's native APIs.
