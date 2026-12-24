// LIRA-29 (D087): methods called on a computed receiver (a call result, an
// index or a parenthesized value). Behavior in both runtimes is compared by
// test/soundness/accept/chained-calls.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer chained calls reach Lira and Python and round-trip", () => {
  const source = [
    "const canonical = (key: string) => key.trim().toLowerCase()",
    "type Product = { cost: number }",
    "const priceLabel = (p: Product) => \"$\" + (p.cost * 1.2).toFixed(2)",
    "const shout = (xs: string[]) => xs.filter((x) => x.length > 0).map((x) => x.toUpperCase()).join(\" \")",
    "class Box { size(): number { return 2 } make(): Box { return new Box() } }",
    "const nested = (b: Box) => b.make().make().size()",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir", "facts"] });
  assert.deepEqual(blocking(r), []);
  assert.deepEqual(r.ir.body[0].init.expression, {
    kind: "invoke", name: "toLowerCase", args: [],
    receiver: { kind: "call", callee: { kind: "member", parts: ["key", "trim"] }, args: [] },
  });
  const lira = code(r, "lira");
  assert.match(lira, /call key\.trim\(\)\.toLowerCase\(\)/);
  assert.match(lira, /call \(p\.cost \* 1\.2\)\.toFixed\(2\)/);
  assert.match(lira, /call b\.make\(\)\.make\(\)\.size\(\)/);
  const py = code(r, "py");
  assert.ok(py.includes("_lira_lower(_lira_trim(key))"));
  assert.ok(py.includes("_lira_to_fixed((p[\"cost\"] * 1.2), 2.0)"));
  assert.ok(py.includes("_lira_join(_lira_map(_lira_filter(xs, "));
  assert.ok(py.includes("b.make().make().size()"));
  const calls = JSON.parse(code(r, "facts")).operations.filter(o => o.action === "call").map(o => o.name);
  assert.ok(calls.includes("key.trim") && calls.includes("key.trim().toLowerCase"), calls.join());
  const again = fromLira({ from: "lira", source: lira }, { target: "ts" });
  assert.deepEqual(blocking(again), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("chained calls check their receiver like any call", () => {
  const codes = body => blocking(fromLira({ from: "lira", source:
    `module m\ndefine class Box\n  define private method hidden() -> number\n    return 1\n  define method me() -> Box\n    return this\n  define static method make() -> Box\n    return construct Box()\ndefine function f(s: string, maybe: string?, b: Box) -> number\n  ${body}\n  return 1\n` }, { target: ["ts", "py"] })).map(i => i.code);
  assert.deepEqual(codes("define constant a = call s.trim().toLowerCase()"), []);
  assert.deepEqual(codes("define constant a = call s.trim().padStart(2)"), ["unresolved-member"]);
  assert.deepEqual(codes("define constant a = call b.me().missing()"), ["unresolved-member"]);
  assert.deepEqual(codes("define constant a = call b.me().hidden()"), ["inaccessible-member"]);
  assert.deepEqual(codes("define constant a = call b.me().make()"), ["invalid-call"]);
  assert.deepEqual(codes("define constant a = call (if true then maybe else s).trim()"), ["nullable-access"]);
  assert.deepEqual(codes("define constant a = call s.trim().split(1)"), ["argument-type-mismatch"]);
  // A chained call cannot be a statement yet.
  const statement = fromLira({ from: "lira", source: "module m\ndefine function f(s: string)\n  call s.trim().toLowerCase()\n" }, { target: "ts" });
  assert.match(blocking(statement)[0].message, /chained call cannot be a statement/);
  // A property of a call result has no Lira form yet. LIRA-118 (D117): it is
  // a TypeScript-only chain now (it was opaque text), so Lira still refuses it.
  const property = convert({ from: "ts", source: "const n = (s: string) => s.trim().length\n" }, { target: ["lira"] });
  assert.ok(blocking(property).some(i => i.keyword === "ts.chain"));
  assert.equal(property.ir.body[0].init.expression.kind, "ts.chain");
});
