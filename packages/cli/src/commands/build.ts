import { basename, dirname, extname, relative, resolve } from 'node:path';
import * as ts from 'typescript';
import { compileTypeScriptProject, type TypeScriptProjectResult } from '../../../compiler/src/index.js';
import type { CliIO } from '../index.js';
import { reportCssDiagnostics, validateWorkspaceConfig } from '../validation.js';

export type BuildIO = Pick<CliIO, 'readFile' | 'writeFile' | 'mkdir' | 'listFiles' | 'run' | 'stdout' | 'stderr' | 'copyFile' | 'compileTypeScript'>;

interface WorkspaceProject {
  readonly projectType: string;
  readonly root: string;
  readonly sourceRoot: string;
  readonly outputPath: string;
  readonly tsConfig?: string;
  readonly styles?: readonly string[];
  readonly assets?: readonly string[];
}

const usage = 'Usage: gef build [project]';

/**
 * Integrated builder, the GEF counterpart of `ng build` with `@angular/build:application`:
 * reads `gef.json`, compiles TypeScript with ahead-of-time component templates, then
 * compiles global styles and copies assets into the project's `outputPath`.
 *
 * Without `gef.json` (for example in the GEF repository itself) it runs `npm run build`.
 */
export async function runBuild(args: readonly string[], io: BuildIO): Promise<number> {
  if (args.length > 1 || args.some((item) => item.startsWith('-'))) {
    io.stderr(usage);
    return 2;
  }
  let source: string;
  try {
    source = await io.readFile(resolve('gef.json'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      io.stderr(`Invalid project configuration: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }
    if (args.length > 0) {
      io.stderr('gef build <project> requires a gef.json workspace.');
      return 2;
    }
    return runNpmBuild(io);
  }
  const error = validateWorkspaceConfig(source);
  if (error) {
    io.stderr(`Invalid project configuration: ${error}`);
    return 2;
  }
  const workspace = JSON.parse(source) as { defaultProject?: string; projects: Record<string, WorkspaceProject> };
  const name = args[0] ?? workspace.defaultProject ?? Object.keys(workspace.projects)[0]!;
  const project = workspace.projects[name];
  if (!project || !Object.hasOwn(workspace.projects, name)) {
    io.stderr(`Unknown project "${name}" in gef.json.`);
    return 2;
  }
  const optionError = validateBuildOptions(project);
  if (optionError) {
    io.stderr(`Invalid project configuration: project "${name}" ${optionError}`);
    return 2;
  }

  const root = resolve(project.root);
  const outputPath = resolve(project.outputPath);
  const configFilePath = resolve(root, project.tsConfig ?? 'tsconfig.json');
  io.stdout(`Building ${project.projectType} project "${name}" into ${relative(process.cwd(), outputPath) || '.'}`);

  const compile = io.compileTypeScript ?? compileTypeScriptProject;
  let result: TypeScriptProjectResult;
  try {
    result = compile({ configFilePath, outDir: outputPath, aot: true });
  } catch (failure) {
    io.stderr(`TypeScript compilation failed: ${failure instanceof Error ? failure.message : String(failure)}`);
    return 1;
  }
  if (result.diagnostics.length > 0) {
    io.stderr(ts.formatDiagnostics(result.diagnostics, {
      getCanonicalFileName: (fileName) => fileName,
      getCurrentDirectory: () => process.cwd(),
      getNewLine: () => '\n',
    }).trimEnd());
  }
  if (!result.success) return 1;
  io.stdout(`  TypeScript: ${result.emittedFiles.length} files emitted, ${result.compiledComponents ?? 0} component templates compiled (AOT).`);

  for (const style of project.styles ?? []) {
    const status = await buildStyle(resolve(style), outputPath, io);
    if (status !== 0) return status;
  }
  let copied = 0;
  for (const asset of project.assets ?? []) {
    try {
      copied += await copyAsset(resolve(asset), resolve(project.sourceRoot), outputPath, io);
    } catch (failure) {
      io.stderr(`Unable to copy asset "${asset}": ${failure instanceof Error ? failure.message : String(failure)}`);
      return 2;
    }
  }
  if ((project.styles?.length ?? 0) > 0 || copied > 0) {
    io.stdout(`  Styles: ${project.styles?.length ?? 0}, assets: ${copied} files.`);
  }
  io.stdout('Build complete.');
  return 0;
}

function runNpmBuild(io: BuildIO): number {
  const result = io.run('npm', ['run', 'build']);
  if (result.output) io.stdout(result.output.trimEnd());
  return result.status === 0 ? 0 : 1;
}

function isSafePath(path: unknown): path is string {
  return typeof path === 'string' && path.trim() !== '' && !path.includes('\\') && !path.startsWith('/')
    && !/^[A-Za-z]:/.test(path) && !path.split('/').some((part) => part === '..');
}

function validateBuildOptions(project: WorkspaceProject): string | undefined {
  if (project.tsConfig !== undefined && !isSafePath(project.tsConfig)) return 'tsConfig must be a safe workspace-relative path.';
  for (const field of ['styles', 'assets'] as const) {
    const value = project[field];
    if (value === undefined) continue;
    if (!Array.isArray(value) || !value.every(isSafePath)) return `${field} must be an array of safe workspace-relative paths.`;
  }
  return undefined;
}

async function buildStyle(input: string, outputPath: string, io: BuildIO): Promise<number> {
  const extension = extname(input).toLowerCase();
  const output = resolve(outputPath, basename(input, extension) + '.css');
  await io.mkdir(dirname(output));
  if (extension === '.scss' || extension === '.sass') {
    const result = io.run('npx', ['sass', '--no-source-map', input, output]);
    if (result.status !== 0) {
      io.stderr(result.output || `Sass failed to compile ${input}. Install project dependencies.`);
      return 1;
    }
  } else if (extension === '.css') {
    await io.writeFile(output, await io.readFile(input));
  } else {
    io.stderr(`Unsupported stylesheet "${input}": use .scss, .sass or .css.`);
    return 2;
  }
  const css = await io.readFile(output);
  return reportCssDiagnostics(css, output, io.stderr) > 0 ? 1 : 0;
}

async function copyAsset(input: string, sourceRoot: string, outputPath: string, io: BuildIO): Promise<number> {
  let files: string[];
  try {
    files = await io.listFiles(input);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOTDIR') throw error;
    files = [input];
  }
  // Like Angular, an asset folder keeps its name; paths under sourceRoot keep their relative layout.
  const base = relative(sourceRoot, input).startsWith('..') ? dirname(input) : sourceRoot;
  for (const file of files) {
    const target = resolve(outputPath, relative(base, file));
    await io.mkdir(dirname(target));
    if (io.copyFile) await io.copyFile(file, target);
    else await io.writeFile(target, await io.readFile(file));
  }
  return files.length;
}
