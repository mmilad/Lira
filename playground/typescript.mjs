import { importTypeScript, emit } from "../tools/bidirectional/index.mjs";
import { jsonIssue } from "../tools/bidirectional/issues.mjs";
import { failure, render } from "./preview.mjs";

function checked(ir, target) {
  const output = emit(ir, target);
  if (output.errors.length) throw Object.assign(Error(output.errors[0].message), { path: output.errors[0].path });
  return output;
}

function format(d) {
  const prefix = d.tsCode ? "TS" + d.tsCode : d.kind;
  return { ...d, message: prefix ? prefix + " · " + d.message : d.message };
}

export function previewTypeScript(source) {
  try {
    let ir, diagnostics;
    if (typeof source === "string") {
      if (source.length > 20000) return failure("TypeScript exceeds 20,000 characters.");
      const input = importTypeScript(source);
      if (input.errors.length) {
        return {
          issues: input.issues.filter(d => d.blocking).map(format),
          diagnostics: input.issues.filter(d => !d.blocking).map(format),
        };
      }
      ir = input.ir;
      diagnostics = input.issues.map(format);
    } else {
      ir = source;
    }
    // A JSON edit must survive a complete re-import before any output is shown.
    const verified = diagnostics ? null : checked(ir, "ts");
    const result = render(ir, {
      ts: data => (verified ?? checked(data, "ts")).code,
      py: data => checked(data, "py").code,
    });
    result.diagnostics = diagnostics ?? verified.issues.map(format);
    return result;
  } catch (err) {
    return typeof source === "string" ? failure(err.message) : { issues: [jsonIssue(err)] };
  }
}
