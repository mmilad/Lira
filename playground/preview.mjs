import { reviewSource, normalizeIr } from "../tools/lira_parser.mjs";
import { emitTypeScript, emitPython } from "../tools/emitters.mjs";
import { printDSL } from "../tools/bidirectional/dsl.mjs";
import { wordIssues } from "./editor.mjs";

export function failure(message) {
  return { issues: [{ message }] };
}

export function render(ir, emitters) {
  const outputs = {};
  for (const [target, emit] of Object.entries({
    lira: printDSL, json: data => JSON.stringify(data, null, 2), ...emitters,
  })) {
    try { outputs[target] = { code: emit(ir).trimEnd() }; }
    catch (err) { outputs[target] = { error: err.message }; }
  }
  return { name: ir.module.name, outputs, issues: [] };
}

export function preview(source) {
  try {
    const issues = wordIssues(source);
    if (issues.length) return { issues };
    const parsed = reviewSource(source);
    if (!parsed.legal) return { issues: parsed.issues };
    return render(normalizeIr(parsed.ir), { ts: emitTypeScript, py: emitPython });
  } catch (err) {
    return failure(err.message);
  }
}

// JSON from TypeScript retains sourceKind and must take the checked path.
// For legacy IR, the printer reparses and verifies every semantic field.
// Rebuild generated IDs after edits, just as a fresh DSL parse would.
export function previewJSON(source, checked) {
  try {
    if (source.length > 1000000) return failure("JSON DSL exceeds 1,000,000 characters.");
    const ir = JSON.parse(source);
    if (ir?.module?.op !== "module" || !Array.isArray(ir.body) ||
        typeof ir.module.name !== "string" || !/^[A-Za-z_]\w*$/.test(ir.module.name)) {
      return failure("Expected a Lira module with a name and a body array.");
    }
    if ("sourceKind" in ir.module) return checked(ir);
    const parsed = reviewSource(printDSL(ir));
    return render(normalizeIr(parsed.ir), { ts: emitTypeScript, py: emitPython });
  } catch (err) {
    return failure("Invalid JSON DSL. " + err.message);
  }
}
