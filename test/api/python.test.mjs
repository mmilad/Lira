import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { convert, compile, validate, parse } from "@mmilad/lira/python";
import { convert as portable } from "@mmilad/lira";

const input = source => ({ from: "py", source, moduleName: "math_demo" });
const sample = "def scale(x: float) -> float:\n    return x * 2.0\n";
const file = (result, target) => result.files.find(f => f.target === target).code;

test("typed Python reaches shared IR, Lira, TypeScript, facts and editable Python", () => {
  const r = convert(input(sample), { target: ["lira", "ts", "py", "description", "facts", "json"], sourceMap: true });
  assert.deepEqual(r.issues, []);
  assert.match(file(r, "lira"), /define function scale\(x: number\) -> number/);
  assert.match(file(r, "ts"), /function scale\(x: number\): number/);
  assert.match(file(r, "description"), /function scale/);
  assert.ok(JSON.parse(file(r, "facts")).operations.some(o => o.action === "return"));
  for (const f of r.files.filter(f => ["py", "ts"].includes(f.target))) {
    assert.ok(f.map.some(m => m.source && sample.slice(m.source.start, m.source.end).includes("return")));
  }
  const doc = JSON.parse(file(r, "json"));
  assert.equal(doc.version, 2);
  assert.deepEqual(parse({ from: "json", source: JSON.stringify(doc) }).ir, r.ir);
  assert.equal(portable({ from: "json", source: JSON.stringify(doc) }, { target: "py" }).issues[0].code, "requires-python");
  doc.ir.body[0].body[0].value.right.value = 3;
  const edited = compile(doc.ir, { target: "py" });
  assert.match(file(edited, "py"), /x \* 3\.0/);
  assert.deepEqual(parse(input(file(edited, "py"))).ir, doc.ir);
  doc.ir.body[0].unknown = true;
  assert.equal(validate(doc.ir).ok, false);
  assert.equal(parse({ from: "json", source: JSON.stringify({ ...doc, version: 1 }) }).ok, false);
});

test("opaque constructs and integer semantics survive JSON with located refusals", () => {
  const source = "# ☃\r\ndef exact(n: int) -> int:\r\n    return n + 9007199254740993\r\n\r\n@wrap\r\ndef f():\r\n    return [i for i in xs]\r\n";
  const r = convert(input(source), { target: ["ts", "lira", "py", "keywords", "json"] });
  assert.deepEqual(r.files.map(f => f.target), ["py", "keywords", "json"]);
  assert.ok(JSON.parse(file(r, "keywords")).keywords.includes("py.type.int"));
  const refusal = r.issues.find(i => i.keyword === "py.type.int");
  assert.equal(source.slice(refusal.start, refusal.end), "int");
  assert.equal(refusal.line, 2);
  assert.match(file(r, "py"), /9007199254740993/);
  assert.ok(file(r, "py").includes("@wrap\r\ndef f():\r\n    return [i for i in xs]"));
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
});

test("Python syntax recovery fails explicitly, Python division cannot become JS division", () => {
  const invalid = convert(input("def f(:\n"), { target: "py" });
  assert.equal(invalid.issues[0].code, "py-syntax");
  assert.equal(invalid.issues[0].line, 1);
  assert.deepEqual(invalid.files, []);
  const r = convert(input(sample.replace("*", "/")), { target: ["py", "ts"] });
  assert.equal(r.files.length, 1);
  assert.equal(r.issues[0].keyword, "py.syntax.BinaryExpression");
  assert.doesNotMatch(file(r, "py"), /_lira_div/);
});

test("typed methods, control flow and native opaque code have stable structure", () => {
  const source = `class Flag:
    def keep(self, x: bool) -> bool:
        while x:
            if x:
                break
            else:
                continue
        return x
`;
  const r = convert(input(source), { target: ["py", "lira"] });
  assert.equal(r.ir.body[0].members[0].body[0].op, "while");
  assert.ok(r.issues.some(i => i.keyword === "py.class"));
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  const empty = convert(input("def noop() -> None:\n    pass"), { target: ["lira", "py"] });
  assert.deepEqual(empty.ir.body[0].body, []);
  assert.match(file(empty, "py"), /pass/);
  const opaque = "def untyped(x):\n    return f'hi {x}'\n";
  assert.equal(file(convert(input(opaque), { target: "py" }), "py"), opaque);
});

test("all checked-in Python goldens round trip, remain valid Python and keep exact opaque slices", () => {
  const dir = new URL("../lira_output/py/", import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter(name => name.endsWith(".py"));
  assert.ok(files.length >= 28);
  const results = [];
  for (const name of files) {
    const source = readFileSync(new URL(name, dir), "utf8");
    const r = convert(input(source), { target: ["py", "json"] });
    assert.deepEqual(r.issues, [], name);
    const code = file(r, "py");
    assert.deepEqual(parse(input(code)).ir, r.ir, name);
    for (const [i, node] of r.ir.body.entries()) {
      if (node.op !== "opaque") continue;
      const span = r.spans["/body/" + i];
      assert.equal(source.slice(span.start, span.end), node.text);
      assert.ok(code.includes(node.text));
    }
    results.push(code);
  }
  execFileSync("python3", ["-I", "-c", "import ast,json,sys\nfor s in json.load(sys.stdin): ast.parse(s)"],
    { input: JSON.stringify(results) });
});

test("native statements block translation at their own span and leave siblings visible", () => {
  const source = "def clean(x: str) -> str:\n    label = x.strip()\n    return label\n";
  const r = convert(input(source), { target: ["lira", "py", "facts"] });
  const [assign, ret] = r.ir.body[0].body;
  assert.equal(assign.op, "opaque");
  assert.equal(ret.op, "return");
  assert.equal(r.issues[0].path, "/body/0/body/0");
  assert.equal(source.slice(r.issues[0].start, r.issues[0].end), "label = x.strip()");
  assert.equal(file(r, "py"), source);
  assert.ok(JSON.parse(file(r, "facts")).operations.some(o => o.action === "return"));
});

test("CPython agrees on boolean precedence and positional-only calls after reprinting", () => {
  const sources = [];
  for (const left of ["and", "or"]) {
    for (const right of ["and", "or"]) {
      for (const a of ["a", "not a", "not not a"]) {
        for (const b of ["b", "not b"]) {
          sources.push(`def f(a: bool, b: bool, c: bool) -> bool: return ${a} ${left} ${b} ${right} c`);
        }
      }
    }
  }
  sources.push("def f(a: bool, b: bool) -> bool: return not (a or b)",
    "def f(a: float, /) -> float: return a",
    "def f(a: float, /, b: float) -> float: return a + b",
    "class C:\n    def f(self, a: float, /) -> float: return a");
  const pairs = sources.map(source => {
    const r = convert(input(source), { target: ["py", "ts", "lira"] });
    assert.deepEqual(r.files.map(f => f.target), ["py"], source);
    return [source, file(r, "py")];
  });
  // Only these fixed test functions are executed.
  execFileSync("python3", ["-I", "-c", `
import ast, json, sys
for before, after in json.load(sys.stdin):
    assert ast.dump(ast.parse(before)) == ast.dump(ast.parse(after)), (before, after)
    if before.startswith("def f(a: float, /)"):
        ns = {}
        exec(after, ns)
        assert ns["f"](1.0) == 1.0
        try:
            ns["f"](a=1.0)
        except TypeError:
            continue
        raise AssertionError("keyword binding became legal")
`], { input: JSON.stringify(pairs) });
});
