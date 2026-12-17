# Getting started

This guide takes you from an empty directory to a locally built GNOME Shell 51
extension. GEF is alpha software: keep the generated code small, inspect the
output, and test on the GNOME Shell version you target.

## 1. Prerequisites

For creating and compiling an extension:

- Node.js 22 or newer
- npm

For running the extension and native integration tests:

- GNOME Shell 51 and GJS
- GTK4 and libadwaita for preferences
- `zip` and `unzip` for archive validation
- `dbus-run-session` and Xvfb for the Shell smoke harness

On a checkout of GEF, install dependencies and run its checks:

```sh
npm install
npm run check
npm run build
```

## 2. Create a starter extension

A public alpha is available under the npm `next` dist-tag. Since
`0.1.0-alpha.3`, the published package generates the component-based `src/app`
scaffold described in this guide. These steps use the source checkout, which
produces the same scaffold.

```sh
npm install
npm run build
npm run gef -- new hello-world
```

The generated project currently depends on the published framework package.
Until a release containing the matching runtime is available, use the local
checkout's package when building this in-development scaffold. Because this
example creates `hello-world` inside the GEF checkout, replace that dependency
with the local package before building:

```sh
npm install --save ..
npm run build
```

The generator also writes `gef.json`, which records the project under `projects` and sets `projectType` to `extension`. It creates `metadata.json`, a `src/extension.ts` GJS adapter, a decorated `src/app/app.component.ts`, its GTPL template, minimal GJS declarations, TypeScript configuration, package scripts and an EGO packaging script. The adapter mounts the root component in `enable()` and disposes its view, component and injector in `disable()`.

The generated project declares the framework dependency as `^0.1.0-alpha.10`. The generated UUID is a placeholder (`hello-world@example.com`). Replace it with a stable UUID you control before packaging. Update the extension name, description and supported Shell versions in `metadata.json` as appropriate. Do not claim compatibility with a Shell version you have not tested.

### Create a Node-GTK application

GEF can also scaffold a native Node.js desktop application using node-gtk 4:

```sh
gef new desktop-app --type application
cd desktop-app
npm install
gef build
npm start
gef package
```

The generated `src/app/` contains the decorated root component, its GTPL template, stylesheet and router configuration. `src/main.ts` mounts that component using the Node-GTK renderer. `npm run build` compiles GTPL and TypeScript; `npm start` starts the app with `node --import node-gtk/register`. Install GTK4 and libadwaita for your platform.

`npm run package` builds the app and calls the platform packager from the installed GEF package. See [the CLI reference](cli-reference.md#gef-package) for the Linux tarball/AppImage, Windows ZIP and macOS DMG prerequisites. GNOME Shell extensions use their own GJS bootstrap and packaging pipeline.
## 3. Build and package

The starter project defines its own build and package scripts. Run:

```sh
npm run build
npm run package
```

The generated package script compiles TypeScript and delegates archive
creation to GNOME's `gnome-extensions pack` command. Review that script and
its output for your project; it is a deliberately small starting point, not a
general bundler for arbitrary dependencies.

For the GEF repository's own example, the equivalent project commands are:

```sh
npm run build
npm run package:example
```

The repository packaging pipeline stages the extension in `dist/extension/`
and creates a UUID-named EGO ZIP. It checks the archive and runs the staged
extension validator. On a host with GNOME Shell 51 and the required display
tools, run `npm run test:gnome` to install that exact archive in an isolated
user data directory and exercise two enable/disable cycles.

## 4. Add a GTPL template

GTPL is compiled ahead of time; it is not HTML and is never parsed by a
browser or by the installed extension. A minimal template can look like:

```html
<StBox>
  <StLabel>{{ title }}</StLabel>
</StBox>
```

Reference it from a component with `templateUrl` and build the project:

```sh
gef check src/app/app.component.gtpl
gef build
```

`gef build` compiles every component template ahead of time into its class,
like Angular, so your code only imports `.ts` files. `gef compile` remains
available to emit a standalone render module with a Source Map v3 file. See the
[GTPL language reference](gtpl-language.md) for bindings, control flow,
expressions, scope rules and the current grammar.

## 5. Use the runtime

The runtime entry point is `gnome-extension-framework/runtime`. It exports
resource scopes, reactive primitives, dependency injection, render hosts,
component/directive/pipe registries, GSettings adapters and GJS lifecycle
helpers.

A resource scope gives activation resources one explicit owner:

```ts
import { ResourceScope } from 'gnome-extension-framework/runtime';

export default class ExampleExtension {
  private resources: ResourceScope | undefined;

  enable(): void {
    const resources = new ResourceScope();
    this.resources = resources;

    // Register each cleanup with resources.add(() => cleanup()).
    // If setup fails, dispose resources before rethrowing.
  }

  disable(): void {
    this.resources?.dispose();
    this.resources = undefined;
  }
}
```

This snippet illustrates ownership only. Use the exact resource APIs and
native St/GJS methods for the objects your extension creates. Always release
signals, GLib sources, actors, subscriptions and reactive effects. Keep Shell
imports out of preferences modules and GTK/libadwaita imports out of Shell
modules. See [architecture](architecture.md) and
[EGO compliance](ego-compliance.md).

## 6. Work with components

Generate a component pair:

```sh
gef generate component UserCard src/components
```

This writes a TypeScript component declaration and a matching `.gtpl`
template. The generated pair is a starting point: compile the template against
the component contract and register its render function with the appropriate
renderer. The [components guide](components.md) documents component inputs,
outputs, directives, host bindings/listeners and pipes.

## 7. Validate before sharing

Run the local project checks and inspect the staged extension:

```sh
gef doctor
gef ego-check dist/extension
```

`doctor` checks local tool availability. `ego-check` validates the staged
directory's metadata, entry points, JavaScript dependency boundaries, schema
references, CSS asset paths and development-only files. It also emits
advisories for some possible side effects and unused resources.

These checks are static safeguards, not a full security audit or a guarantee
of EGO approval. Test the extension in a real GNOME Shell 51 session, verify
that `disable()` releases every resource, and review the final ZIP contents.

## 8. Next steps

- Read the [CLI reference](cli-reference.md).
- Learn [GTPL syntax](gtpl-language.md).
- Review [components and directives](components.md).
- Understand [the runtime architecture](architecture.md).
- Follow the [EGO checklist](ego-compliance.md).
- Read the [npm release procedure](npm-release.md) before publishing.
