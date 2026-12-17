import { basename } from 'node:path';
import * as ts from 'typescript';

const OUTPUT_EXTENSIONS: Readonly<Record<string, string>> = {
  '.ts': '.js', '.tsx': '.js', '.js': '.js', '.jsx': '.js',
  '.mts': '.mjs', '.mjs': '.mjs', '.cts': '.cjs', '.cjs': '.cjs',
};

function isRelative(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../') || specifier === '.' || specifier === '..';
}

/**
 * Rewrites extensionless relative module specifiers to the file the emitted JavaScript loads.
 *
 * Like an Angular application, GEF sources import local files by name only
 * (`import { AppComponent } from './app/app.component'`). GJS and Node.js ESM need the full
 * path at run time, so the build appends the output extension (`./app/app.component.js`) or
 * the index file (`./shared` → `./shared/index.js`). Specifiers that already have an
 * extension, package specifiers, `gi://` and `resource:///` imports are left unchanged.
 */
export function createRelativeSpecifierTransformer(program: ts.Program): ts.TransformerFactory<ts.SourceFile> {
  const options = program.getCompilerOptions();
  const host = ts.createCompilerHost(options);
  const rewrite = (specifier: string, containingFile: string): string | undefined => {
    if (!isRelative(specifier)) return undefined;
    const last = basename(specifier);
    // `app.component` has no module extension; `app.component.js` or `data.json` do.
    if (/\.(?:[cm]?[jt]sx?|json)$/i.test(last)) return undefined;
    const resolved = ts.resolveModuleName(specifier, containingFile, options, host).resolvedModule;
    if (!resolved || resolved.isExternalLibraryImport) return undefined;
    const file = resolved.resolvedFileName;
    if (file.endsWith('.d.ts') || file.endsWith('.d.mts') || file.endsWith('.d.cts')) return undefined;
    const extension = Object.keys(OUTPUT_EXTENSIONS).find((item) => file.endsWith(item));
    if (!extension) return undefined;
    const output = OUTPUT_EXTENSIONS[extension]!;
    const stem = basename(file, extension);
    const trimmed = specifier.replace(/\/+$/, '');
    return stem === 'index' && basename(trimmed) !== 'index' ? `${trimmed}/index${output}` : `${trimmed}${output}`;
  };

  return (context) => {
    const { factory } = context;
    return (sourceFile) => {
      const literal = (node: ts.Expression): ts.StringLiteral | undefined => {
        if (!ts.isStringLiteral(node)) return undefined;
        const next = rewrite(node.text, sourceFile.fileName);
        if (next === undefined) return undefined;
        const original = ts.getOriginalNode(node);
        const singleQuote = original.pos >= 0 && sourceFile.text.slice(original.getStart(sourceFile), original.end).startsWith("'");
        return factory.createStringLiteral(next, singleQuote);
      };
      const visit = (node: ts.Node): ts.Node => {
        if (ts.isImportDeclaration(node)) {
          const specifier = literal(node.moduleSpecifier);
          if (specifier) return factory.updateImportDeclaration(node, node.modifiers, node.importClause, specifier, node.attributes);
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
          const specifier = literal(node.moduleSpecifier);
          if (specifier) return factory.updateExportDeclaration(node, node.modifiers, node.isTypeOnly, node.exportClause, specifier, node.attributes);
        } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length > 0) {
          const specifier = literal(node.arguments[0]!);
          if (specifier) return factory.updateCallExpression(node, node.expression, node.typeArguments, [specifier, ...node.arguments.slice(1)]);
        }
        return ts.visitEachChild(node, visit, context);
      };
      return ts.visitNode(sourceFile, visit) as ts.SourceFile;
    };
  };
}
