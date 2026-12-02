import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { UiNode } from '../../ir/ui.js';
import { emitGtkRust, type GtkRustOptions } from './emit.js';

export interface GtkNativeCompileOptions {
  outputFile: string;
  rustc?: string;
  cCompiler?: string;
  pkgConfig?: string;
  callbacks?: GtkRustOptions['callbacks'];
  nativeSources?: readonly string[];
}

export interface GtkNativeCompileResult {
  success: boolean;
  outputFile: string;
  diagnostics: readonly string[];
}

function commandFailure(result: ReturnType<typeof spawnSync>, fallback: string): string | undefined {
  if (!result.error && result.status === 0) return undefined;
  const stderr = typeof result.stderr === 'string' ? result.stderr.trim() : result.stderr.toString().trim();
  return result.error?.message ?? (stderr || fallback);
}

function rustLinkerArgs(flags: readonly string[]): string[] {
  return flags.flatMap((flag) => {
    if (flag.startsWith('-L')) return ['-L', `native=${flag.slice(2)}`];
    if (flag.startsWith('-l')) return ['-l', `dylib=${flag.slice(2)}`];
    return ['-C', `link-arg=${flag}`];
  });
}

/** Compile a static GTK4 UI tree to a native executable with Rust. */
export async function compileGtkNative(
  nodes: readonly UiNode[],
  options: GtkNativeCompileOptions,
): Promise<GtkNativeCompileResult> {
  const requestedOutputFile = resolve(options.outputFile);
  const outputFile = process.platform === 'win32' && extname(requestedOutputFile).toLowerCase() !== '.exe'
    ? `${requestedOutputFile}.exe`
    : requestedOutputFile;
  const generated = emitGtkRust(nodes, options.callbacks ? { callbacks: options.callbacks } : {});
  if (!generated.success) {
    return { success: false, outputFile, diagnostics: generated.diagnostics };
  }

  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), 'gef-gtk-rust-'));
    const sourceFile = join(directory, 'main.rs');
    await writeFile(sourceFile, generated.source, 'utf8');

    const pkgConfig = options.pkgConfig ?? 'pkg-config';
    const cflagsResult = spawnSync(pkgConfig, ['--cflags', 'gtk4'], { encoding: 'utf8' });
    const cflagsError = commandFailure(cflagsResult, 'Unable to find GTK4 development files with pkg-config.');
    if (cflagsError) return { success: false, outputFile, diagnostics: [cflagsError] };

    const libsResult = spawnSync(pkgConfig, ['--libs', 'gtk4'], { encoding: 'utf8' });
    const libsError = commandFailure(libsResult, 'Unable to find GTK4 link libraries with pkg-config.');
    if (libsError) return { success: false, outputFile, diagnostics: [libsError] };

    await mkdir(dirname(outputFile), { recursive: true });
    const cCompiler = options.cCompiler ?? 'cc';
    const objectFiles: string[] = [];
    for (const [index, nativeSource] of (options.nativeSources ?? []).entries()) {
      const objectFile = join(directory, `native-${index}.o`);
      const compilation = spawnSync(cCompiler, [
        '-c', nativeSource, '-o', objectFile,
        ...cflagsResult.stdout.trim().split(/\s+/).filter(Boolean),
      ], { encoding: 'utf8' });
      const compilationError = commandFailure(compilation, 'Native callback source compilation failed.');
      if (compilationError) return { success: false, outputFile, diagnostics: [compilationError] };
      objectFiles.push(objectFile);
    }

    const linkArgs = rustLinkerArgs(libsResult.stdout.trim().split(/\s+/).filter(Boolean));
    const compilation = spawnSync(options.rustc ?? 'rustc', [
      '--edition=2021', sourceFile, '-o', outputFile,
      ...objectFiles.flatMap((objectFile) => ['-C', `link-arg=${objectFile}`]),
      ...linkArgs,
    ], { encoding: 'utf8' });
    const compilationError = commandFailure(compilation, 'GTK4 Rust compilation failed.');
    if (compilationError) return { success: false, outputFile, diagnostics: [compilationError] };

    return { success: true, outputFile, diagnostics: [] };
  } catch (error) {
    return {
      success: false,
      outputFile,
      diagnostics: [error instanceof Error ? error.message : String(error)],
    };
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
