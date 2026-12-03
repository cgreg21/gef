# CLI reference

The executable is named `gef`. A public alpha is available from the
`gnome-extension-framework` npm package under the `next` dist-tag. The current
published version (`0.1.0-alpha.2`) predates the component-based project
scaffold in this checkout. To use the current source, build the checkout and
run commands with `npm run gef -- <command>`. Use the published CLI only when
you intend to use that alpha's earlier scaffold.

For example, the published CLI can be invoked with
`npx --yes --package gnome-extension-framework@next gef --help`.
The CLI requires Node.js 22 or newer. Commands that compile SCSS also require
the project Sass dependency; packaging and environment checks use native
GNOME tools.

## Commands

### `gef --help`

Prints usage and the command list, including `ego-check`. Unknown commands
and invalid required arguments return a non-zero exit code.

### `gef check <template.gtpl>`

Parses, lowers and validates a GTPL template. It prints source-positioned
diagnostics and returns a failure status when the template is invalid.

```sh
gef check src/view.gtpl
```

### `gef compile <template.gtpl> [output.js]`

Validates a template and writes a JavaScript render-function module. If the
output path is omitted, the CLI uses `<input>.js`. Missing parent directories
are created. The generated JavaScript is emitted as readable multi-line source. A linked Source Map v3 file with generated line and column positions is written beside the JavaScript output as `<output.js>.map`.

```sh
gef compile src/view.gtpl dist/view.js
```

The generated module exports the render function. The extension must supply
the runtime and native renderer when mounting generated output.

### `gef compile-native <view.gtpl> [output-file]`

Compiles a static GTPL view to a GTK4 native executable. On Linux, requires
GTK4 development files, `pkg-config` and `rustc`. On Windows, use the MSYS2
UCRT64 GTK4 toolchain and a `rustc` Windows GNU target. A C compiler is needed
only for supplied native callback sources. Without an output path, the
executable is written beside the template, without its `.gtpl` suffix; Windows
adds `.exe` when needed.

Supported elements are `GtkBox`, `GtkGrid`, `GtkScrolledWindow`, `GtkLabel`,
`GtkButton`, `GtkEntry`, `GtkCheckButton` and `GtkSeparator`. Property bindings
must evaluate to supported compile-time constants. Runtime bindings, references
and control-flow blocks are rejected. This command does not compile TypeScript
application logic.

```sh
gef compile-native src/view.gtpl dist/my-app
gef compile-native src/view.gtpl dist/my-app --native-source src/callbacks.c --callback save=gef_on_save
```

