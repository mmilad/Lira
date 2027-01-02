import { createLira } from "../api/plugin.mts";
import type { Issue, Result } from "../api/index.mts";
import { wordIssues } from "./editor.mts";

type PreviewIssue = { message: string; line?: number; column?: number; start?: number; end?: number; origin?: string };
type PreviewOutput = { code?: string; error?: string; issues?: PreviewIssue[] };
export type PreviewState = {
  issues: PreviewIssue[];
  diagnostics?: PreviewIssue[];
  name?: string;
  outputs?: Record<string, PreviewOutput>;
  description?: string;
};

export function failure(message: string): PreviewState {
  return { issues: [{ message }] };
}

function format(d: Issue): PreviewIssue {
  const prefix = d.tsCode ? "TS" + d.tsCode : d.kind;
  return prefix ? { ...d, message: prefix + " · " + d.message } : d;
}

const options = { target: ["lira", "ir", "ts", "py", "description"] };

/** Convert for the preview in a registry with the given language readers. */
export function converter(...plugins: NonNullable<Parameters<typeof createLira>[0]>["plugins"] extends readonly (infer P)[] | undefined ? P[] : never) {
  const lira = createLira({ plugins });
  return (input: { from: string; source: string; reader?: string }) => lira.convert(input as never, options as never) as Result;
}
const convert = converter();

// The JSON editor shows the unwrapped IR. Versioned JSON remains valid input.
export function render(result: Result): PreviewState {
  const issues = result.issues.filter(d => d.blocking && !d.target).map(format);
  const diagnostics = result.issues.filter(d => !d.blocking).map(format);
  const state: PreviewState = { issues };
  if (diagnostics.length) state.diagnostics = diagnostics;
  if (!result.ir || issues.length) return state;

  const outputs: Record<string, PreviewOutput> = {};
  const view = (t: string) => t === "ir" ? "json" : t;
  for (const { target, code } of result.files) {
    if (target === "description") state.description = code;
    else outputs[view(target)] = { code: target === "py" && result.ir.module.sourceKind === "python" ? code : code.trimEnd() };
  }
  // A target can have several blockers (one per unsupported keyword). Show the first, keep all.
  for (const problem of result.issues.filter(d => d.blocking && d.target)) {
    const out = outputs[view(problem.target!)];
    if (out?.issues) out.issues.push(format(problem));
    else outputs[view(problem.target!)] = { error: problem.message, issues: [format(problem)] };
  }
  return { ...state, name: result.ir.module.name, outputs };
}

export function preview(source: string): PreviewState {
  const result = convert({ from: "lira", source });
  if (result.ir) {
    const issues = wordIssues(source);
    if (issues.length) return { issues };
  }
  return render(result);
}

export function previewJSON(source: string, checked?: (input: { from: string; source: string; reader?: string }) => void): PreviewState {
  if (source.length > 1000000) return failure("JSON DSL exceeds 1,000,000 characters.");
  const input = { from: "json", source };
  const result = convert(input);
  if (checked && result.issues.some(d => d.code === "requires-python")) return checked({ ...input, reader: "py" }) as unknown as PreviewState;
  if (checked && result.issues.some(d => d.code === "requires-typescript")) return checked(input) as unknown as PreviewState;
  return render(result);
}
