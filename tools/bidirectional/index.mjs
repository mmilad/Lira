import { isDeepStrictEqual } from "node:util";
import { emitTypeScript } from "../emitters.mjs";
import { importTypeScript } from "./import.mjs";
import { fingerprint } from "./compiler.mjs";

import { printDSL } from "./dsl.mjs";
import { checkedPython } from "./python.mjs";
export { describe, operations } from "./inspect.mjs";
export { importTypeScript };
export { importDSL } from "./dsl.mjs";

export function semanticView(result) {
  if (!result.ir) throw new Error("Cannot compare an incomplete unit");
  return { ir: result.ir, links: result.links };
}

function blocked(target, message) {
  return { code: null, errors: [{ code: "unsupported-output", target, message }] };
}

// Candidate output stays private until every field survives the target check.
export function emit(ir, target = "ts") {
  if (!ir?.module || !Array.isArray(ir.body)) return blocked(target, "Expected a complete IR unit");
  try {
    if (target === "dsl") return { code: printDSL(ir), errors: [] };
    if (target !== "ts" && target !== "py") return blocked(target, "Unsupported output");
    const code = emitTypeScript(ir);
    const check = importTypeScript(code, ir.module.name);
    if (!isDeepStrictEqual(ir, check.ir)) return blocked(target, "Output would change the IR");
    if (target === "py") {
      if (check.diagnostics.length) return blocked(target, "Python requires a complete typed unit");
      return { code: checkedPython(ir), errors: [], strength: "compatible" };
    }
    return { code, errors: [], diagnostics: check.diagnostics };
  } catch (error) {
    return blocked(target, error.message);
  }
}

export function roundTrip(source, moduleName) {
  const before = importTypeScript(source, moduleName);
  if (!before.ir) return { ok: false, before, code: null, errors: before.errors };
  const output = emit(JSON.parse(JSON.stringify(before.ir)));
  if (!output.code) return { ok: false, before, ...output };
  const after = importTypeScript(output.code, moduleName);
  const same = isDeepStrictEqual(semanticView(before), semanticView(after));
  const stable = isDeepStrictEqual(fingerprint(before.diagnostics), fingerprint(after.diagnostics));
  if (!same || !stable) {
    return { ok: false, before, after, code: null, errors: [{ code: same ? "diagnostics-changed" : "structure-changed" }] };
  }
  return { ok: true, before, after, code: output.code, errors: [] };
}
