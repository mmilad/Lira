import test from "node:test";
import assert from "node:assert/strict";
import { preview, previewJSON } from "../../playground/preview.mjs";
import { importDSL, importTypeScript, roundTrip } from "../../tools/bidirectional/index.mjs";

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
