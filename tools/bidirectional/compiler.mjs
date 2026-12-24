import { ts, readLib } from "./platform.mjs";

if (ts.version !== "5.9.3") throw Error("Lira source analysis requires TypeScript 5.9.3");

const options = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  moduleDetection: ts.ModuleDetectionKind.Legacy,
  strict: true, noEmit: true, noResolve: true, skipLibCheck: true,
  types: [], lib: ["lib.es2022.d.ts"],
};
const input = "input.ts";
const libs = new Map();

// Follow only references originating in the installed standard library.
function loadLib(name) {
  if (libs.has(name)) return;
  const text = readLib(name);
  const file = ts.createSourceFile(name, text, options.target, true);
  libs.set(name, file);
  for (const ref of file.libReferenceDirectives) loadLib("lib." + ref.fileName + ".d.ts");
}
loadLib("lib.es2022.d.ts");

export function librarySources() {
  return Object.fromEntries([...libs].map(([name, file]) => [name, file.text]));
}

export function diagnostic(d) {
  const start = d.start ?? 0;
  const end = start + (d.length ?? 0);
  return {
    code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    text: d.file?.text.slice(start, end) ?? "", start, end,
  };
}

export function compileUnit(source) {
  const file = ts.createSourceFile(input, source, options.target, true);
  const lookup = name => name === input ? file : libs.get(name);
  const host = {
    getSourceFile: lookup, getDefaultLibFileName: () => "lib.es2022.d.ts",
    getCurrentDirectory: () => "", getCanonicalFileName: name => name,
    useCaseSensitiveFileNames: () => true, getNewLine: () => "\n",
    fileExists: name => !!lookup(name), readFile: name => lookup(name)?.text,
    writeFile() { throw Error("Analysis cannot write files"); },
  };
  const program = ts.createProgram([input], options, host);
  const errors = [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
  if (errors.length) throw Error(errors.map(d => diagnostic(d).message).join("\n"));
  const syntax = program.getSyntacticDiagnostics(file).map(diagnostic);
  const diagnostics = syntax.length ? [] : program.getSemanticDiagnostics(file).map(diagnostic);
  return { file, checker: program.getTypeChecker(), syntax, diagnostics };
}

// Raw identity: code, message and exact source excerpt, with multiplicity.
export function fingerprint(diagnostics) {
  return diagnostics.map(({ code, message, text }) => JSON.stringify([code, message, text])).sort();
}

// LIRA-98: the printer writes every module specifier with double quotes, so
// `from './is.js'` comes back as `from "./is.js"` and a module-not-found
// diagnostic on it has a different excerpt for the same module. Only for
// those diagnostic codes, and only when the diagnostic spans exactly the
// string literal that is the module specifier of an import or export
// declaration in the parsed file (with the same raw text as the excerpt),
// the excerpt is replaced by the specifier's value and the declaration's
// syntax shape (kinds, names, literal values, type-only and phase flags; no
// quote style, positions or trivia). Every other diagnostic keeps its raw
// identity. Code, message and multiplicity always count.
const MODULE_NOT_FOUND = new Set([2307, 2792]);
function syntaxShape(n) {
  const shape = [n.kind];
  if (typeof n.text === "string") shape.push(n.text);
  if (n.isTypeOnly) shape.push("type-only");
  if (n.phaseModifier) shape.push(n.phaseModifier);
  ts.forEachChild(n, child => { shape.push(syntaxShape(child)); });
  return shape;
}
function specifierDeclaration(file, start, end) {
  let found = null;
  (function visit(n) {
    if (found || n.end < start || n.pos > end) return;
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) &&
        n.moduleSpecifier.getStart(file) === start && n.moduleSpecifier.end === end) { found = n; return; }
    ts.forEachChild(n, visit);
  })(file);
  return found;
}
export function diagnosticIdentity(d, file) {
  const declaration = MODULE_NOT_FOUND.has(d.code) ? specifierDeclaration(file, d.start, d.end) : null;
  if (declaration && declaration.moduleSpecifier.getText(file) === d.text) {
    return JSON.stringify([d.code, d.message, { moduleSpecifier: declaration.moduleSpecifier.text, declaration: syntaxShape(declaration) }]);
  }
  return JSON.stringify([d.code, d.message, d.text]);
}
// Canonical identity of the diagnostics of one source text, with multiplicity.
export function canonicalFingerprint(diagnostics, source) {
  const file = ts.createSourceFile(input, source, options.target, true);
  return diagnostics.map(d => diagnosticIdentity(d, file)).sort();
}
