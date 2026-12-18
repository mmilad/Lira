// LIRA-27, D071: expression lambdas and function types across targets.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const files = (source, target) => convert({ from: "ts", source }, { target });
const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("arrow constants reach Lira and Python and read back as the same IR", () => {
  const source = "const area = (w: number, h: number) => w * h\nfunction apply(g: (x: number) => number, v: number): number { return g(v) }\n";
  const r = files(source, ["lira", "py", "ts"]);
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.match(code(r, "lira"), /define constant area = \(lambda\(w: number, h: number\) -> inferred: \(w \* h\)\)/);
  assert.match(code(r, "lira"), /g: function\(number\) -> number/);
  assert.match(code(r, "py"), /area = \(lambda w, h: \(w \* h\)\)/);
  assert.match(code(r, "py"), /from collections\.abc import Callable[\s\S]*def apply\(g: Callable\[\[float\], float\], v: float\) -> float:/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("block-bodied arrows stay TypeScript-only with a reason", () => {
  const r = files("const choose = (x: string): string => { return x }\n", ["ts", "lira", "py"]);
  assert.deepEqual(r.files.map(f => f.target), ["ts"]);
  const refusal = r.issues.find(i => i.target === "lira");
  assert.equal(refusal.keyword, "ts.lambda");
  assert.match(refusal.message, /one expression as their body/);
});

test("Lira printer, parser and checker agree on lambda edge cases", () => {
  const ok = fromLira({ from: "lira", source: "module m\ndefine constant k = lambda() -> inferred: lambda(x: number) -> inferred: x\ndefine constant f: function(number) -> number? = lambda(x: number) -> number?: null\n" }, { target: ["lira", "py"] });
  assert.deepEqual(ok.issues, []);
  assert.match(code(ok, "lira"), /function\(number\) -> number\?/);
  const voidBody = fromLira({ from: "lira", source: "module m\ndefine export function main()\n  define constant f = lambda() -> inferred: call print(1)\n" }, { target: "py" });
  assert.equal(voidBody.issues[0].code, "unsupported-lambda");
});
