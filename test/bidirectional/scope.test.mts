import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { importDSL, importTypeScript, emit } from "../../tools/bidirectional/index.mts";
import { preview } from "../../playground/preview.mts";

const program = (body: string) => "module sample\ndefine function f(a: number) -> number\n  " + body.replaceAll("\n", "\n  ");
type Issue = { code?: string; severity?: string; line?: number; column?: number; path?: string; error?: string };

test("lexical binding errors identify the same source statement in the API and playground", () => {
  const rows: [string, string, number][] = [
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
  ];
  for (const [body, code, line] of rows) {
    const source = program(body);
    const api = importDSL(source) as { ir: unknown; errors: Issue[] };
    assert.equal(api.ir, null, body);
    const ui = preview(source);
    assert.equal(ui.outputs, undefined);
    for (const error of [api.errors[0], ui.issues[0] as Issue & { code?: string }]) {
      assert.equal(error.code, code, body);
      assert.equal(error.severity, "error");
      assert.equal(error.line, line);
      assert.ok(error.path?.startsWith("/body/0/body/"));
    }
  }
});

test("set on a plain name is refused with a pointer to assign", () => {
  const source = program("define constant x = 1\nset x = 2\nreturn x");
  const [error] = (importDSL(source) as { errors: Issue[] }).errors;
  assert.equal(error.line, 4);
  assert.ok(error.error);
  assert.match(error.error, /assign x = value/);
  const [issue] = preview(source).issues as (Issue & { code?: string })[];
  assert.deepEqual([issue.code, issue.line], ["invalid-lira", 4]);
});

test("inner bindings do not leak across branches or change outer mutability", () => {
  const { ir, errors } = importDSL(program("define variable n = 1\nif true\n  define constant n = 2\n  call print(n)\nassign n = 3\nreturn n")) as { ir: unknown; errors: unknown[] };
  assert.deepEqual(errors, []);
  assert.ok((emit(ir, "ts") as { code: string | null }).code);
  assert.match((emit(ir, "py") as { errors: { message: string }[] }).errors[0].message, /shadow/);
  const ts = importTypeScript("const outer = (a: number) => (b: number) => a + b") as { links: { capture: boolean; name: string }[] };
  assert.ok(ts.links.some(l => l.capture && l.name === "a"));
  assert.equal((importTypeScript("function f(){ return externalValue }") as { diagnostics: { code: number }[] }).diagnostics[0].code, 2304);
});

test("duplicate names, member writes and imported aliases respect declaration scope", () => {
  for (const text of [
    "define function f(x: number, x: number) -> number\n  return x",
    "define class C\n  define property v\n  define property v",
    'import a as b from "pkg"\ndefine constant b = 0',
  ]) assert.equal((importDSL("module m\n" + text) as { errors: Issue[] }).errors[0].code, "duplicate-name");
  const source = "module m\ndefine class C\n  define readonly property v: number\n  define method setValue()\n    set this.v = 1";
  assert.equal((importDSL(source) as { errors: Issue[] }).errors[0].code, "immutable-binding");
  assert.ok((importDSL(source.replace("method setValue", "constructor")) as { ir: unknown }).ir);
  assert.ok((importDSL('module m\nimport value as b from "pkg"\ndefine function f() -> number\n  return b') as { ir: unknown }).ir);
});

test("CLI and preview both stop at the out-of-scope reference", () => {
  const file = fileURLToPath(new URL("../../examples/v0/illegal/undeclared-binding/source.lira", import.meta.url));
  const cli = fileURLToPath(new URL("../../tools/lira.mts", import.meta.url));
  const source = readFileSync(file, "utf8");
  const { issues } = importDSL(source) as { issues: Issue[] };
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
  assert.equal((importDSL(invalid) as { errors: Issue[] }).errors[0].code, "uninitialized-name");
  assert.equal((importDSL(program("assign a = false\nreturn a")) as { errors: Issue[] }).errors[0].column, 10);
  assert.equal((importDSL(program('call print("missing", missing)\nreturn a')) as { errors: Issue[] }).errors[0].column, 25);
  assert.equal((importDSL(program("return a > 0")) as { errors: Issue[] }).errors[0].code, "return-type-mismatch");
  const unknown = "module m\ndefine class C\n  define method update()\n    set this.missing = 2";
  assert.equal((importDSL(unknown) as { errors: Issue[] }).errors[0].code, "unresolved-member");
  const source = "module m\ndefine variable n = 0\ndefine function inc()\n  assign n = n + 1";
  const { ir } = importDSL(source) as { ir: unknown };
  assert.ok((emit(ir, "ts") as { code: string | null }).code);
  assert.match((emit(ir, "py") as { errors: { message: string }[] }).errors[0].message, /global/);
  const loop = program("for a in list(1)\n  call print(a)\nreturn a");
  const previewed = preview(loop);
  assert.ok(previewed.outputs?.ts.code);
  assert.ok(previewed.outputs?.py.error);
  assert.match(previewed.outputs.py.error, /shadow/);
});
