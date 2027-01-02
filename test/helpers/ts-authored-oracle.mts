// Independent, test-only oracle. Uses only the installed pinned TypeScript
// compiler and its standard-library bytes, never the product compiler host.
// It deliberately does not normalize AST nodes, diagnostics, or source ranges.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import type { AuthoredDiagnostic, AuthoredUnit, Utf16Span } from "./test-types.mts";

assert.equal(ts.version, "5.9.3");
export const CHECK_MODE = "isolated-es2022-esnext-strict";
export const RUNTIME_MODES = Object.freeze(["es2015-cjs-assign", "es2022-cjs-define"] as const);
type RuntimeMode = (typeof RUNTIME_MODES)[number];
const modes = Object.freeze({
  "es2015-cjs-assign": Object.freeze({ target: ts.ScriptTarget.ES2015, module: ts.ModuleKind.CommonJS, strict: true, useDefineForClassFields: false }),
  "es2022-cjs-define": Object.freeze({ target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, strict: true, useDefineForClassFields: true }),
});
const compileOptions = Object.freeze({
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleDetection: ts.ModuleDetectionKind.Legacy,
  strict: true, noEmit: true, noResolve: true, skipLibCheck: true, types: Object.freeze([] as string[]), lib: Object.freeze(["lib.es2022.d.ts"]),
});
const libDirectory = dirname(ts.getDefaultLibFilePath({}));
const libText = new Map<string, string>();
function library(name: string, options: { target: ts.ScriptTarget }, files: Map<string, ts.SourceFile>) {
  assert.match(name, /^lib(?:\.[a-z0-9]+)+\.d\.ts$/i, "unexpected compiler library reference");
  if (files.has(name)) return;
  if (!libText.has(name)) libText.set(name, readFileSync(join(libDirectory, name), "utf8"));
  const text = libText.get(name);
  if (typeof text !== "string") assert.fail("missing compiler library text");
  const file = ts.createSourceFile(name, text, options.target, true, ts.ScriptKind.TS);
  files.set(name, file);
  for (const reference of file.libReferenceDirectives) library("lib." + reference.fileName + ".d.ts", options, files);
}
function diagnostic(d: ts.Diagnostic): AuthoredDiagnostic {
  const start = d.start ?? 0, end = start + (d.length ?? 0);
  return { code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, "\n"), text: d.file?.text.slice(start, end) ?? "", start, end };
}

export function compileAuthored(source: string, mode: string): AuthoredUnit {
  assert.equal(typeof source, "string"); assert.equal(mode, CHECK_MODE);
  const options = { ...compileOptions, types: [...compileOptions.types], lib: [...compileOptions.lib] };
  const name = "input.ts", file = ts.createSourceFile(name, source, options.target, true, ts.ScriptKind.TS), files = new Map([[name, file]]);
  library(options.lib[0], options, files);
  const host: ts.CompilerHost = {
    getSourceFile: n => files.get(n), getDefaultLibFileName: () => options.lib[0],
    getCurrentDirectory: () => "", getCanonicalFileName: n => n, useCaseSensitiveFileNames: () => true, getNewLine: () => "\n",
    fileExists: n => files.has(n), readFile: n => files.get(n)?.text,
    writeFile: () => assert.fail("Independent analysis cannot emit files"),
  };
  const program = ts.createProgram([name], options, host);
  assert.deepEqual(program.getOptionsDiagnostics().map(diagnostic), []);
  assert.deepEqual(program.getGlobalDiagnostics().map(diagnostic), []);
  const syntax = program.getSyntacticDiagnostics(file).map(diagnostic);
  // Syntactic and semantic phases are intentionally separate, and the
  // semantic phase is never presented as checked on syntactically invalid text.
  const semantic = syntax.length ? null : program.getSemanticDiagnostics(file).map(diagnostic);
  const nodes: ts.Node[] = []; (function visit(n: ts.Node) { nodes.push(n); ts.forEachChild(n, visit); })(file);
  return { source, mode, file, checker: program.getTypeChecker(), syntax, semantic, nodes };
}

