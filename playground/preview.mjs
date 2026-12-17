import { reviewSource, normalizeIr } from "../tools/lira_parser.mjs";
import { emitTypeScript, emitPython } from "../tools/emitters.mjs";
import { wordIssues } from "./editor.mjs";

export function preview(source) {
  try {
    const issues = wordIssues(source);
    if (issues.length) return { issues };
    const parsed = reviewSource(source);
    if (!parsed.legal) return { issues: parsed.issues };
    const ir = normalizeIr(parsed.ir);
    const outputs = {};
    for (const [target, emit] of Object.entries({
      json: data => JSON.stringify(data, null, 2), ts: emitTypeScript, py: emitPython,
    })) {
      try { outputs[target] = { code: emit(ir).trimEnd() }; }
      catch (err) { outputs[target] = { error: err.message }; }
    }
    return { name: ir.module.name, outputs, issues: [] };
  } catch (err) {
    return { issues: [{ message: err.message }] };
  }
}
