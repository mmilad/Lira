// Independent review tests for LIRA-55 (Claude, reviewing 46c5b7f).
// Expected behavior: a Python -> IR -> Python round trip keeps CPython semantics,
// or the construct stays opaque. These tests fail on 46c5b7f.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/python";

const py = (source: string) => {
  const r = convert({ from: "py", source, moduleName: "m" }, { target: ["py", "ts"] });
  return { py: r.files.find(f => f.target === "py")?.code, ts: r.files.find(f => f.target === "ts")?.code, issues: r.issues };
};

test("not binds tighter than and/or: Python output keeps CPython meaning", () => {
  // CPython: BoolOp(And, [UnaryOp(Not, a), b]). Lezer 1.1.22 parses not (a and b).
  const r = py("def f(a: bool, b: bool) -> bool:\n    return not a and b\n");
  assert.ok(r.py);
  assert.doesNotMatch(r.py, /not \(a and b\)/);
  assert.match(r.py, /return \(?\(?not a\)? and b\)?/);
  const r2 = py("def f(a: bool, b: bool, c: bool) -> bool:\n    return a and not b or c\n");
  assert.ok(r2.py);
  assert.doesNotMatch(r2.py, /not \(b or c\)/);
});

test("positional-only marker is not dropped from a modeled signature", () => {
  // CPython: f(a=1.0) raises TypeError for def f(a, /). Dropping / makes it legal.
  const r = py("def f(a: float, /) -> float:\n    return a\n");
  assert.ok(r.py);
  assert.match(r.py, /def f\(a: float, \/\)/);
});
