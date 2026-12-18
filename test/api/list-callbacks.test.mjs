// LIRA-86 (first part): map, filter, some, every and reduce on lists, with
// lambda parameters typed by the call.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("TypeScript callbacks with contextual parameters reach Lira and Python", () => {
  const source = [
    "class Item { price: number = 1; ok: boolean = true }",
    "const total = (items: Item[]) => items.reduce((sum, item) => sum + item.price, 0)",
    "const okOnly = (items: Item[]) => items.filter((i) => i.ok)",
    "const prices = (items: Item[]) => items.map((i: Item) => i.price)",
    "function anyOk(items: Item[]): boolean { return items.some((i) => i.ok) && items.every((i) => i.price > 0) }",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.deepEqual(r.ir.body[1].init.expression.args[0].params, [{ name: "sum", type: null }, { name: "item", type: null }]);
  assert.match(code(r, "lira"), /call items\.reduce\(\(lambda\(sum, item\) -> inferred: \(sum \+ item\.price\)\), 0\)/);
  assert.match(code(r, "py"), /_lira_reduce\(items, \(lambda sum, item: \(sum \+ item\.price\)\), 0\.0\)/);
  assert.match(code(r, "py"), /_lira_filter\(items, \(lambda i: i\.ok\)\)/);
  assert.match(code(r, "ts"), /items\.map\(\(\(i: Item\) => i\.price\)\)/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(again.issues.filter(i => i.blocking), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("callbacks must take exactly what Lira passes and return what the method needs", () => {
  const codes = body => fromLira({ from: "lira", source: `module m\ndefine function f(xs: list[number]) -> number\n  ${body}\n  return 1\n` }, { target: ["ts"] })
    .issues.filter(i => i.blocking).map(i => i.code);
  assert.deepEqual(codes("define constant a = call xs.map(lambda(x, i) -> inferred: x + i)"), ["argument-count-mismatch"]);
  assert.deepEqual(codes("define constant a = call xs.filter(lambda(x) -> inferred: x)"), ["condition-type-mismatch"]);
  assert.deepEqual(codes("define constant a = call xs.some(lambda(x: string) -> boolean: true)"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("define constant a = call xs.reduce(lambda(s, x) -> inferred: \"n\", 0)"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("define constant a = call xs.reduce(lambda(s, x) -> inferred: s + x)"), ["argument-count-mismatch"]);
  assert.deepEqual(codes("define constant g = lambda(x) -> inferred: x + 1"), ["unsupported-lambda"]);
  // find returns undefined in TypeScript when nothing matches, which Lira has no value for yet.
  assert.ok(codes("define constant a = call xs.find(lambda(x) -> inferred: x > 1)").includes("unresolved-member"));
});

test("the Python helpers see the elements present at the start of the call", async () => {
  const { execFileSync } = await import("node:child_process");
  const r = fromLira({ from: "lira", source: "module m\ndefine function f(xs: list[number]) -> list[number]\n  return call xs.map(lambda(x) -> inferred: x)\n" }, { target: "py" });
  const helpers = code(r, "py").replace(/\ndef f[\s\S]*$/, "\n");
  const script = helpers + [
    "xs = [1.0, 2.0]",
    "print(_lira_map(xs, lambda x: xs.append(x) or x))",
    "try:\n    _lira_map(xs, lambda x: xs.pop())\nexcept RuntimeError as e:\n    print(e)",
  ].join("\n") + "\n";
  assert.equal(execFileSync("python3", ["-I", "-c", script], { encoding: "utf8" }).replace(/\r\n/g, "\n"), "[1.0, 2.0]\nlist shrank during a callback\n");
});
