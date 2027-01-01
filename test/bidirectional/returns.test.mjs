import test from "node:test";
import assert from "node:assert/strict";
import { preview, previewJSON } from "../../playground/preview.mjs";
import { emit, importDSL, importTypeScript, roundTrip } from "../../tools/bidirectional/index.mjs";
import { printDSL } from "../../tools/bidirectional/dsl.mjs";

const unit = expression => 'module math\n\ndefine function f(x: number) -> number\n  return ' + expression;

test("a known type mismatch prevents all generated code and points at the expression", () => {
  const source = unit('"hello"');
  const result = preview(source);
  assert.equal(result.outputs, undefined);
  const issue = result.issues[0];
  assert.equal(issue.line, 4);
  assert.equal(issue.column, 10);
  assert.equal(issue.code, "return-type-mismatch");
  assert.match(issue.message, /expected number.*got string/i);
  const imported = importDSL(source);
  assert.equal(imported.ir, null);
  assert.equal(imported.errors[0].code, issue.code);
  assert.equal(imported.errors[0].line, 4);
  const valid = preview(unit("x + 2"));
  assert.ok(valid.outputs.ts.code && valid.outputs.py.code);
  const edited = JSON.parse(valid.outputs.json.code);
  edited.body[0].body[0].value = { kind: "literal", type: "string", value: "oops" };
  assert.equal(previewJSON(JSON.stringify(edited)).outputs, undefined);
});

test("literals, comparisons, parameters and local constants respect callable and block scope", () => {
  for (const expression of ['"a" + "b"', "true", "null", "x >= 2", "not false", "list(1)"]) {
    assert.equal(importDSL(unit(expression)).ir, null, expression);
  }
  const method = `module sample
define class Sample
  define method f(s: string) -> number
    if true
      define constant bad = "text"
      return bad
    return s`;
  assert.deepEqual(importDSL(method).errors.map(e => e.line), [6, 7]);
  const branches = `module sample
define function f(x: number) -> number
  if true
    define constant x = "text"
    return 0
  else
    return x`;
  assert.deepEqual(importDSL(branches).errors, []);
  assert.ok(importDSL(unit("null").replace("-> number", "-> number?")).ir);
  assert.ok(importDSL(unit("42").replace("-> number", "-> number?")).ir);
  assert.equal(importDSL(unit("42").replace("-> number", "-> string?")).ir, null);
  assert.equal(importDSL(unit("").trim()).ir, null);
});

test("invalid imported TS remains analyzable with its existing diagnostics", () => {
  const source = 'function f(): number { return "hello" }';
  assert.equal(importTypeScript(source).diagnostics[0].code, 2322);
  assert.ok(roundTrip(source).ok);
});

test("inferred, explicit void, typed and legacy missing results stay distinct (D060)", () => {
  const forms = {
    inferred: ["function f(x: number) { return x }", "-> inferred", null],
    typed: ["function f(x: number): number { return x }", "-> number", "number"],
    void: ["function f(x: number): void { }", "", "void"],
  };
  for (const [name, [ts, spelling, returns]] of Object.entries(forms)) {
    const { ir } = importTypeScript(ts);
    assert.equal(ir.body[0].returns, returns, name);
    const lira = printDSL(ir);
    if (spelling) assert.match(lira, new RegExp("define function f\\(x: number\\) " + spelling.replace(/[>-]/g, "\\$&")), name);
    else assert.doesNotMatch(lira, /->/, name);
    // Lira -> TypeScript keeps the inferred form as an omitted annotation.
    const back = importTypeScript(emit(importDSL(lira).ir, "ts").code).ir.body[0];
    if (name === "void") assert.ok(back.returns === "void" || !("returns" in back), name);
    else assert.equal(back.returns, returns, name);
  }
  // The legacy portable default (no arrow, no returns field) still means void
  // and stays different from an inferred result in the IR.
  const legacy = importDSL("module m\ndefine function f(x: number)\n  call print(x)").ir.body[0];
  assert.equal("returns" in legacy, false);
  const inferred = importDSL("module m\ndefine function f(x: number) -> inferred\n  call print(x)").ir.body[0];
  assert.equal(inferred.returns, null);
  assert.ok(importDSL("module m\ndefine function f(x: number) -> inferred\n  return x\ndefine function g() -> string\n  return call f(1)").errors.some(e => e.code === "return-type-mismatch"));
});
