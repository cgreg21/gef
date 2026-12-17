import { dirname, resolve } from 'node:path';
import * as ts from 'typescript';
import { compileComponentsAot, type ComponentAotOptions } from './aot.js';
import { createRelativeSpecifierTransformer } from './specifiers.js';

export interface TypeScriptProjectOptions {
  configFilePath?: string;
  outDir?: string;
  /**
   * Ahead-of-time component compilation (default: enabled). Each `@Component` template is
   * validated and compiled into the emitted class, as Angular's compiler does; pass `false`
   * to emit plain TypeScript output.
   */
  aot?: boolean | ComponentAotOptions;
  /**
   * Appends the output extension to extensionless relative imports (default: enabled), so
   * sources can import `./app/app.component` as in Angular while GJS and Node.js load
   * `./app/app.component.js`.
   */
  rewriteRelativeImports?: boolean;
}

export interface TypeScriptProjectResult {
  success: boolean;
  emittedFiles: string[];
  /** Number of component templates compiled ahead of time. */
  compiledComponents?: number;
  diagnostics: readonly ts.Diagnostic[];
}

export function compileTypeScriptProject(
  options: TypeScriptProjectOptions = {},
): TypeScriptProjectResult {
  const configFilePath = resolve(options.configFilePath ?? 'tsconfig.json');
  const config = ts.readConfigFile(configFilePath, ts.sys.readFile);

  if (config.error) {
    return { success: false, emittedFiles: [], diagnostics: [config.error] };
  }

  const parsed = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    dirname(configFilePath),
    undefined,
    configFilePath,
  );

  if (parsed.errors.length > 0) {
    return { success: false, emittedFiles: [], diagnostics: parsed.errors };
  }

  const compilerOptions: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: false,
    noEmitOnError: true,
    emitDeclarationOnly: false,
    declaration: false,
    declarationMap: false,
    ...(options.outDir ? { outDir: resolve(options.outDir) } : {}),
  };
  const program = ts.createProgram(parsed.fileNames, compilerOptions);
  const diagnostics = [...ts.getPreEmitDiagnostics(program)];

  if (diagnostics.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)) {
    return { success: false, emittedFiles: [], diagnostics };
  }

  const aot = options.aot === false
    ? undefined
    : compileComponentsAot(program, parsed.fileNames, options.aot === true || options.aot === undefined ? {} : options.aot);
  if (aot && aot.diagnostics.length > 0) {
    diagnostics.push(...aot.diagnostics);
    if (aot.diagnostics.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)) {
      return { success: false, emittedFiles: [], diagnostics };
    }
  }

  const emittedFiles: string[] = [];
  const emit = program.emit(undefined, (fileName, content) => {
    ts.sys.writeFile(fileName, content);
    emittedFiles.push(fileName);
  }, undefined, false, {
    before: [
      ...(aot ? [aot.transformer] : []),
      ...(options.rewriteRelativeImports === false ? [] : [createRelativeSpecifierTransformer(program)]),
    ],
  });
  diagnostics.push(...emit.diagnostics);

  return {
    ...(aot ? { compiledComponents: aot.components.length } : {}),
    success: !emit.emitSkipped
      && !diagnostics.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error),
    emittedFiles,
    diagnostics,
  };
}
