import { dirname, resolve } from 'node:path';
import * as ts from 'typescript';
import { checkGtpl } from '../gtpl/check.js';
import { emitGtplTemplateWithSourceMap } from '../gtpl/codegen/template.js';
import { describeComponentDeclaration, type TypeScriptComponentDescriptor } from './components.js';

/** Diagnostic code used for AOT template errors reported through TypeScript diagnostics. */
export const AOT_TEMPLATE_DIAGNOSTIC = 99002;

export interface ComponentAotOptions {
  /** Report unknown element selectors; requires `nativeElements` for the target renderer. */
  readonly strictComponents?: boolean;
  readonly nativeElements?: readonly string[];
  /** Overrides template file contents by absolute path (tests, virtual file systems). */
  readonly templateSources?: Readonly<Record<string, string>>;
}

export interface CompiledComponentTemplate {
  readonly descriptor: TypeScriptComponentDescriptor;
  /** Absolute path of the external template, or of the declaring file for inline templates. */
  readonly templateFile: string;
  /** JavaScript render function expression: `(ctx, runtime) => ...`. */
  readonly renderSource: string;
}

export interface ComponentAotResult {
  readonly components: readonly CompiledComponentTemplate[];
  readonly diagnostics: readonly ts.Diagnostic[];
  /** Adds the compiled render function to each `@Component({...})` call; use as a `before` transformer. */
  readonly transformer: ts.TransformerFactory<ts.SourceFile>;
}

interface Entry {
  readonly declaration: ts.ClassDeclaration;
  readonly sourceFile: ts.SourceFile;
  readonly descriptor: TypeScriptComponentDescriptor;
}

/**
 * Ahead-of-time compilation of decorated components, the GEF counterpart of Angular's ngtsc:
 * reads each `template` / `templateUrl`, validates it against every component of the program,
 * and produces a transformer that embeds the generated render function in the emitted class.
 * Application code therefore only imports TypeScript modules; no generated view module is imported.
 */
export function compileComponentsAot(
  program: ts.Program,
  rootFileNames: readonly string[],
  options: ComponentAotOptions = {},
): ComponentAotResult {
  const checker = program.getTypeChecker();
  const roots = new Set(rootFileNames.map((name) => resolve(name)));
  const diagnostics: ts.Diagnostic[] = [];
  const entries: Entry[] = [];
  for (const sourceFile of program.getSourceFiles()) {
    if (sourceFile.isDeclarationFile || !roots.has(resolve(sourceFile.fileName))) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node)) {
        const descriptor = describeComponentDeclaration(node, sourceFile, diagnostics);
        if (descriptor) entries.push({ declaration: node, sourceFile, descriptor });
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  const definitions = entries.map(({ descriptor }) => ({
    selector: descriptor.selector,
    inputs: descriptor.inputs,
    outputs: descriptor.outputs,
  }));
  const compiled = new Map<ts.ClassDeclaration, string>();
  const components: CompiledComponentTemplate[] = [];
  for (const entry of entries) {
    const { descriptor, declaration, sourceFile } = entry;
    const templateFile = descriptor.templateUrl
      ? resolve(dirname(sourceFile.fileName), descriptor.templateUrl)
      : resolve(sourceFile.fileName);
    const source = descriptor.templateUrl
      ? options.templateSources?.[templateFile] ?? ts.sys.readFile(templateFile)
      : descriptor.template;
    if (source === undefined) {
      diagnostics.push(errorAt(sourceFile, declaration, `Template file "${descriptor.templateUrl}" of component "${descriptor.selector}" was not found (${templateFile}).`));
      continue;
    }
    const componentMembers = templateMembers(checker, declaration);
    const checked = checkGtpl(source, {
      componentMembers,
      components: definitions,
      ...(options.strictComponents !== undefined ? { strictComponents: options.strictComponents } : {}),
      ...(options.nativeElements ? { nativeElements: options.nativeElements } : {}),
    });
    if (checked.diagnostics.length > 0) {
      const templateSourceFile = descriptor.templateUrl
        ? ts.createSourceFile(templateFile, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.Unknown)
        : undefined;
      const templateStart = descriptor.templateUrl ? 0 : inlineTemplateStart(declaration, sourceFile);
      for (const item of checked.diagnostics) {
        const file = templateSourceFile ?? sourceFile;
        const start = templateStart === undefined ? declaration.getStart(sourceFile) : templateStart + item.span.start;
        diagnostics.push({
          category: ts.DiagnosticCategory.Error,
          code: AOT_TEMPLATE_DIAGNOSTIC,
          file,
          start,
          length: templateStart === undefined ? 0 : Math.max(0, item.span.end - item.span.start),
          messageText: `${item.code}: ${item.message} (component "${descriptor.selector}")`,
        });
      }
      continue;
    }
    const generated = emitGtplTemplateWithSourceMap(checked.nodes, {
      componentMembers,
      source: templateFile,
      sourceContent: source,
    });
    compiled.set(declaration, generated.code);
    components.push({ descriptor, templateFile, renderSource: generated.code });
  }

  const transformer: ts.TransformerFactory<ts.SourceFile> = (context) => {
    const { factory } = context;
    const visit = (node: ts.Node): ts.Node => {
      if (ts.isClassDeclaration(node)) {
        const original = ts.getOriginalNode(node);
        const render = ts.isClassDeclaration(original) ? compiled.get(original) : undefined;
        if (render !== undefined) return addRenderToDecorator(factory, node, render);
      }
      return ts.visitEachChild(node, visit, context);
    };
    return (sourceFile) => ts.visitNode(sourceFile, visit) as ts.SourceFile;
  };

  return { components, diagnostics, transformer };
}

