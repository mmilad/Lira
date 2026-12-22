// Unannotated Python definitions keep their callable identity, source spans
// and direct body evidence. Their types stay unknown: the reader never
// guesses one, facts leave such types out, and TypeScript and Lira output is
// refused exactly where an annotation is missing. Python output is unchanged
// in meaning (CPython parses it to the same AST).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { convert, compile, parse } from "@mmilad/lira/python";
import { convert as portable } from "@mmilad/lira";

const input = source => ({ from: "py", source, moduleName: "m" });
const file = (result, target) => result.files.find(f => f.target === target)?.code;
const OMITTED = { kind: "opaque", language: "py", syntax: "OmittedAnnotation", text: "" };
const slice = (source, span) => source.slice(span.start, span.end);
const typesUnder = (facts, at) => Object.keys(facts.types).filter(p => p === at || p.startsWith(at + "/"));
// Only parses with CPython; no input is executed.
const sameAst = pairs => execFileSync("python3", ["-I", "-c",
  "import ast, json, sys\nfor a, b in json.load(sys.stdin):\n    assert ast.dump(ast.parse(a)) == ast.dump(ast.parse(b)), (a, b)"],
  { input: JSON.stringify(pairs) });

test("an unannotated function keeps identity, spans and body evidence with unknown types", () => {
  const source = "def f(x):\n    return x\n";
  const r = convert(input(source), { target: ["json", "facts"] });
  assert.deepEqual(r.issues, []);
  const [fn] = r.ir.body;
  assert.equal(fn.op, "define");
  assert.equal(fn.kind, "function");
  assert.equal(fn.name, "f");
  assert.deepEqual(fn.params, [{ name: "x", type: OMITTED }]);
  assert.deepEqual(fn.returns, OMITTED);
  assert.deepEqual(fn.body, [{ op: "return", value: { kind: "ref", name: "x" } }]);
  assert.equal(slice(source, r.spans["/body/0"]), "def f(x):\n    return x");
  assert.equal(slice(source, r.spans["/body/0/params/0"]), "x");
  assert.equal(slice(source, r.spans["/body/0/params/0/type"]), "x");
  // The missing result annotation is located right after the parameter list.
  assert.deepEqual(r.spans["/body/0/returns"], { start: 8, end: 8 });
  assert.equal(slice(source, r.spans["/body/0/body/0"]), "return x");
  const facts = JSON.parse(file(r, "facts"));
  assert.deepEqual(facts.operations, [
    { action: "function", name: "f", at: "/body/0", scope: "" },
    { action: "read", name: "x", at: "/body/0/body/0/value", scope: "/body/0" },
    { action: "return", name: "x", at: "/body/0/body/0", scope: "/body/0" },
  ]);
  assert.deepEqual(facts.types, {});
  assert.deepEqual(facts.spans, r.spans);
  assert.deepEqual(JSON.parse(file(r, "json")).ir, r.ir);
});

test("parameter-only and return-only annotations stay modeled, native and refused by portable targets", () => {
  const cases = [
    ["def f(x) -> float:\n    return x\n", ["/body/0/params/0/type"]],
    ["def f(x: float):\n    return x\n", ["/body/0/returns"]],
    ["def f(x, y: str):\n    return y\n", ["/body/0/params/0/type", "/body/0/returns"]],
    ["def f(x):\n    return x\n", ["/body/0/params/0/type", "/body/0/returns"]],
  ];
  const pairs = [];
  for (const [source, paths] of cases) {
    const r = convert(input(source), { target: ["ts", "lira", "py", "facts"] });
    assert.equal(r.ir.body[0].op, "define", source);
    assert.deepEqual(r.files.map(f => f.target), ["py", "facts"], source);
    assert.equal(r.ok, false, source);
    for (const target of ["ts", "lira"]) {
      const refusals = r.issues.filter(i => i.target === target);
      assert.deepEqual(refusals.map(i => [i.keyword, i.path]), paths.map(p => ["py.syntax.OmittedAnnotation", p]), source + target);
      assert.ok(refusals.every(i => i.blocking && Number.isInteger(i.start) && /unknown/.test(i.message)), source + target);
    }
    assert.equal(file(r, "py"), source, source);
    assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir, source);
    assert.deepEqual(JSON.parse(file(r, "facts")).types, {}, source);
    pairs.push([source, file(r, "py")]);
  }
  sameAst(pairs);
});

