import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { importDSL, emit, importTypeScript, importJSON } from "../../tools/bidirectional/index.mts";
import { preview, previewJSON } from "../../playground/preview.mts";
import { previewTypeScript } from "../../playground/typescript.mts";
import { examples } from "../../playground/examples.mts";
import { TARGETS } from "../../tools/emitters.mts";

const scripts = new URL("../lira_scripts/shared/", import.meta.url);

test("DSL, JSON, direct backends and playground agree without entry calls", () => {
  const fixtures = readdirSync(scripts, { recursive: true }).filter(f => String(f).endsWith(".lira"));
  assert.equal(fixtures.length, 28);
  const samples = fixtures.map(f => [String(f), readFileSync(new URL(String(f).replaceAll("\\", "/"), scripts), "utf8")] as const);
  for (const [file, text] of [...samples, ...Object.entries(examples)]) {
    const { ir, errors } = importDSL(text) as { ir: unknown; errors: unknown[] };
    assert.deepEqual(errors, [], file);
    const ui = preview(text);
    assert.deepEqual(ui.issues, [], file);
    assert.ok(ui.outputs?.json.code);
    assert.deepEqual(JSON.parse(ui.outputs.json.code), ir, file);
    assert.deepEqual(previewJSON(ui.outputs.json.code, previewTypeScript).outputs, ui.outputs, file);
    for (const { namespace: target, emit: direct } of TARGETS) {
      const result = emit(JSON.parse(JSON.stringify(ir)), target) as { errors: unknown[]; code: string };
      assert.deepEqual(result.errors, [], file + " " + target);
      assert.equal(result.code, direct(ir, { entry: false }), file);
      assert.equal(result.code.trimEnd(), ui.outputs[target].code, file);
    }
  }
});

test("JSON edits cannot insert unknown semantics or disable imported checks", () => {
  const ir = (importDSL(examples["Addition"]) as { ir: { body: { generator?: boolean }[] } }).ir;
  ir.body[0].generator = true;
  for (const t of ["ts", "py", "dsl"]) assert.equal((emit(ir, t) as { code: string | null }).code, null);
  const ts = (importTypeScript('function f(): string { return "x"; }') as { ir: { module: { sourceKind: string | null } } }).ir;
  assert.ok((emit(ts, "ts") as { code: string | null }).code);
  assert.deepEqual((importJSON(JSON.stringify(ts)) as { ir: unknown }).ir, ts);
  assert.equal((importJSON("{") as { ir: unknown }).ir, null);
  assert.equal((importJSON(JSON.stringify(ir)) as { ir: unknown }).ir, null);
  // LIRA-51: a typed TS unit reaches Python through the Lira checks.
  const py = emit(ts, "py") as { code: string | null };
  assert.ok(py.code);
  assert.match(py.code, /def f\(\) -> str:/);
  assert.equal((emit((importTypeScript('function f(): string { return "x" + [1]; }') as { ir: unknown }).ir, "py") as { code: string | null }).code, null);
  assert.equal((emit(ts, "ts", { entry: true }) as { code: string | null }).code, null);
  ts.module.sourceKind = null;
  assert.equal((emit(ts, "ts") as { code: string | null }).code, null);
  const ns = (importDSL('module test\nimport all from "./models" as M') as { ir: unknown }).ir;
  assert.ok((emit(ns, "ts") as { code: string | null }).code);
  assert.match((emit(ns, "py") as { errors: { message: string }[] }).errors[0].message, /namespace/);
});

test("CLI agrees on Lira and JSON and only bootstraps on explicit request", () => {
  const cli = fileURLToPath(new URL("../../tools/lira.mts", import.meta.url));
  const lira = new URL("notes_app/main.lira", scripts);
  const json = new URL("../lira_dsl/notes_app/main.json", import.meta.url);
  const { ir } = importDSL(readFileSync(lira, "utf8")) as { ir: unknown };
  for (const target of ["ts", "py"]) {
    for (const [file, entry] of [[lira, false], [json, true]] as const) {
      const run = spawnSync(process.execPath, [cli, target, fileURLToPath(file), ...(entry ? ["--entry"] : [])],
        { encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      const output = (emit(ir, target, { entry }) as { code: string }).code;
      assert.equal(run.stdout, output);
      assert.equal(/\n(?:main\(\);|if __name__ == "__main__":)/.test(output), entry);
    }
  }
});


test("TS module marker matches the playground and explicit names take priority", () => {
  const source = preview(examples["Shipping rates"]).outputs?.ts.code;
  assert.ok(source);
  const unit = importTypeScript(source) as { ir: { module: { name: string } } };
  assert.equal(unit.ir.module.name, "shipping");
  assert.equal(unit.ir.module.name, previewTypeScript(source).name);
  assert.equal((importTypeScript(source, "custom") as { ir: { module: { name: string } } }).ir.module.name, "custom");
});
