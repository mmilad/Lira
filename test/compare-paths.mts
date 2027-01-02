// Run from any checkout with "npm run compare:paths". This only generates text.
import assert from "node:assert/strict";
import fs from "node:fs";
import { reviewSource, normalizeIr } from "../tools/lira_parser.mts";
import { TARGETS } from "../tools/emitters.mts";
import { importDSL, importTypeScript, emit } from "../tools/bidirectional/index.mts";
import { examples } from "../playground/examples.mts";
import { preview } from "../playground/preview.mts";
import { parseJson } from "./helpers/test-types.mts";
import type { IR } from "../api/index.mts";

function firstDifference(a: unknown, b: unknown, path = ""): string | undefined {
  if (Object.is(a, b)) return;
  if (a && b && typeof a === "object" && typeof b === "object") {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    for (const k of new Set([...Object.keys(left), ...Object.keys(right)])) {
      const diff = firstDifference(left[k], right[k], path + "/" + k);
      if (diff) return diff;
    }
    return;
  }
  return path;
}

function explain(ir: IR, ts: string, error: string): string {
  if (error !== "Output would change the IR") return error;
  const again = importTypeScript(ts, ir.module.name) as { ir?: IR; errors: { kind: string }[] };
  return again.ir ? "IR mismatch at " + firstDifference(ir, again.ir) : "TS import rejects " + again.errors[0].kind;
}

function compare(name: string, source: string): void {
  const legacy = reviewSource(source) as { legal: boolean; ir: IR };
  const api = importDSL(source) as { ir: IR | null };
  const ui = preview(source);
  assert.ok(legacy.legal && api.ir && !ui.issues.length, name + " invalid input");
  assert.ok(ui.outputs?.json.code, name + " missing JSON output");
  const ir = normalizeIr(legacy.ir) as IR;
  assert.deepEqual(parseJson(ui.outputs.json.code), ir, name);
  const direct = Object.fromEntries(TARGETS.map(t =>
    [t.namespace, t.emit(ir, { entry: false }).trimEnd()])) as Record<string, string>;
  const columns: string[] = [];
  for (const target of ["ts", "py"] as const) {
    const checked = emit(api.ir, target) as { errors: { message: string }[]; code?: string };
    const status = (code: string | undefined) => code?.trimEnd() === direct[target] ? "same" : "different";
    const outcome = checked.errors.length
      ? explain(api.ir, direct.ts, checked.errors[0].message)
      : status(checked.code);
    const output = ui.outputs[target];
    columns.push("emitted", output.error ?? status(output.code), outcome);
  }
  console.log("| " + [name, ...columns].join(" | ") + " |");
}

const dir = new URL("./lira_scripts/shared/", import.meta.url);
const files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".lira")).sort();
assert.equal(files.length, 28);
console.log("| Input | Direct TS | UI TS | API TS | Direct Python | UI Python | API Python |");
console.log("|---|---|---|---|---|---|---|");
for (const file of files) {
  const path = file.replaceAll("\\", "/");
  compare(path.slice(0, -5), fs.readFileSync(new URL(path, dir), "utf8"));
}
for (const name of ["Shipping rates", "List total", "Addition"] as const) compare(name, examples[name]);