test("facts leave types unknown wherever an unannotated callable is involved and keep annotated types", () => {
  const source = "def f(x):\n    y = x * 2.0\n    return y + 1.0\n\n\n" +
    "def g(a: float) -> float:\n    b = f(a)\n    return b * 2.0\n\n\n" +
    "def h(a: float) -> float:\n    return a * 2.0\n";
  const r = convert(input(source), { target: ["facts", "py"] });
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.ir.body.map(n => n.op), ["define", "define", "define"]);
  const facts = JSON.parse(file(r, "facts"));
  // Python does not promise that x * 2.0 is a float for an unknown x.
  assert.deepEqual(typesUnder(facts, "/body/0"), []);
  assert.deepEqual(typesUnder(facts, "/body/1"), []);
  assert.equal(facts.types["/body/2/body/0/value"], "number");
  assert.ok(facts.operations.some(o => o.action === "variable" && o.name === "y" && o.scope === "/body/0"));
  assert.ok(facts.operations.some(o => o.action === "call" && o.name === "f" && o.scope === "/body/1"));
  assert.ok(facts.operations.some(o => o.action === "forward" && o.name === "a" && o.scope === "/body/1"));
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  sameAst([[source, file(r, "py")]]);
  // Annotated Python keeps its types.
  const typed = convert(input(source.replace("def f(x):", "def f(x: float) -> float:")), { target: "facts" });
  const typedFacts = JSON.parse(file(typed, "facts"));
  assert.equal(typedFacts.types["/body/0/body/1/value"], "number");
  assert.equal(typedFacts.types["/body/1/body/1/value"], "number");
});

test("unannotated method parameters are modeled; other signatures keep their previous representation", () => {
  const source = "class C:\n    def f(self, x) -> float:\n        return x\n    def g(self):\n        return 1\n";
  const r = convert(input(source), { target: ["py", "ts", "lira"] });
  const [f, g] = r.ir.body[0].members;
  assert.equal(f.op, "define");
  assert.deepEqual(f.params, [{ name: "self", type: "py.self" }, { name: "x", type: OMITTED }]);
  // A method without a result annotation stays a native member, as before.
  assert.equal(g.op, "opaque");
  assert.deepEqual(r.files.map(x => x.target), ["py"]);
  assert.equal(file(r, "py"), source);
  for (const opaque of ["def f(x=1):\n    return x\n", "def f(*a):\n    return a\n", "async def f(x):\n    return x\n",
    "@d\ndef f(x):\n    return x\n", "def f(x):  # note\n    return x\n", "def f(x: float, y=2.0) -> float:\n    return x\n",
    "def f(a, /):\n    return a\n", "def f(a, *, b):\n    return a\n"]) {
    const o = convert(input(opaque), { target: ["py", "ts"] });
    assert.equal(o.ir.body[0].op, "opaque", opaque);
    assert.equal(file(o, "py"), opaque, opaque);
    assert.deepEqual(o.files.map(x => x.target), ["py"], opaque);
  }
});

test("omitted annotations cannot be rewritten through JSON and stay Python-only", () => {
  const r = convert(input("def f(x):\n    return x\n"), { target: "json" });
  const doc = JSON.parse(file(r, "json"));
  assert.equal(compile(doc.ir, { target: "py" }).ok, true);
  const forged = structuredClone(doc.ir);
  forged.body[0].returns.text = "float";
  assert.equal(compile(forged, { target: "py" }).ok, false);
  assert.equal(portable({ from: "json", source: JSON.stringify(doc) }, { target: "ts" }).issues[0].code, "requires-python");
  const ts = compile(doc.ir, { target: ["ts", "lira"] });
  assert.deepEqual(ts.files, []);
  assert.ok(ts.issues.every(i => i.keyword === "py.syntax.OmittedAnnotation"));
});

test("real colorsys yields callable profiles without guessed types or portable output", () => {
  // find_spec locates the standard module without importing or running it.
  const source = execFileSync("python3", ["-I", "-c",
    "import importlib.util, sys\nsys.stdout.buffer.write(open(importlib.util.find_spec('colorsys').origin, 'rb').read())"]).toString("utf8");
  const r = convert(input(source), { target: ["ts", "lira", "py", "facts"] });
  assert.ok(r.ir, JSON.stringify(r.issues[0]));
  const modeled = r.ir.body.map((n, i) => [n, "/body/" + i]).filter(([n]) => n.op === "define" && n.kind === "function");
  assert.ok(modeled.length >= 1, "colorsys has at least one modeled callable");
  // D094: comments and return a, b no longer hide functions; every module
  // level def is modeled (CPython 3.12: two before D094, all seven after).
  assert.deepEqual(modeled.map(([n]) => n.name), [...source.matchAll(/^def (\w+)\(/gm)].map(m => m[1]));
  assert.ok(!r.ir.body.some(n => n.op === "opaque" && n.syntax === "FunctionDefinition"));
  const facts = JSON.parse(file(r, "facts"));
  assert.ok(facts.operations.some(o => o.action === "opaque" && o.name === "py.Comment" && o.scope !== ""));
  for (const [n, at] of modeled) {
    assert.ok(slice(source, r.spans[at]).startsWith("def " + n.name + "("), n.name);
    assert.ok(facts.operations.some(o => o.action === "function" && o.name === n.name && o.at === at), n.name);
    assert.ok(facts.operations.some(o => o.scope === at), n.name);
    assert.deepEqual(typesUnder(facts, at), [], n.name);
  }
  assert.deepEqual(r.files.map(f => f.target), ["py", "facts"]);
  for (const target of ["ts", "lira"]) {
    assert.ok(r.issues.some(i => i.target === target && i.keyword === "py.syntax.OmittedAnnotation"), target);
  }
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  sameAst([[source, file(r, "py")]]);
});