function errorAt(sourceFile: ts.SourceFile, node: ts.Node, message: string): ts.Diagnostic {
  return {
    category: ts.DiagnosticCategory.Error,
    code: AOT_TEMPLATE_DIAGNOSTIC,
    file: sourceFile,
    start: node.getStart(sourceFile),
    length: node.getWidth(sourceFile),
    messageText: message,
  };
}

function componentCall(node: ts.ClassDeclaration): ts.CallExpression | undefined {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression;
    if (!ts.isCallExpression(call)) continue;
    const callee = call.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
    if (name === 'Component') return call;
  }
  return undefined;
}

function inlineTemplateStart(declaration: ts.ClassDeclaration, sourceFile: ts.SourceFile): number | undefined {
  const options = componentCall(declaration)?.arguments[0];
  if (!options || !ts.isObjectLiteralExpression(options)) return undefined;
  for (const property of options.properties) {
    if (ts.isPropertyAssignment(property) && property.name.getText(sourceFile) === 'template') {
      // Skip the opening quote or backtick.
      return property.initializer.getStart(sourceFile) + 1;
    }
  }
  return undefined;
}

/** Public and protected instance members, including inherited ones, as Angular allows in templates. */
function templateMembers(checker: ts.TypeChecker, declaration: ts.ClassDeclaration): string[] {
  const symbol = declaration.name ? checker.getSymbolAtLocation(declaration.name) : undefined;
  const type = symbol
    ? checker.getDeclaredTypeOfSymbol(symbol)
    : checker.getTypeAtLocation(declaration);
  return checker.getPropertiesOfType(type)
    .filter((property) => !property.getName().startsWith('#') && !(property.getDeclarations() ?? []).some((item) =>
      ts.canHaveModifiers(item) && (ts.getModifiers(item) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.PrivateKeyword)))
    .map((property) => property.getName());
}

function addRenderToDecorator(factory: ts.NodeFactory, node: ts.ClassDeclaration, render: string): ts.ClassDeclaration {
  const modifiers = node.modifiers?.map((modifier) => {
    if (!ts.isDecorator(modifier) || !ts.isCallExpression(modifier.expression)) return modifier;
    const call = modifier.expression;
    const callee = call.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
    const options = call.arguments[0];
    if (name !== 'Component' || !options || !ts.isObjectLiteralExpression(options)) return modifier;
    // The generated render function is plain ES2022 JavaScript; it is emitted verbatim.
    const renderProperty = factory.createPropertyAssignment('ɵrender', factory.createIdentifier(render));
    return factory.updateDecorator(modifier, factory.updateCallExpression(call, callee, call.typeArguments, [
      factory.updateObjectLiteralExpression(options, [...options.properties, renderProperty]),
      ...call.arguments.slice(1),
    ]));
  });
  return factory.updateClassDeclaration(node, modifiers, node.name, node.typeParameters, node.heritageClauses, node.members);
}
