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

export function fingerprint(diagnostics) {
  return diagnostics.map(({ code, message, text }) => JSON.stringify([code, message, text])).sort();
}
