import { convert } from "../api/index.mjs";
import { wordIssues } from "./editor.mjs";

export function failure(message) {
  return { issues: [{ message }] };
}

function format(d) {
  const prefix = d.tsCode ? "TS" + d.tsCode : d.kind;
  return prefix ? { ...d, message: prefix + " · " + d.message } : d;
}

export const options = { target: ["lira", "ir", "ts", "py", "description"] };

// The JSON editor shows the unwrapped IR. Versioned JSON remains valid input.
export function render(result) {
  const issues = result.issues.filter(d => d.blocking && !d.target).map(format);
  const diagnostics = result.issues.filter(d => !d.blocking).map(format);
  const state = { issues };
  if (diagnostics.length) state.diagnostics = diagnostics;
  if (!result.ir || issues.length) return state;

  const outputs = {};
  const view = t => t === "ir" ? "json" : t;
  for (const { target, code } of result.files) {
    if (target === "description") state.description = code;
    else outputs[view(target)] = { code: target === "py" && result.ir.module.sourceKind === "python" ? code : code.trimEnd() };
  }
  // A target can have several blockers (one per unsupported keyword). Show the first, keep all.
  for (const problem of result.issues.filter(d => d.blocking && d.target)) {
    const out = outputs[view(problem.target)];
    if (out?.issues) out.issues.push(problem);
    else outputs[view(problem.target)] = { error: problem.message, issues: [problem] };
  }
  return { ...state, name: result.ir.module.name, outputs };
}

export function preview(source) {
  const result = convert({ from: "lira", source }, options);
  if (result.ir) {
    const issues = wordIssues(source);
    if (issues.length) return { issues };
  }
  return render(result);
}

export function previewJSON(source, checked) {
  if (source.length > 1000000) return failure("JSON DSL exceeds 1,000,000 characters.");
  const input = { from: "json", source };
  const result = convert(input, options);
  if (checked && result.issues.some(d => d.code === "requires-python")) return checked({ ...input, reader: "py" });
  if (checked && result.issues.some(d => d.code === "requires-typescript")) return checked(input);
  return render(result);
}
