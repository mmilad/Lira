// LIRA-79: TypeScript orders strings by UTF-16 code unit, Python by code point.
import test from "node:test";
import assert from "node:assert/strict";
import { convert as fromPython } from "@mmilad/lira/python";
import { convert } from "@mmilad/lira";

test("Python string ordering is refused for TypeScript and Lira at its source range", () => {
  const source = "def f(s: str, t: str) -> bool:\n    return s < t\n";
  const r = fromPython({ from: "py", source, moduleName: "m" }, { target: ["py", "ts", "lira"] });
  assert.deepEqual(r.files.map(f => f.target), ["py"]);
  assert.match(r.files[0].code, /return \(?s < t\)?/);
  const refusals = r.issues.filter(i => i.keyword === "py.str.order");
  assert.deepEqual(refusals.map(i => i.target), ["ts", "lira"]);
  assert.equal(source.slice(refusals[0].start, refusals[0].end), "s < t");
  assert.equal(refusals[0].line, 2);
});

test("Python number ordering still reaches TypeScript", () => {
  const r = fromPython({ from: "py", source: "def f(a: float, b: float) -> bool:\n    return a <= b\n", moduleName: "m" }, { target: "ts" });
  assert.deepEqual(r.issues, []);
  assert.match(r.files[0].code, /\(a <= b\)/);
});

test("Lira string ordering compares UTF-16 keys in Python, numbers stay plain", () => {
  const source = "module m\ndefine function f(s: string, t: string, a: number, b: number) -> boolean\n  return s < t and a < b\n";
  const py = convert({ from: "lira", source }, { target: "py" }).files[0].code;
  assert.match(py, /_lira_utf16\(s\) < _lira_utf16\(t\)/);
  assert.match(py, /\(a < b\)/);
});