type RawAst = [ts.SyntaxKind, { declarationFlags?: number; isTypeOnly?: boolean; phaseModifier?: unknown }, RawAst[] | string];
export function rawAst(node: ts.Node, file: ts.SourceFile): RawAst {
  // forEachChild stops at the first truthy callback result. The block
  // callback must not return Array.push's length.
  const children: RawAst[] = []; ts.forEachChild(node, child => { children.push(rawAst(child, file)); });
  // These parser syntax discriminants are not child nodes (let/const/using,
  // import/export type and phase). Retain them instead of silently treating
  // different syntax as equal. Do not compare checker-mutated/cache flags.
  const syntax: RawAst[1] = {};
  if (ts.isVariableDeclarationList(node)) syntax.declarationFlags = node.flags & ts.NodeFlags.BlockScoped;
  if ("isTypeOnly" in node) syntax.isTypeOnly = Boolean(node.isTypeOnly);
  if ("phaseModifier" in node) syntax.phaseModifier = node.phaseModifier ?? null;
  return [node.kind, syntax, children.length ? children : node.getText(file)];
}
// This is the raw compiler node-kind tree with syntax discriminants and exact
// leaf text; trivia and source offsets are separate observations.
// ParenthesizedExpression nodes remain in the tree. Empty inputs cannot
// certify a positive authored probe.
export function assertRawAstEqual(a: AuthoredUnit, b: AuthoredUnit) {
  assert.ok(a?.file?.statements.length && b?.file?.statements.length, "positive authored AST must be nonempty");
  assert.deepEqual(rawAst(a.file, a.file), rawAst(b.file, b.file));
}
export function assertPhaseDiagnostics(unit: AuthoredUnit, { syntax, semantic }: { syntax: AuthoredDiagnostic[]; semantic: AuthoredDiagnostic[] | null }) {
  assert.ok(Array.isArray(syntax), "explicit expected syntax phase");
  assert.ok(semantic === null || Array.isArray(semantic), "explicit expected semantic phase");
  assert.deepEqual(unit.syntax, syntax); assert.deepEqual(unit.semantic, semantic);
}
export function assertDiagnosticIdentity(a: AuthoredUnit, b: AuthoredUnit) {
  assert.ok(a.semantic !== null && b.semantic !== null, "semantic phases required");
  assert.deepEqual(a.syntax, []); assert.deepEqual(b.syntax, []);
  const identity = (unit: AuthoredUnit) => {
    assert.ok(unit.semantic !== null);
    return unit.semantic.map(({ code, message, text }) => [code, message, text]);
  };
  assert.deepEqual(identity(a), identity(b));
}
export function exactSpan(unit: AuthoredUnit, node: ts.Node): Utf16Span {
  assert.equal(node.getSourceFile(), unit.file, "node must belong to this authored compiler unit");
  return { start: node.getStart(unit.file), end: node.end };
}
function checkedSpan(unit: AuthoredUnit, range: Utf16Span) {
  assert.ok(range && Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end) && range.start >= 0 && range.end > range.start && range.end <= unit.source.length, "nonempty UTF16 half-open authored span required");
}
function only<T>(items: T[], label: string): T {
  assert.equal(items.length, 1, label + ": expected exactly one, got " + items.length);
  const item = items[0];
  assert.ok(item !== undefined);
  return item;
}
export function exactNodeAt(unit: AuthoredUnit, range: Utf16Span, predicate: (node: ts.Node) => boolean) {
  checkedSpan(unit, range); assert.equal(typeof predicate, "function");
  return only(unit.nodes.filter(n => predicate(n) && n.getStart(unit.file) === range.start && n.end === range.end), "compiler node at exact UTF16 range");
}
export function assertExactSpan(unit: AuthoredUnit, node: ts.Node, range: Utf16Span) {
  checkedSpan(unit, range); assert.deepEqual(exactSpan(unit, node), range);
  assert.equal(unit.source.slice(range.start, range.end), node.getText(unit.file));
}
export function assertDeclaration(unit: AuthoredUnit, token: ts.Node, kind: ts.SyntaxKind, range: Utf16Span, { lane = "identifier", owner = "declaration" }: { lane?: string; owner?: string } = {}) {
  assert.ok(ts.isIdentifier(token)); assert.equal(token.getSourceFile(), unit.file);
  assert.ok(["identifier", "shorthand-value"].includes(lane));
  if (lane === "shorthand-value") assert.ok(ts.isShorthandPropertyAssignment(token.parent) && token.parent.name === token);
  const symbol = lane === "shorthand-value" && ts.isShorthandPropertyAssignment(token.parent) ? unit.checker.getShorthandAssignmentValueSymbol(token.parent) : unit.checker.getSymbolAtLocation(token);
  const declaration = only(symbol?.declarations ?? [], "compiler declaration"); assert.equal(declaration.kind, kind);
  // Explicitly choose a known container only when the IR owns a different
  // AST boundary (e.g. BindingElement target token). No contains fallback.
  let node: ts.Node = declaration;
  if (owner === "binding-name") {
    assert.ok(ts.isBindingElement(declaration) && ts.isIdentifier(declaration.name), "expected actual binding name");
    node = declaration.name;
  } else if (owner === "variable-statement") {
    assert.ok(ts.isVariableDeclaration(declaration) && ts.isVariableDeclarationList(declaration.parent) && ts.isVariableStatement(declaration.parent.parent), "expected actual variable statement");
    node = declaration.parent.parent;
  } else assert.equal(owner, "declaration", "unsupported declaration boundary");
  assertExactSpan(unit, node, range);
  return declaration;
}
export function assertReceiverOwner(unit: AuthoredUnit, token: ts.Node, range: Utf16Span) {
  assert.equal(token.getSourceFile(), unit.file); assert.equal(token.kind, ts.SyntaxKind.ThisKeyword);
  let owner: ts.Node | undefined = token.parent;
  while (owner && (!ts.isFunctionLike(owner) || ts.isArrowFunction(owner))) owner = owner.parent;
  assert.ok(owner && "body" in owner && owner.body, "actual ordinary receiver owner required"); assertExactSpan(unit, owner, range);
  return owner;
}

