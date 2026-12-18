// LIRA-75: symbol ids stay stable when unrelated code is inserted above.
import test from "node:test";
import assert from "node:assert/strict";
import { parse, symbolsOf } from "@mmilad/lira";
import { parse as parseTs } from "@mmilad/lira/typescript";
import { parse as parsePy } from "@mmilad/lira/python";

const ids = ir => symbolsOf(ir).map(s => s.id);
const byId = ir => Object.fromEntries(symbolsOf(ir).map(s => [s.id, s]));

test("Lira: ids are qualified, locals belong to their callable, duplicates are numbered", () => {
  const ir = parse({ from: "lira", source: `module m
define class C
  define public method go(x: number) -> number
    define variable y: number = x
    if x > 0
      define variable y: number = 1
      return y
    return y
define class D
  define public method go() -> number
    return 1
` }).ir;
  assert.deepEqual(ids(ir), ["m:C", "m:C.go", "m:C.go.x", "m:C.go.y", "m:C.go.y#2", "m:D", "m:D.go"]);
  assert.equal(byId(ir)["m:C.go.y#2"].path, "/body/0/members/0/body/1/then/0");
  assert.equal(byId(ir)["m:C.go"].container, "m:C");
});

test("TypeScript: inserting code above keeps every existing id and moves only paths", () => {
  const before = "export function area(w: number, h: number): number {\n  const a = w * h\n  return a\n}\nclass Box { size: number = 1 }\n";
  const after = "import { log } from './log'\nfunction helper(): number { return 2 }\n" +
    before.replace("  const a", "  const pad = 0\n  const a");
  const a = byId(parseTs({ from: "ts", source: before }).ir), b = byId(parseTs({ from: "ts", source: after }).ir);
  assert.deepEqual(Object.keys(a), ["input:area", "input:area.w", "input:area.h", "input:area.a", "input:Box", "input:Box.size"]);
  for (const id of Object.keys(a)) assert.equal(b[id]?.kind, a[id].kind, id);
  assert.equal(a["input:area.a"].path, "/body/0/body/0");
  assert.equal(b["input:area.a"].path, "/body/2/body/1");
  assert.ok(b["input:helper"] && b["input:log"] && b["input:area.pad"]);
});

test("Python: methods and parameters get ids; opaque text contributes none", () => {
  const ir = parsePy({ from: "py", moduleName: "shapes", source: "class Sq:\n    def area(self, s: float) -> float:\n        return s * s\n\n@wrap\ndef hidden(q: float) -> float:\n    return q\n" }).ir;
  assert.deepEqual(ids(ir), ["shapes:Sq", "shapes:Sq.area", "shapes:Sq.area.self", "shapes:Sq.area.s"]);
});
