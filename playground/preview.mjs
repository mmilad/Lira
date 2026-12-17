import { emitDSL, importDSL, printDSL, readJSON } from "../tools/bidirectional/dsl.mjs";
import { jsonIssue, outputIssue } from "../tools/bidirectional/issues.mjs";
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
    catch (err) {
      const issue = outputIssue(target === "lira" ? "dsl" : target, err);
      outputs[target] = { error: issue.message, issues: [issue] };
    }
  }
  return { name: ir.module.name, outputs, issues: [] };
}

function renderDSL(ir) {
  return render(ir, { ts: data => emitDSL(data, "ts"), py: data => emitDSL(data, "py") });
}

export function preview(source) {
  try {
    const { ir, issues: problems } = importDSL(source);
    if (!ir) return { issues: problems };
    const issues = wordIssues(source);
    if (issues.length) return { issues };
    return renderDSL(ir);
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
    return readJSON(source, renderDSL, checked);
  } catch (err) {
    return { issues: [jsonIssue(err)] };
  }
}