// Only trusted, hand-authored test strings or their emitted counterparts are
// executable here. Never use on a third-party/frozen corpus, arbitrary input
// or downloaded source. The import guard is not a security sandbox.
export function executeAuthored(source: string, mode: string): Record<string, unknown> {
  assert.equal(typeof source, "string"); assert.ok(Object.hasOwn(modes, mode), "explicit supported runtime mode required");
  if (mode !== "es2015-cjs-assign" && mode !== "es2022-cjs-define") assert.fail("explicit supported runtime mode required");
  const options = modes[mode], file = ts.createSourceFile("input.ts", source, options.target, true, ts.ScriptKind.TS);
  assert.ok(file.statements.length, "authored runtime source must be nonempty");
  (function inspect(n: ts.Node) {
    assert.ok(!ts.isImportDeclaration(n) && !ts.isImportEqualsDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier) && !(ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword), "authored execution must not load modules");
    ts.forEachChild(n, inspect);
  })(file);
  const emitted = ts.transpileModule(source, { fileName: "input.ts", compilerOptions: options, reportDiagnostics: true });
  assert.deepEqual((emitted.diagnostics ?? []).map(diagnostic), []);
  assert.ok(emitted.outputText.length, "nonempty compiler output required");
  const exports: Record<string, unknown> = {};
  new Function("exports", "require", emitted.outputText)(exports, () => assert.fail("authored execution cannot load modules"));
  assert.ok(Object.keys(exports).length, "authored runtime probe needs an actual export");
  return exports;
}
export function assertRuntimeTrace(actual: unknown, expected: unknown) {
  assert.ok(Array.isArray(actual) && actual.length > 0 && Array.isArray(expected) && expected.length > 0, "nonempty observed and expected runtime trace required");
  assert.deepEqual(actual, expected);
}
