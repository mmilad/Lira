import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { importDSL, importTypeScript, emit } from "../../tools/bidirectional/index.mjs";
import { preview } from "../../playground/preview.mjs";

const program = body => "module sample\ndefine function f(a: number) -> number\n  " + body.replaceAll("\n", "\n  ");

test("lexical binding errors identify the same source statement in the API and playground", () => {
  for (const [body, code, line] of [
    ["return unknown", "unresolved-name", 3],
    ["return unknown.value", "unresolved-name", 3],
    ["assign missing = 1\nreturn a", "unresolved-name", 3],
    ["if true\n  define constant x = 1\nreturn x", "unresolved-name", 5],
    ["for i in list(1)\n  call print(i)\nreturn i", "unresolved-name", 5],
    ["define constant x = 1\nassign x = 2\nreturn x", "immutable-binding", 4],
    ["define variable a = 1\nreturn a", "duplicate-name", 3],
    ["define variable x = 1\ndefine variable x = 2\nreturn a", "duplicate-name", 4],
    ['define variable x: number = "text"\nreturn a', "assignment-type-mismatch", 3],
    ['define variable x = 1\nassign x = "text"\nreturn a', "assignment-type-mismatch", 4],
    ['assign a = false\nreturn a', "assignment-type-mismatch", 3],
  ]) {
    const source = program(body);
    const api = importDSL(source);
    assert.equal(api.ir, null, body);
    const ui = preview(source);
    assert.equal(ui.outputs, undefined);
    for (const error of [api.errors[0], ui.issues[0]]) {
      assert.equal(error.code, code, body);
      assert.equal(error.severity, "error");
      assert.equal(error.line, line);
      assert.ok(error.path.startsWith("/body/0/body/"));
    }
  }
});

test("set on a plain name is refused with a pointer to assign", () => {
  const source = program("define constant x = 1\nset x = 2\nreturn x");
  const [error] = importDSL(source).errors;
  assert.equal(error.line, 4);
  assert.match(error.error, /assign x = value/);
  const [issue] = preview(source).issues;
  assert.deepEqual([issue.code, issue.line], ["invalid-lira", 4]);
});

test("inner bindings do not leak across branches or change outer mutability", () => {
  const { ir, errors } = importDSL(program("define variable n = 1\nif true\n  define constant n = 2\n  call print(n)\nassign n = 3\nreturn n"));
  assert.deepEqual(errors, []);
  assert.ok(emit(ir, "ts").code);
  assert.match(emit(ir, "py").errors[0].message, /shadow/);
  const ts = importTypeScript("const outer = (a: number) => (b: number) => a + b");
  assert.ok(ts.links.some(l => l.capture && l.name === "a"));
  assert.equal(importTypeScript("function f(){ return externalValue }").diagnostics[0].code, 2304);
});

test("duplicate names, member writes and imported aliases respect declaration scope", () => {
  for (const text of [
    "define function f(x: number, x: number) -> number\n  return x",
    "define class C\n  define property v\n  define property v",
    'import a as b from "pkg"\ndefine constant b = 0',
  ]) assert.equal(importDSL("module m\n" + text).errors[0].code, "duplicate-name");
  const source = "module m\ndefine class C\n  define readonly property v: number\n  define method setValue()\n    set this.v = 1";
  assert.equal(importDSL(source).errors[0].code, "immutable-binding");
  assert.ok(importDSL(source.replace("method setValue", "constructor")).ir);
  assert.ok(importDSL('module m\nimport value as b from "pkg"\ndefine function f() -> number\n  return b').ir);
});

test("CLI and preview both stop at the out-of-scope reference", () => {
  const file = fileURLToPath(new URL("../../examples/v0/illegal/undeclared-binding/source.lira", import.meta.url));
  const cli = fileURLToPath(new URL("../../tools/lira.mjs", import.meta.url));
  const source = readFileSync(file, "utf8");
  const { issues } = importDSL(source);
  const [details] = issues;
  assert.deepEqual(preview(source), { issues });
  assert.equal(details.column, 10);
  assert.equal(details.path, "/body/0/body/1");
  for (const target of ["ts", "py"]) {
    const run = spawnSync(process.execPath, [cli, target, file], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.deepEqual(JSON.parse(run.stderr), issues);
  }
});

test("binding, type and target checks distinguish shadowing from module writes", () => {
  const invalid = program("if true\n  define variable a = a\nreturn a");
  assert.equal(importDSL(invalid).errors[0].code, "uninitialized-name");
  assert.equal(importDSL(program("assign a = false\nreturn a")).errors[0].column, 10);
  assert.equal(importDSL(program('call print("missing", missing)\nreturn a')).errors[0].column, 25);
  assert.equal(importDSL(program("return a > 0")).errors[0].code, "return-type-mismatch");
  const unknown = "module m\ndefine class C\n  define method update()\n    set this.missing = 2";
  assert.equal(importDSL(unknown).errors[0].code, "unresolved-member");
  const source = "module m\ndefine variable n = 0\ndefine function inc()\n  assign n = n + 1";
  const { ir } = importDSL(source);
  assert.ok(emit(ir, "ts").code);
  assert.match(emit(ir, "py").errors[0].message, /global/);
  const loop = program("for a in list(1)\n  call print(a)\nreturn a");
  assert.ok(preview(loop).outputs.ts.code);
  assert.match(preview(loop).outputs.py.error, /shadow/);
});
