import { resolve } from 'node:path';
import type { CliIO } from '../index.js';
import { validateWorkspaceConfig } from '../validation.js';

type WorkspaceCommand = 'test' | 'package' | 'watch';

export async function runWorkspaceCommand(
  command: WorkspaceCommand,
  io: Pick<CliIO, 'readFile' | 'run' | 'stdout' | 'stderr'>,
): Promise<number> {
  try {
    const error = validateWorkspaceConfig(await io.readFile(resolve('gef.json')));
    if (error) throw new Error(error);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      io.stderr(`Invalid project configuration: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }
  }

  let scripts: string[][];
  let packageShellExtensionProject = false;
  if (command === 'test') scripts = [['test']];
  else if (command === 'watch') scripts = [['dev:watch']];
  else {
    // `gef package` is the whole packaging step of an extension project: a package script that only calls it
    // (as generated projects declare) would recurse, so the extension is packaged here after the build.
    let packageScript: string | undefined;
    try {
      const project = JSON.parse(await io.readFile(resolve('package.json'))) as { scripts?: { package?: string } };
      packageScript = project.scripts?.package;
    } catch {
      packageScript = undefined;
    }
    if (packageScript && packageScript !== 'gef package') {
      scripts = [['npm', 'run', 'package']];
    } else if (await isShellExtensionProject(io)) {
      scripts = [['npm', 'run', 'build']];
      packageShellExtensionProject = true;
    } else {
      scripts = [['npm', 'run', 'build'], ['npm', 'run', 'package:example']];
    }
  }

  for (const script of scripts) {
    const executable = script[0]!;
    const scriptArgs = script.slice(1);
    const result = executable === 'node-gtk'
      ? io.run('npx', ['--no-install', 'node-gtk', ...scriptArgs])
      : io.run(executable === 'npm' ? executable : 'npm', executable === 'npm' ? scriptArgs : ['run', executable]);
    if (result.output) io.stdout(result.output.trimEnd());
    if (result.status !== 0) return 1;
  }
  if (packageShellExtensionProject) {
    // Packaging runs in this process: the framework's packager is shipped next to the CLI.
    const { packageShellExtension } = await import('../../../../scripts/package-shell.mjs');
    await packageShellExtension();
  }
  return 0;
}

async function isShellExtensionProject(io: Pick<CliIO, 'readFile'>): Promise<boolean> {
  try {
    const config = JSON.parse(await io.readFile(resolve('gef.json'))) as { defaultProject?: string; projects?: Record<string, { projectType?: string }> };
    const project = config.defaultProject ? config.projects?.[config.defaultProject] : undefined;
    return project?.projectType === 'extension';
  } catch {
    return false;
  }
}
