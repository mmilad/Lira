// Transpile authored .mts to ESM .mjs and rewrite relative .mts specifiers.
import ts from "typescript";

if (ts.version !== "5.9.3") throw Error("Lira pack emit requires TypeScript 5.9.3");

export function transpileMts(file: string, source: string) {
  return ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      rewriteRelativeImportExtensions: true,
      verbatimModuleSyntax: true,
    },
  }).outputText;
}

export function rewriteMtsSpecifiers(text: string) {
  return text.replace(/(['"])(\.\.?\/[^'"]+)\1/g, (match: string, quote: string, spec: string) => {
    if (spec.endsWith(".d.mts") || !spec.endsWith(".mts")) return match;
    return quote + spec.slice(0, -4) + ".mjs" + quote;
  });
}

export const rewriteDeclarationSpecifiers = rewriteMtsSpecifiers;

export function relativeMtsSpecifier(text: string) {
  return [...text.matchAll(/(?:from\s+|import\s+)(['"])(\.\.?\/[^'"]+)\1/g)].some(([, , spec]) => spec.endsWith(".mts") && !spec.endsWith(".d.mts"));
}
