// LIRA-207: before this change an external writer refused every TypeScript unit
// with one fixed issue. The LIRA-189 receipts were frozen with that issue, so
// this puts it back for the named writer and changes nothing else. A frozen
// digest then still proves the native files, IR, spans and other diagnostics.
export function withOriginalRefusal(result, input, target) {
  if (!["script", "module"].includes(result.ir?.module?.sourceKind)) return result;
  const at = result.issues.findIndex(i => i.target === target);
  const others = result.issues.filter(i => i.target !== target);
  const version = input.from === "json" ? JSON.parse(input.source).version : undefined;
  const [code, message, path] = input.from !== "json" ? ["plugin-contract-incompatible", "Expected portable source or JSON input"]
    : version === 1 ? ["plugin-contract-incompatible", "Unsupported field: sourceKind", "/module"]
    : ["ir-version-not-representable", "This contract accepts only version 1 JSON envelopes."];
  const refusal = { origin: "api", code, severity: "error", blocking: true, message, ...(path ? { path } : {}), target, plugin: target };
  const issues = others.toSpliced(at < 0 ? others.length : at, 0, refusal);
  return { ...result, ok: false, issues, files: result.files.filter(f => f.target !== target) };
}
