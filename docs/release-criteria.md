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

The GTK4 C backend is experimental. It compiles supported static GTPL views and
links explicitly supplied C callbacks. It does not translate TypeScript method
bodies or implement general reactive native bindings. Its progress is tracked
separately from the GJS and Node-GTK release gates.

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
- Pass the experimental native backend's C-to-ELF check when it is included in
  the package. Describe its limits explicitly.
- Verify that the release tag matches the package version and document breaking
  changes, prerequisites and known limitations before publishing.

Repository-based generation tests and package-install smoke tests each cover
part of this chain. Treat the full installed-package workflow as a release gate
until a single end-to-end job proves it.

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

The native C compiler does not need to be stable for the Node-GTK/GJS framework
to leave alpha, provided it remains explicitly experimental and its exports and
documentation make that status clear.

## Local checks

```sh
npm run check
npm run build:kitchen-sink
npm run test:node-gtk:availability
node --import node-gtk/register tests/node-gtk/kitchen-sink-smoke.mjs
```

On Linux without a display, run the final command under `xvfb-run -a`.
GTK, GNOME Shell, packaging and npm-artifact checks require their own environments;
a successful TypeScript test run does not replace them.