Repeat `--native-source` to compile and link C callback sources and `--callback method=symbol` to
connect zero-argument `GtkButton` handlers such as `this.save()` to C callbacks.
See the [native compiler guide](typescript-compiler.md#gtk4-native-rust-backend-experimental)
for supported properties and the callback signature.

### `gef styles <input.scss> [output.css]`

Compiles SCSS with Sass, then validates the resulting stylesheet against the
current GNOME theme CSS compatibility checks. If the output path is omitted,
the CLI replaces the `.scss` suffix with `.css`. CSS diagnostics include
file, line, column and a source caret.

```sh
gef styles src/theme.scss dist/theme.css
```

This is an initial compatibility checker, not a complete validator for every
St or GTK CSS property. Keep Shell and preferences styles separate.

### `gef new <project-name> [directory] [--type application|extension] [--dry-run] [--force]`

Creates a project and a root `gef.json` workspace configuration. The default
type is `extension`. Project names must start with a lowercase letter and may
contain lowercase letters, digits and single hyphens between groups (for
example, `hello-world2`). The default output directory is the project name.

Both `new` and `generate` accept one output directory and the flags `--dry-run`
and `--force` in any order after the required arguments. Each option can appear
only once. Unknown options, an empty directory argument or extra positional
arguments cause exit code 2 before the CLI checks or writes any files.
`--type` is only available for `new`.

Use `--dry-run` to list the planned files without creating directories or writing
files. Existing files are refused by default, including in a dry run. Combine
`--dry-run --force` to see which files would be created or overwritten.

```sh
gef new hello-world
gef new hello-world ./extensions/hello-world
gef new desktop-app --type application
```

The generated `gef.json` follows Angular's workspace idea: it has a
`projects` map, a `defaultProject`, and a `projectType` for each project.
The CLI validates the workspace version, project names and types, required
workspace-relative paths, and the selected default project before running build, test,
watch or package scripts. A single-project workspace may omit
`defaultProject`; a multi-project workspace must select one explicitly.
Supported types are `extension` (GJS / GNOME Shell) and `application`
(Node.js / node-gtk). Extension projects include `src/extension.ts`, a decorated root component under `src/app/`, GNOME metadata and an EGO
packaging script. Application projects include a GTK4/libadwaita starter,
`node-gtk` dependency, TypeScript declarations and Node.js launch/bundle
scripts. These are separate runtimes: Node-GTK application code does not run
inside GNOME Shell, and GJS extension code does not run under Node.js.

### `gef generate component <Name> [directory] [--dry-run] [--force]`

Generates a TypeScript component class and a matching GTPL template. The name
must be PascalCase and start with an uppercase letter. The directory defaults
to the current directory.

```sh
gef generate component UserCard src/components
gef generate component UserCard src/components --dry-run --force
```

The generated component has a `@Component` selector, a `@Input() title`
property and a template that interpolates `title`.

Other Angular-style artifacts are generated with the same command family:

```sh
gef generate directive Highlight src/directives
gef generate service User src/services
gef generate pipe Truncate src/pipes
```

A directive receives a kebab-case `.directive.ts` filename and an
`@Directive` selector (`[appHighlight]`). Services use `.service.ts` and
plain classes so dependency construction stays explicit. Pipes use
`.pipe.ts`, `@Pipe` metadata and a minimal `transform` implementation.
Names are PascalCase; the matching class suffix is added when omitted.
The directory defaults to the current directory.

### `gef build`

Runs the current project's `npm run build` script. The command does not
invent a build configuration for the project; configure the script in the
project's `package.json`.

### `gef test`

Runs the current project's `npm test` script.

### `gef package`

For either configured project type, runs its `npm run package` script when
present. The generated GNOME Shell extension creates the EGO-compatible `<uuid>.shell-extension.zip` on Linux. For desktop apps, the packager comes from the installed framework and uses the project's `bundle` settings (`name`, `id`, compiled `entry` under `dist`, optional `icon`). Build each target on its native OS:

- Linux: creates a `.tar.gz` and an AppImage under `dist` with the app, Node.js, installed modules and optional assets. Build with `tar` and `linuxdeploy` on `PATH` (or set `LINUXDEPLOY` to its executable). Both formats target Linux hosts with compatible GTK4/libadwaita libraries and typelibs; GTK-free hosts are not validated.
- Windows: creates a ZIP with Node.js and the GTK DLLs and typelibs supplied by the Node-GTK Windows prebuilt.
- macOS: creates an unsigned `.app` and `.dmg` using Homebrew GTK dependencies. Public distribution still requires Developer ID signing and notarization.

Without a project config, the GEF repository
fallback runs `npm run build` followed by `npm run package:example`.

### `gef watch`

Runs the project's `npm run dev:watch` script. The GEF repository watcher
rebuilds and restages the example when source files change.

### `gef doctor`

Checks Node.js 22+, Sass, GJS, GNOME Shell 51, GTK4, libadwaita,
`glib-compile-schemas`, `zip` and `unzip`. It reports each dependency as
available or missing and returns a failure status if any required check
fails. Some checks are relevant only to the native platform features you
intend to use.

### `gef ego-check <staged-extension-directory>`

Validates a staged extension directory. Current checks include:

- Required metadata fields, UUID syntax and Shell version list.
- Optional positive integer metadata version.
- Optional GSettings schema ID and matching packaged schema.
- Root `extension.js` entry point and default-exported class with
  `enable()` and `disable()`.
- Shell/preferences process boundaries across static local JavaScript imports.
- Unreachable JavaScript files and common development-only paths.
- Relative CSS `url()` references to packaged files.
- Advisory warnings for constructor side effects, `console.debug()` calls and possibly unused assets.

```sh
gef ego-check dist/extension
```

The command validates a staged directory; it does not create or inspect the
ZIP archive itself. The packaging pipeline separately checks archive
integrity, required files and development-only paths. A successful check prints file, JavaScript and warning totals; a failed check prints error and warning totals. File, JavaScript, warning and error counts use singular or plural wording as appropriate. It is not a guarantee of EGO approval.

## Exit status

- `0`: command completed successfully.
- `1`: validation, build, test, prerequisite or packaging check failed.
- `2`: invalid command arguments or an input/output operation could not be
  completed.

## Related documentation

- [Getting started](getting-started.md)
- [GTPL language](gtpl-language.md)
- [Components, directives and pipes](components.md)
- [EGO compliance](ego-compliance.md)
