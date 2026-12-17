import { importTypeScript, emit } from "../tools/bidirectional/index.mjs";
import { failure, render } from "./preview.mjs";

function checked(ir, target) {
  const output = emit(ir, target);
  if (output.errors.length) throw Error(output.errors[0].message);
  return output;
}

function issue(source, d) {
  const prefix = typeof d.code === "number" ? "TS" + d.code : d.kind;
  return { line: source.slice(0, d.start).split("\n").length, message: prefix + " · " + d.message };
}

export function previewTypeScript(source) {
  try {
    let ir, diagnostics;
    if (typeof source === "string") {
      if (source.length > 20000) return failure("TypeScript exceeds 20,000 characters.");
      const moduleName = /^\/\/ module ([A-Za-z_]\w*)[ \t]*(?:\r?\n|$)/.exec(source)?.[1];
      const input = importTypeScript(source, moduleName);
      if (input.errors.length) return { issues: input.errors.map(d => issue(source, d)) };
      ir = input.ir;
      diagnostics = input.diagnostics.map(d => issue(source, d));
    } else {
      ir = source;
    }
    // A JSON edit must survive a complete re-import before any output is shown.
    const verified = diagnostics ? null : checked(ir, "ts");
    const result = render(ir, {
      ts: data => (verified ?? checked(data, "ts")).code,
      py: data => checked(data, "py").code,
    });
    result.diagnostics = diagnostics ?? verified.diagnostics.map(d => ({ message: "TS" + d.code + " · " + d.message }));
    return result;
  } catch (err) {
    return failure(err.message);
  }
}
