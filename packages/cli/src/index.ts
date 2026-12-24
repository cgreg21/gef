#!/usr/bin/env node
import { access, copyFile, readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { generationUsage } from './generation/options.js';
import { runGenerate } from './commands/generate.js';
import { runNew } from './commands/new.js';
import { runDoctor } from './commands/doctor.js';
import { runStyles } from './commands/styles.js';
import { runWorkspaceCommand } from './commands/workspace.js';
import { runBuild } from './commands/build.js';
import type { TypeScriptProjectOptions, TypeScriptProjectResult } from '../../compiler/src/index.js';
import { runEgoCheck } from './commands/ego-check.js';
import { runWidgetCheck } from './commands/widget-check.js';
import { runWidgetRelease } from './commands/widget-release.js';
import { runTemplateCommand } from './commands/template.js';
import { runCompileTypeScript } from './commands/compile-ts.js';
import { runCompileNative } from './commands/compile-native.js';

export interface CliIO {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  listFiles(path: string): Promise<string[]>;
  fileExists?(path: string): Promise<boolean>;
  run(command: string, args: readonly string[]): { status: number | null; output: string };
  /** Copies a file byte for byte (assets). Falls back to readFile/writeFile when absent. */
  copyFile?(source: string, target: string): Promise<void>;
  /** TypeScript + AOT compiler used by `gef build`; replaceable in tests. */
  compileTypeScript?(options: TypeScriptProjectOptions): TypeScriptProjectResult;
  stdout(message: string): void;
  stderr(message: string): void;
}

const defaultIO: CliIO = {
  readFile: (path) => readFile(path, 'utf8'),
  writeFile: (path, content) => writeFile(path, content, 'utf8'),
  fileExists: async (path) => access(path).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  }),
  mkdir: async (path) => mkdir(path, { recursive: true }).then(() => undefined),
  listFiles: async (directory) => {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.map((entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? defaultIO.listFiles(path) : [path];
    }));
    return nested.flat();
  },
  run: (command, args) => {
    let executable = command;
    let argv = [...args];
    if (process.platform === 'win32' && (command === 'npm' || command === 'npx')) {
      const npmPath = process.env.npm_execpath;
      const bin = npmPath && basename(npmPath) === 'npm-cli.js' ? dirname(npmPath) : resolve(dirname(process.execPath), 'node_modules/npm/bin');
      executable = process.execPath;
      argv = [resolve(bin, `${command}-cli.js`), ...argv];
    }
    const result = spawnSync(executable, argv, { encoding: 'utf8' });
    return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}` };
  },
  copyFile: (source, target) => copyFile(source, target),
  stdout: (message) => process.stdout.write(`${message}\n`),
  stderr: (message) => process.stderr.write(`${message}\n`),
};

const usage = `GEF - GNOME Extension Framework

Usage:
  gef check <template.gtpl>
  gef compile <template.gtpl> [output.js]
  gef compile-ts [tsconfig.json] [--project tsconfig.json] [--out-dir directory]
  gef compile-native <view.gtpl> [output-file] [--native-source file.c] [--callback method=symbol]
  gef styles <input.scss> [output.css]
  ${generationUsage.new}
  ${generationUsage.generate}
  gef build [project]
  gef test
  gef package
  gef watch
  gef doctor
  gef ego-check <staged-extension-directory>
  gef widget-check [g-os-widget-directory]
  gef widget-release
  gef --help

Commands:
  check      Parse, lower and validate a GTPL template.
  compile    Emit a JavaScript render-function module.
  compile-ts Compile a TypeScript project and report type diagnostics.
  compile-native Compile a static GTK4 view to a Rust-backed native executable (experimental).
  styles     Compile SCSS and validate GNOME theme CSS compatibility.
  new        Create a Node-GTK application, GNOME Shell extension or g-os widget project.
  generate   Generate a component, directive, service or pipe.
  build      Build a gef.json project: TypeScript with AOT templates, styles and assets.
  test       Run the current project test suite.
  package    Package the current extension or native application for this host.
  watch      Rebuild and restage examples when source files change.
  doctor     Check Node.js, Sass and native GNOME prerequisites.
  ego-check  Validate a staged extension against basic EGO requirements.
  widget-check Validate a g-os widget project or staged package (widget.json and files).
  widget-release Zip the staged g-os widget for a release and print its widgets.lock.json entry.

Components only import TypeScript modules: gef build compiles their templates ahead of time.`;

export async function runCli(args: readonly string[] = process.argv.slice(2), io: CliIO = defaultIO): Promise<number> {
  const [command, inputArg, outputArg] = args;
  if (!command || command === '--help' || command === '-h') {
    io.stdout(usage);
    return 0;
  }

  if (command === 'ego-check') return runEgoCheck(inputArg, io);
  if (command === 'widget-check') return runWidgetCheck(inputArg, io);
  if (command === 'widget-release') return runWidgetRelease(io);
  if (command === 'doctor') return runDoctor(io);

  if (command === 'build') return runBuild(args.slice(1), io);
  if (command === 'test' || command === 'package' || command === 'watch') {
    return runWorkspaceCommand(command, io);
  }

  if (command === 'compile-ts') return runCompileTypeScript(args.slice(1), io);
  if (command === 'compile-native') return runCompileNative(args.slice(1), io);

  if (command === 'styles') return runStyles(inputArg, outputArg, io);

  if (command === 'new') return runNew(args.slice(1), io);

  if (command === 'generate') return runGenerate(args.slice(1), io);

  if (command === 'check' || command === 'compile') return runTemplateCommand(command, inputArg, outputArg, io, usage);

  io.stderr(`Unknown command: ${command}\n\n${usage}`);
  return 2;
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  runCli().then((code) => { process.exitCode = code; });
}
