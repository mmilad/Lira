import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { IR_VERSION, importJSON, importDSL, importTypeScript, semanticView, serializeIR } from "../../tools/bidirectional/index.mjs";
import { previewJSON } from "../../playground/preview.mjs";
import { previewTypeScript } from "../../playground/typescript.mjs";
import cases from "./cases.json" with { type: "json" };

test("migrate and reopen every portable golden without changing its IR", () => {
  const dir = new URL("../lira_dsl/", import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".json"));
  assert.equal(files.length, 28);
  assert.equal(IR_VERSION, 1);
  for (const file of files) {
    const text = readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8");
    const { ir } = importJSON(text);
    assert.deepEqual(ir, JSON.parse(text), file);
    const { code } = serializeIR(ir);
    assert.deepEqual(JSON.parse(code), { version: 1, ir });
    assert.deepEqual(importJSON(code).ir, ir);
    assert.deepEqual(previewJSON(code, previewTypeScript), previewJSON(text, previewTypeScript));
  }
});

test("source IR restores type omission, module kind, lexical links and captures", () => {
  const inputs = cases.map(c => c.source).concat("export function f(): void {}", "function f() {}");
  let count = 0;
  for (const source of inputs) {
    const original = importTypeScript(source);
    if (!original.ir) continue;
    const saved = serializeIR(original.ir);
    assert.deepEqual(saved.errors, [], source);
    const restored = importJSON(saved.code);
    assert.deepEqual(semanticView(restored), semanticView(original));
    assert.equal(serializeIR(restored.ir).code, saved.code);
    // D059: opaque nodes need exchange version 2; everything else stays 1.
    assert.equal(JSON.parse(saved.code).version, JSON.stringify(original.ir).includes('"opaque"') ? 2 : 1, source);
    count++;
  }
  assert.equal(count, inputs.length);
});

test("opaque nodes are refused in version 1 and in portable Lira IR", () => {
  const { ir } = importTypeScript("export function f(): void { do {} while (true) }");
  assert.equal(ir.body[0].body[0].op, "opaque");
  assert.ok(importJSON(JSON.stringify({ version: 2, ir })).ir);
  assert.ok(importJSON(JSON.stringify(ir)).ir);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir })).errors[0].code, "unsupported-ir-version");
  const portable = importDSL("module m\ndefine function f()\n  return").ir;
  portable.body[0].body[0] = ir.body[0].body[0];
  assert.equal(importJSON(JSON.stringify({ version: 2, ir: portable })).ir, null);
  // A forged opaque text must reparse to the same syntax and text.
  for (const forged of [{ text: "return;" }, { syntax: "ForStatement" }, { text: "do {} while (false)" }]) {
    const edited = structuredClone(ir);
    Object.assign(edited.body[0].body[0], forged);
    const back = importJSON(JSON.stringify({ version: 2, ir: edited }));
    if (forged.text === "do {} while (false)") assert.equal(back.ir.body[0].body[0].text, "do {} while (false)");
    else assert.equal(back.ir, null, JSON.stringify(forged));
  }
});

test("reject unknown versions, extra semantics and lossy serialization", () => {
  const { ir } = importDSL("module m\ndefine function f() -> number\n  return 42");
  for (const version of [null, 0, "1", "2", 3]) {
    const text = JSON.stringify({ version, ir });
    assert.equal(importJSON(text).errors[0].code, "unsupported-ir-version");
    assert.equal(previewJSON(text, previewTypeScript).outputs, undefined);
  }
  for (const doc of [{ version: 1, ir, extra: true }, { version: 1 }, { ir }, { ...ir, foo: true }]) {
    assert.equal(importJSON(JSON.stringify(doc)).ir, null);
  }
  for (const attr of [{ id: "fake" }, { generator: true }, { extra: undefined }, { value: -0 }]) {
    const edited = structuredClone(ir);
    Object.assign(edited.body[0].body[0].value, attr);
    assert.equal(serializeIR(edited).code, null);
  }
  ir.body[0].id = "stale";
  assert.equal(importJSON(serializeIR(ir).code).ir.body[0].id, "decl_f");
});

test("CLI json creates a versioned document while ir keeps the legacy shape", () => {
  const args = ["../../tools/lira.mjs", "../../examples/bidirectional/math_demo.lira"]
    .map(path => fileURLToPath(new URL(path, import.meta.url)));
  const run = command => {
    const result = spawnSync(process.execPath, [args[0], command, args[1]], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.deepEqual(run("json"), { version: 1, ir: run("ir") });
});
