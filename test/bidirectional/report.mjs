import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, emit, operations, roundTrip } from "../../tools/bidirectional/index.mjs";
import cases from "./cases.json" with { type: "json" };
import baseline from "./diagnostics.json" with { type: "json" };

const rows = [];
let passed = 0;
for (const { id, source } of cases) {
  const { ok, before, errors } = roundTrip(source);
  assert.deepEqual(before.diagnostics, baseline[id]);
  const codes = baseline[id].map(d => "TS" + d.code).join(", ") || "clean";
  let outcome, text = "—", dsl = "—", py = "—";
  if (ok) {
    passed++;
    outcome = "pass";
    text = describe(before.ir, before.links) && operations(before.ir).length ? "yes" : "no";
    dsl = emit(before.ir, "dsl").code ? "yes" : "blocked";
    py = emit(before.ir, "py").code ? "yes" : "blocked";
  } else {
    const e = errors[0];
    assert.equal(e.code, "unsupported");
    outcome = `blocked · ${e.kind} [${e.start}, ${e.end})`;
  }
  rows.push(`| ${id} | ${codes} | ${outcome} | ${text} | ${dsl} | ${py} |`);
}
const report = `# LIRA-001 evaluation

This report covers [28 frozen inputs](../../test/bidirectional/cases.json) under the [pinned compiler settings](compiler-environment.md). The [tests](../../test/bidirectional/corpus.test.mjs) also check independent first-parse expectations. Refresh with \`npm run report -- --write\` after reviewing any change. Offsets are half-open UTF-16 ranges.

**${passed} of ${cases.length}** TypeScript inputs round-trip with the same IR, binding edges and diagnostic fingerprints. The remaining ${cases.length - passed} retain the original input and report the first unsupported construct without emitting code. This deliberately selected sample does not estimate whole-language coverage.

| Input | Original diagnostics | TS round trip | English and facts | DSL v0 | Python |
|---|---|---|---|---|---|
${rows.join("\n")}

The original 28 DSL pipeline goldens are a separate set. The shared [typed addition control](../../examples/bidirectional/math_demo.ts) has TS, DSL and Python outputs. All 20 positive catalog rows require forms outside the current shared subset. The current-user and fail rows stop at the optional parameter and never annotation respectively. Separate negative controls cover optional access and arbitrary throw.
`;
if (process.argv[2] === "--write") {
  fs.writeFileSync(new URL("../../docs/planning/lira-001-results.md", import.meta.url), report);
} else {
  assert.equal(report, fs.readFileSync(new URL("../../docs/planning/lira-001-results.md", import.meta.url), "utf8"));
  process.stdout.write(report);
}
