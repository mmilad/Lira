import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";
import casesJson from "./cases.json" with { type: "json" };
import type { AuthoredDiagnostic } from "../helpers/test-types.mts";

const cases = casesJson as { id: string; source: string }[];
assert.equal(ts.version, "5.9.3");
assert.equal(new Set(cases.map(c => c.id)).size, 28);
const actual: Record<string, AuthoredDiagnostic[]> = {};
for (const { id, source } of cases) {
  const { syntax, diagnostics } = compileUnit(source) as { syntax: AuthoredDiagnostic[]; diagnostics: AuthoredDiagnostic[] };
  assert.deepEqual(syntax, [], id);
  actual[id] = diagnostics;
  console.log(id, diagnostics.map(d => "TS" + d.code + "(" + d.text + ")").join(" ") || "clean");
}
const target = new URL("diagnostics.json", import.meta.url);
if (process.argv[2] === "--write") fs.writeFileSync(target, JSON.stringify(actual, null, 2) + "\n");
else assert.deepEqual(actual, JSON.parse(fs.readFileSync(target, "utf8")));
