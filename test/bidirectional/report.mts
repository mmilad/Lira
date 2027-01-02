import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, emit, operations, roundTrip } from "../../tools/bidirectional/index.mts";
import { keywordsOf, isOpaqueKeyword } from "../../tools/keywords.mts";
import casesJson from "./cases.json" with { type: "json" };
import baselineJson from "./diagnostics.json" with { type: "json" };
import type { AuthoredDiagnostic } from "../helpers/test-types.mts";

const cases = casesJson as { id: string; source: string }[];
const baseline = baselineJson as Record<string, AuthoredDiagnostic[]>;
const rows: string[] = [];
let passed = 0, portable = 0;
for (const { id, source } of cases) {
  const { ok, before, errors } = roundTrip(source, undefined) as {
    ok: boolean;
    before: { diagnostics: AuthoredDiagnostic[]; ir: unknown; links: unknown };
    errors: { code: string; kind: string; start: number; end: number }[];
  };
  assert.deepEqual(before.diagnostics, baseline[id]);
  const codes = baseline[id].map(d => "TS" + d.code).join(", ") || "clean";
  let outcome: string, text = "—", dsl = "—", py = "—", kept = "—";
  if (ok) {
    passed++;
    outcome = "pass";
    text = describe(before.ir, before.links) && operations(before.ir).length ? "yes" : "no";
    dsl = emit(before.ir, "dsl").code ? "yes" : "blocked";
    py = emit(before.ir, "py").code ? "yes" : "blocked";
    if (dsl === "yes" && py === "yes" && rows.length < 20) portable++;
    kept = (keywordsOf(before.ir) as { keyword: string }[]).filter(k => isOpaqueKeyword(k.keyword)).map(k => k.keyword.slice("ts.syntax.".length)).join(", ") || "—";
  } else {
    const e = errors[0];
    assert.equal(e.code, "unsupported");
    outcome = `blocked · ${e.kind} [${e.start}, ${e.end})`;
  }
  rows.push(`| ${id} | ${codes} | ${outcome} | ${kept} | ${text} | ${dsl} | ${py} |`);
}
const report = `# LIRA-001 evaluation

This report covers [28 frozen inputs](../../test/bidirectional/cases.json) under the [pinned compiler settings](compiler-environment.md). The [tests](../../test/bidirectional/corpus.test.mts) also check independent first-parse expectations. Refresh with \`npm run report -- --write\` after reviewing any change. Offsets are half-open UTF-16 ranges.

**${passed} of ${cases.length}** TypeScript inputs round-trip with the same IR, binding edges and diagnostic fingerprints. The remaining ${cases.length - passed} retain the original input and report the first unsupported construct without emitting code. This deliberately selected sample does not estimate whole-language coverage.

Since D059, syntax outside the modeled subset is kept as an opaque node with its exact text. The Opaque column lists those nodes. Only the TypeScript writer can print them; DSL v0 and Python are refused with the matching \`ts.syntax.*\` keyword. The [keyword coverage report](keyword-coverage.md) lists every blocker.

| Input | Original diagnostics | TS round trip | Opaque | English and facts | DSL v0 | Python |
|---|---|---|---|---|---|---|
${rows.join("\n")}

The original 28 DSL pipeline goldens are a separate set. The shared [typed addition control](../../examples/bidirectional/math_demo.ts) has TS, DSL and Python outputs. ${portable} of the 20 positive catalog rows reach DSL v0 and Python; the others use block-bodied lambdas or omitted parameter types, or the checker refuses them (unresolved names). The current-user row models the optional parameter and the optional access, the latter as a TypeScript-only chain (D117) that DSL v0 and Python refuse. The fail row models the native never annotation (LIRA-126), which still refuses DSL v0 and Python. Separate controls cover optional access and throwing values other than an Error with a string message.
`;
if (process.argv[2] === "--write") {
  fs.writeFileSync(new URL("../../docs/planning/lira-001-results.md", import.meta.url), report);
} else {
  assert.equal(report, fs.readFileSync(new URL("../../docs/planning/lira-001-results.md", import.meta.url), "utf8"));
  process.stdout.write(report);
}
