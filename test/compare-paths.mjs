// Run from any checkout with "npm run compare:paths". This only generates text.
import assert from "node:assert/strict";
import fs from "node:fs";
import { reviewSource, normalizeIr } from "../tools/lira_parser.mjs";
import { TARGETS } from "../tools/emitters.mjs";
import { importDSL, importTypeScript, emit } from "../tools/bidirectional/index.mjs";
import { examples } from "../playground/examples.mjs";
import { preview } from "../playground/preview.mjs";

function firstDifference(a, b, path = "") {
  if (Object.is(a, b)) return;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const diff = firstDifference(a[k], b[k], path + "/" + k);
      if (diff) return diff;
    }
  } else return path;
}

function explain(ir, ts, error) {
  if (error !== "Output would change the IR") return error;
  const again = importTypeScript(ts, ir.module.name);
  return again.ir ? "IR mismatch at " + firstDifference(ir, again.ir) : "TS import rejects " + again.errors[0].kind;
}

function compare(name, source) {
  const legacy = reviewSource(source);
  const api = importDSL(source);
  const ui = preview(source);
  assert.ok(legacy.legal && api.ir && !ui.issues.length, name + " invalid input");
  const ir = normalizeIr(legacy.ir);
  assert.deepEqual(JSON.parse(ui.outputs.json.code), ir, name);
  const direct = Object.fromEntries(TARGETS.map(t =>
    [t.namespace, t.emit(ir, { entry: false }).trimEnd()]));
  const columns = [];
  for (const target of ["ts", "py"]) {
    const checked = emit(api.ir, target);
    const status = code => code?.trimEnd() === direct[target] ? "same" : "different";
    const outcome = checked.errors.length
      ? explain(api.ir, direct.ts, checked.errors[0].message)
      : status(checked.code);
    columns.push("emitted", ui.outputs[target].error ?? status(ui.outputs[target].code), outcome);
  }
  console.log("| " + [name, ...columns].join(" | ") + " |");
}

const dir = new URL("./lira_scripts/shared/", import.meta.url);
const files = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".lira")).sort();
assert.equal(files.length, 28);
console.log("| Input | Direct TS | UI TS | API TS | Direct Python | UI Python | API Python |");
console.log("|---|---|---|---|---|---|---|");
for (const file of files) {
  const path = file.replaceAll("\\", "/");
  compare(path.slice(0, -5), fs.readFileSync(new URL(path, dir), "utf8"));
}
for (const name of ["Shipping rates", "List total", "Addition"]) compare(name, examples[name]);
