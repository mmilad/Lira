import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { importDSL, emit, importTypeScript, importJSON } from "../../tools/bidirectional/index.mjs";
import { preview, previewJSON } from "../../playground/preview.mjs";
import { previewTypeScript } from "../../playground/typescript.mjs";
import { examples } from "../../playground/examples.mjs";
import { TARGETS } from "../../tools/emitters.mjs";

const scripts = new URL("../lira_scripts/shared/", import.meta.url);

test("DSL, JSON, direct backends and playground agree without entry calls", () => {
  const fixtures = readdirSync(scripts, { recursive: true }).filter(f => f.endsWith(".lira"));
  assert.equal(fixtures.length, 28);
  const samples = fixtures.map(f => [f, readFileSync(new URL(f.replaceAll("\\", "/"), scripts), "utf8")]);
  for (const [file, text] of [...samples, ...Object.entries(examples)]) {
    const { ir, errors } = importDSL(text);
    assert.deepEqual(errors, [], file);
    const ui = preview(text);
    assert.deepEqual(ui.issues, [], file);
    assert.deepEqual(JSON.parse(ui.outputs.json.code), ir, file);
    assert.deepEqual(previewJSON(ui.outputs.json.code, previewTypeScript).outputs, ui.outputs, file);
    for (const { namespace: target, emit: direct } of TARGETS) {
      const result = emit(JSON.parse(JSON.stringify(ir)), target);
      assert.deepEqual(result.errors, [], file + " " + target);
      assert.equal(result.code, direct(ir, { entry: false }), file);
      assert.equal(result.code.trimEnd(), ui.outputs[target].code, file);
    }
  }
});

test("JSON edits cannot insert unknown semantics or disable imported checks", () => {
  const ir = importDSL(examples["Addition"]).ir;
  ir.body[0].generator = true;
  for (const t of ["ts", "py", "dsl"]) assert.equal(emit(ir, t).code, null);
  const ts = importTypeScript('function f(): string { return "x"; }').ir;
  assert.ok(emit(ts, "ts").code);
  assert.deepEqual(importJSON(JSON.stringify(ts)).ir, ts);
  assert.equal(importJSON("{").ir, null);
  assert.equal(importJSON(JSON.stringify(ir)).ir, null);
  // LIRA-51: a typed TS unit reaches Python through the Lira checks.
  assert.match(emit(ts, "py").code, /def f\(\) -> str:/);
  assert.equal(emit(importTypeScript('function f(): string { return "x" + [1]; }').ir, "py").code, null);
  assert.equal(emit(ts, "ts", { entry: true }).code, null);
  ts.module.sourceKind = null;
  assert.equal(emit(ts, "ts").code, null);
  const ns = importDSL('module test\nimport all from "./models" as M').ir;
  assert.ok(emit(ns, "ts").code);
  assert.match(emit(ns, "py").errors[0].message, /namespace/);
});

test("CLI agrees on Lira and JSON and only bootstraps on explicit request", () => {
  const cli = fileURLToPath(new URL("../../tools/lira.mjs", import.meta.url));
  const lira = new URL("notes_app/main.lira", scripts);
  const json = new URL("../lira_dsl/notes_app/main.json", import.meta.url);
  const { ir } = importDSL(readFileSync(lira, "utf8"));
  for (const target of ["ts", "py"]) {
    for (const [file, entry] of [[lira, false], [json, true]]) {
      const run = spawnSync(process.execPath, [cli, target, fileURLToPath(file), ...(entry ? ["--entry"] : [])],
        { encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      const output = emit(ir, target, { entry }).code;
      assert.equal(run.stdout, output);
      assert.equal(/\n(?:main\(\);|if __name__ == "__main__":)/.test(output), entry);
    }
  }
});


test("TS module marker matches the playground and explicit names take priority", () => {
  const source = preview(examples["Shipping rates"]).outputs.ts.code;
  const unit = importTypeScript(source);
  assert.equal(unit.ir.module.name, "shipping");
  assert.equal(unit.ir.module.name, previewTypeScript(source).name);
  assert.equal(importTypeScript(source, "custom").ir.module.name, "custom");
});
