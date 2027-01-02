// Generate .d.mts for converted api/*.mts into the pack stage. Hand-written
// declarations stay only while the matching source is still .mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { rewriteDeclarationSpecifiers } from "./emit-mts.mts";

if (ts.version !== "5.9.3") throw Error("Lira pack emit requires TypeScript 5.9.3");

const TYPE_ROOT = join(fileURLToPath(new URL("../", import.meta.url)), "node_modules/@types");

export function emitDeclarations(root: string, stage: string, files: string[]) {
  if (!files.length) return [];
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    declaration: true,
    emitDeclarationOnly: true,
    rewriteRelativeImportExtensions: false,
    allowImportingTsExtensions: true,
    verbatimModuleSyntax: true,
    strict: true,
    skipLibCheck: false,
    allowJs: true,
    checkJs: false,
    types: ["node"],
    typeRoots: [TYPE_ROOT],
    outDir: stage,
    rootDir: root,
  };
  const written: string[] = [];
  const host = ts.createCompilerHost(options);
  host.writeFile = (fileName, text) => {
    const rel = relative(stage, fileName).replaceAll("\\", "/");
    if (!rel.startsWith("api/") || !rel.endsWith(".d.mts") || rel.includes("..")) return;
    mkdirSync(dirname(fileName), { recursive: true });
    writeFileSync(fileName, rewriteDeclarationSpecifiers(text));
    written.push(rel);
  };
  const program = ts.createProgram(files, options, host);
  const emit = program.emit();
  const diagnostics = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics);
  if (emit.emitSkipped || diagnostics.length) {
    throw Error(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("\n") || "Declaration emit failed");
  }
  return written;
}
