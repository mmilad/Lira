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

// LIRA-83: all, any, len and range are ordinary Lira names. A user function
// with one of them must not change what a generated helper computes.
test("user functions named like Python builtins do not change the list helpers", async () => {
  const { execFileSync } = await import("node:child_process");
  const { default: ts } = await import("typescript");
  const shadows = {
    all: "define function all(x: number) -> boolean\n  return false",
    any: "define function any(x: number) -> boolean\n  return true",
    len: "define function len(x: number) -> number\n  return 0",
    range: "define function range(x: number) -> number\n  return 0",
  };
  for (const [name, shadow] of Object.entries(shadows)) {
    const source = ["module m", shadow,
      "define function check(xs: list[number]) -> boolean\n  return call xs.every(lambda(x) -> inferred: x > 0)",
      "define function found(xs: list[number]) -> boolean\n  return call xs.some(lambda(x) -> inferred: x < 0)",
      "define function total(xs: list[number]) -> number\n  return call xs.reduce(lambda(s, x) -> inferred: s + x, 0)",
      "define export function main()\n  call print(check(list(1, 2)))\n  call print(found(list(1, 2)))\n  call print(total(list(1, 2)))",
    ].join("\n") + "\n";
    const r = fromLira({ from: "lira", source }, { target: ["ts", "py"], entry: true });
    assert.deepEqual(r.issues.filter(i => i.blocking), [], name);
    assert.match(code(r, "py"), new RegExp(`\ndef ${name}\\(`), name);
    // Python's text stdout writes CRLF on Windows (LIRA-72).
    const run = (bin, args) => execFileSync(bin, args, { encoding: "utf8" }).replace(/\r\n/g, "\n");
    const js = ts.transpile(code(r, "ts"), { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext });
    assert.equal(run(process.execPath, ["--input-type=module", "-e", js]), "true\nfalse\n3\n", name + " ts");
    assert.equal(run("python3", ["-I", "-B", "-X", "utf8", "-c", code(r, "py")]), "true\nfalse\n3\n", name + " py");
  }
});

test("Python refuses bindings whose spelling it would normalize, without blocking TypeScript", () => {
  const sources = [
    "function _\uFF4Cira_builtins(n: number): number { return n }\nfunction f(xs: number[]): boolean { return xs.every(x => x > 0) }\n",
    "function K(): number { return 1 }\nfunction \u212A(): number { return 2 }\n",
  ];
  for (const source of sources) {
    const r = convert({ from: "ts", source }, { target: ["ts", "py"] });
    assert.ok(code(r, "ts"));
    assert.equal(code(r, "py"), undefined);
    const issue = r.issues.find(i => i.blocking && i.target === "py");
    assert.equal(issue?.code, "unsupported-output");
    assert.match(issue?.message ?? "", /Python normalizes the identifier/);
    assert.ok(issue.path?.startsWith("/body/"));
  }
  const ordinary = convert({ from: "ts", source: "function café(x: number): number { return x }\n" }, { target: "py" });
  assert.equal(ordinary.ok, true);
  assert.match(code(ordinary, "py"), /def café\(/);
});
