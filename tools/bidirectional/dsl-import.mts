import { hasNativeCatchPattern, hasNativeBigint, hasNativeRegex } from "./native-projections.mjs";
import { portableModuleSources } from "./module-spelling.mjs";
import { liraIssues } from "./issues.mjs";
import { TARGETS } from "../emitters.mjs";
import { equalData } from "./equal.mjs";
import { normalizeIr, reviewSource } from "../lira_parser.mts";
import { statement } from "./dsl-printer.mts";

function stripIds(value: any, parsed: any): any {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((child, i) => stripIds(child, parsed?.[i]));
  const derived = typeof value.id === "string" && typeof parsed?.id === "string";
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== "id" || !derived)
    .map(([k, v]) => [k, stripIds(v, parsed?.[k])]));
}

// An explicit void result and the Lira default mean the same thing.
function voidAsDefault(value: any): any {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(voidAsDefault);
  return Object.fromEntries(Object.entries(value)
    .filter(([k, v]) => !(k === "returns" && v === "void" && Array.isArray(value.params)))
    .map(([k, v]) => [k, voidAsDefault(v)]));
}

function verifyDSL(ir: any) {
  const lines = ["module " + ir.module.name];
  // LIRA-85: names the environment provides follow the module header.
  for (const x of ir.module.externals ?? []) lines.push(`external ${x.kind} ${x.name}`);
  // Attach the IR path of the node that cannot be printed.
  function write(nodes: any[], pad: string, base: string) {
    nodes.forEach((n: any, i: number) => {
      const path = base + "/" + i;
      try {
        lines.push(pad + statement(n));
      } catch (error) {
        const failure = error as { path?: string };
        throw Object.assign(failure, { path: failure.path ?? path });
      }
      const key = n.members ? "members" : n.body ? "body" : "then";
      write(n[key] ?? [], pad + "  ", path + "/" + key);
      if (n.else) {
        lines.push(pad + "else");
        write(n.else, pad + "  ", path + "/else");
      }
      // D090: catch and finally continue the try at its indent.
      if (n.catch) {
        lines.push(pad + "catch" + (n.catch.name ? " " + n.catch.name : ""));
        write(n.catch.body, pad + "  ", path + "/catch/body");
      }
      if (n.finally) {
        lines.push(pad + "finally");
        write(n.finally, pad + "  ", path + "/finally");
      }
    });
  }
  write(ir.body, "", "/body");
  const code = lines.join("\n") + "\n";
  const parsed = reviewSource(code);
  if (!parsed.legal) {
    const { message, path } = parsed.issues[0] as { message: string; path?: string };
    throw Object.assign(Error(message), { path });
  }
  const expected = voidAsDefault(stripIds(ir, parsed.ir));
  // For the import subset, sourceKind is recoverable from the export flags.
  if ("sourceKind" in expected.module) {
    const external = parsed.ir!.body.some((n: any) => n.op === "import" || n.op === "export" || n.modifiers?.export);
    if (expected.module.sourceKind !== (external ? "module" : "script")) throw Error("Module kind mismatch");
    delete expected.module.sourceKind;
  }
  if (!equalData(stripIds(parsed.ir, parsed.ir), expected)) throw Error("DSL would change the IR");
  return { code, ir: normalizeIr(parsed.ir!) };
}

export function printDSL(ir: any) {
  if(hasNativeRegex(ir))throw Error("Native regex literal has no proven portable Lira lowering");
  if(hasNativeBigint(ir))throw Error("Native bigint literal has no proven portable Lira lowering");
  if(hasNativeCatchPattern(ir))throw Error("Native catch pattern has no proven portable Lira lowering");
  if(Object.hasOwn(ir.module??{},"tsTrivia"))throw Error("Native source trivia has no proven portable Lira lowering");
  return verifyDSL(portableModuleSources(ir)).code;
}

// Authored Lira uses the parser's normalized IR, including derived IDs.
// Source profiles add module.sourceKind.
export function importDSL(source: string) {
  const result = reviewSource(source);
  const errors = result.issues.map((i: any) => i.toDict());
  return { source, ir: result.legal ? normalizeIr(result.ir) : null, errors, issues: liraIssues(source, errors),
    ...(result.legal ? { spans: result.spans } : {}) };
}

export function validateDSL(ir: any) {
  if ("sourceKind" in ir.module) throw Error("Imported units require checked TypeScript emission");
  return verifyDSL(ir).ir;
}

// Share the same reparse check across edited IR, CLI and browser output.
// The raw backends remain available for the trusted fixture pipeline.
export function emitDSL(ir: any, target: string, { entry = false }: { entry?: boolean } = {}) {
  const backend = TARGETS.find((t: any) => t.namespace === target);
  if (!backend) throw Error("Unsupported output");
  return backend.emit(validateDSL(ir), { entry });
}
