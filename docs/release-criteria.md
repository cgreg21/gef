# Release criteria

GEF is alpha software. This document defines release gates; it does not certify
that the current commit passes them. Record the commit SHA, CI run and any
manual native checks in each release's notes.

## Supported scope

The initial supported targets are GNOME Shell 51 extensions under GJS and
GTK4 desktop applications under Node-GTK on Linux. Keep these runtimes separate.
The Fedora 45 / GNOME Shell 51 integration job is the extension reference.

Windows and macOS packaging remain provisional while their CI jobs are paused.
A Linux check or an old successful run does not validate current native support
on another operating system. Restore and pass each platform's native jobs before
including it in a supported release matrix.

The GTK4 Rust backend is experimental. It compiles supported static GTPL views
to Rust using GTK's C ABI and can link explicitly supplied C callbacks. It does
not translate TypeScript method bodies or implement general reactive native
bindings. Its progress is tracked separately from the GJS and Node-GTK release
gates.

## Publishing an alpha

Before publishing a version to the npm `next` channel:

- Run lint, type checking, unit tests and the build for the exact release commit.
- Pass the active Linux quality, GTK4 integration and GNOME Shell 51 jobs.
  Skipped jobs must remain visible as unsupported or provisional platforms.
- Install the packed npm artifact into an empty project, import the public
  compiler/runtime/UI entry points, and run the installed CLI.
- Generate both project types using the installed package, compile and package
  them. Launch the GTK application and enable/disable the extension twice in
  their respective native environments.
- Run Kitchen Sink interactions with compiled GTPL: create/edit/filter/delete
  tasks, edit/save/reload notes, calculate valid and invalid operands,
  open/edit/save text files (including unsaved drafts and external changes),
  and search/filter recipes with their ingredients and steps.
  Use temporary storage for automated persistence tests.
- Pass the experimental native backend's Rust-to-ELF check when it is included in
  the package. Describe its limits explicitly.
- Verify that the release tag matches the package version and document breaking
  changes, prerequisites and known limitations before publishing.

The quality job packs one candidate, checks its manifest, and installs it into a
bootstrap project and both generated projects outside the checkout. The tests
compare npm's recorded SHA-512 integrity with the candidate bytes, import all
four public entry points, require real CLI help output and check the compiled
entry and template. The build-only check skips native installation scripts.

The GTK and Fedora jobs download that same archive. The GTK job runs the
installed `gef package`, extracts the tarball and AppImage, and waits for each
packaged application to display its window and close. The Fedora job runs the
installed CLI, runs `ego-check` on the extracted ZIP and installs it for two real
enable/disable cycles. A separate test extension in the same Shell process
imports the installed candidate’s runtime and runs the same keyed-list edits as
the Node-GTK smoke test. Both must reach ACTIVE and INACTIVE on each cycle.
All three jobs must pass for the release commit.
Running on a host with GTK installed does not prove a distribution contains
every native library or works on a clean GTK-free host.

## Leaving alpha

In addition to the alpha publication checks:

- Define the stable public API for components, signals, lifecycle, GTPL, router
  and CLI; document compatibility and deprecation rules.
- Maintain a GTK/GJS behavior matrix for the shared subset. Every supported
  lifecycle, binding, list and conditional behavior must have a regression test;
  platform differences must be documented and unsupported features rejected.
- Demonstrate repeated mounting, event handling and disposal without duplicate
  handlers or retained native children, including failure and rollback paths.
- Validate supported standalone distributions on their native operating systems.
  State signing and runtime requirements in the release notes.
- Exercise a complete application using public APIs, including local persistence,
  recovery from I/O errors and protection of unsaved changes.
- Provide a tested upgrade path from the previous published alpha. Add a workspace
  migration only when an actual format or API change needs one.
- Resolve release-blocking correctness failures and review measured performance
  changes against a baseline from the same environment.

The experimental native Rust backend does not need to be stable for the
Node-GTK/GJS framework to leave alpha, provided its status, exports and
documentation make that distinction clear.

## Local checks

```sh
npm run check
npm run test:packed
npm run build:kitchen-sink
npm run test:node-gtk:availability
node --import node-gtk/register tests/node-gtk/kitchen-sink-smoke.mjs
```

On Linux without a display, run the final command under `xvfb-run -a`.
`npm run test:packed` builds and packs a candidate by default. `-- exports`
checks the four public library entry points without running the CLI. To test a
specific tarball, pass `-- build /path/to/gef.tgz`. Use `-- desktop` for native
desktop packaging (on Linux: GTK4, libadwaita, tar, linuxdeploy and a display
or Xvfb); use `npm run test:gnome:generated -- /path/to/gef.tgz` on the Fedora
reference host. Temporary consumer projects are removed on success or failure.
GTK, GNOME Shell, packaging and npm-artifact checks require their own environments;
a successful TypeScript test run does not replace them.
