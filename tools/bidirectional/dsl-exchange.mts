import { checkBindings } from "../lira_semantics.mjs";
import { validateDSL } from "./dsl-import.mts";

export const IR_VERSION = 1;
// D059: exchange version 2 adds opaque nodes. A document without them is
// still written as version 1, so existing readers keep working.
export const IR_VERSIONS = [1, 2, 3];
export function hasOpaque(value: any): boolean {
  if (!value || typeof value !== "object") return false;
  if (value.kind === "opaque" || value.op === "opaque") return true;
  return Object.values(value).some(hasOpaque);
}
// LIRA-60: version 2 also fixes the meaning of == and != as strict equality
// (D054). Version 1 wrote them as loose TypeScript equality.
export function hasEquality(value: any): boolean {
  if (!value || typeof value !== "object") return false;
  if (value.kind === "binary" && (value.op === "==" || value.op === "!=")) return true;
  return Object.values(value).some(hasEquality);
}
// LIRA-107: TypeScript-only type kinds (ts.any, ts.union, ...) were opaque
// types before, so they keep needing version 2; a version 1 reader cannot know them.
// LIRA-108: so do rest, optional and default parameters and type parameters
// of lambdas and methods, which were opaque parameters or callables before.
// D115: a ts.parameter_property parameter (kind prefix ts.) is version 2 as
// well, like the opaque constructor it replaces. Version 2 suffices: a reader
// of the prior package checks a TypeScript-profile document by printing and
// re-reading it, and its reader keeps the constructor opaque, so the IR
// differs and the document is refused; its Lira writer re-parses and refuses too.
export function hasTsTypes(value: any): boolean {
  if (!value || typeof value !== "object") return false;
  if (typeof value.kind === "string" && value.kind.startsWith("ts.")) return true;
  if (Object.hasOwn(value,"nativeDefaultFunctionText")||Object.hasOwn(value,"nativeDefaultClassText")||Object.hasOwn(value,"nativeConstGenericText")) return true;
  // LIRA-274: an ordinary runtime default import used to be opaque (v2).
  // The earlier type-only default shape remains a valid v1 representation.
  if (value.op === "import" && value.style === "default" && value.typeOnly !== true) return true;
  if (typeof value.name === "string" && (value.rest === true || value.optional === true || Object.hasOwn(value, "default"))) return true;
  // LIRA-115: so do type parameters of classes, which kept the class opaque before.
  if (value.typeParams && (value.kind === "lambda" || value.kind === "method" || value.kind === "class")) return true;
  // LIRA-109: type parameter constraints and defaults (also on module functions).
  if (value.typeBounds) return true;
  // LIRA-118, LIRA-119: TypeScript-only expressions (ts.chain, ts.typeof,
  // ts.instanceof) are covered by the kind prefix above; they were opaque
  // expressions before, which needed version 2 too.
  // LIRA-111: TypeScript-only statements (ts.for), which were opaque before.
  if (typeof value.op === "string" && value.op.startsWith("ts.")) return true;
  return Object.values(value).some(hasTsTypes);
}
export const exchangeVersion = (ir: any) => Object.hasOwn(ir.module??{},"tsTrivia") ? 3 : ir.module?.sourceKind === "python" || hasOpaque(ir) || hasEquality(ir) || hasTsTypes(ir) ? 2 : IR_VERSION;

// JSON may represent any frontend. Always dispatch source units to the
// checked path before exposing any result. Rebuild derived IDs after DSL edits.
export function readJSON(source: string, onDSL: (ir: any) => any, onTypeScript: (ir: any) => any, onPython?: (ir: any) => any) {
  const document = JSON.parse(source);
  let ir = document;
  if (document && typeof document === "object" && Object.hasOwn(document, "version")) {
    const strictTrivia=Object.hasOwn(document.ir?.module??{},"tsTrivia");
    if(strictTrivia&&(document.version!==3||!["script","module"].includes(document.ir?.module?.sourceKind)))throw Object.assign(Error("Strict TypeScript trivia requires version 3 and a TypeScript source profile."), {code:"unsupported-ir-version"});
    if (!IR_VERSIONS.includes(document.version as 1 | 2 | 3)||document.version===3&&!strictTrivia) {
      throw Object.assign(Error("Unsupported IR version. Expected 1 or 2."), { code: "unsupported-ir-version" });
    }
    if (document.version === 1 && hasOpaque(document.ir)) {
      throw Object.assign(Error("Opaque nodes require IR version 2."), { code: "unsupported-ir-version" });
    }
    if (document.version === 1 && hasTsTypes(document.ir)) {
      throw Object.assign(Error("TypeScript-only type kinds require IR version 2."), { code: "unsupported-ir-version" });
    }
    if (!Object.hasOwn(document, "ir") || Object.keys(document).length !== 2) {
      throw Error("A versioned document must contain only version and ir.");
    }
    ir = document.ir;
  }
  if (ir?.module?.op !== "module" || !Array.isArray(ir.body) ||
      typeof ir.module.name !== "string" || !/^[A-Za-z_]\w*$/.test(ir.module.name)) {
    throw Error("Expected a Lira module with a name and a body array.");
  }
  // Only saved exchange documents (always versioned) carry version 1
  // semantics. Bare IR is the in-memory form and has current semantics.
  if(Object.hasOwn(ir.module,"tsTrivia")&&!["script","module"].includes(ir.module.sourceKind))throw Error("Strict source trivia requires TypeScript IR");
  if (ir.module.sourceKind === "python") {
    if (document.version === 1) throw Error("Python input requires version 2");
    if (!onPython) throw Error("Use @mmilad/lira/python for Python IR");
    return onPython(ir);
  }
  const legacy = document?.version === 1 && hasEquality(ir);
  if ("sourceKind" in ir.module) {
    if (legacy) throw Object.assign(Error("This version 1 TypeScript-profile document uses == or !=, which then meant loose equality. Re-import the TypeScript source."), { code: "legacy-equality" });
    return onTypeScript(ir);
  }
  const checked = validateDSL(ir);
  if (legacy) {
    const issues: { path: string; message: string }[] = [];
    checkBindings(structuredClone(checked.body), (_node: any, path: string, code: string, message: string) => {
      if (code === "legacy-equality") issues.push({ path, message });
    }, { legacyEquality: true, externals: checked.module?.externals });
    if (issues.length) throw Object.assign(Error(`${issues[0].message} (at ${issues[0].path})`), { code: "legacy-equality", path: issues[0].path });
  }
  return onDSL(checked);
}
