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
  // An unannotated definition is modeled with unknown types; its native return
  // value keeps its text and gains parentheses, like in annotated functions.
  const untyped = convert(input("def untyped(x):\n    return f'hi {x}'\n"), { target: "py" });
  assert.equal(untyped.ir.body[0].op, "define");
  assert.equal(file(untyped, "py"), "def untyped(x):\n    return (f'hi {x}')\n");
  assert.deepEqual(parse(input(file(untyped, "py"))).ir, untyped.ir);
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

// D092 (LIRA-77): locals, calls and elif chains reach TypeScript; both
// runtimes compute the same results for fixed inputs.
test("typed Python with branches, locals and calls runs the same in CPython and TypeScript", async () => {
  const source = `def clamp(x: float, lo: float, hi: float) -> float:
    if x < lo:
        return lo
    elif x > hi:
        return hi
    else:
        return x


def score(a: float, b: float) -> float:
    total: float = a * 2.0
    bonus = 0.0
    if total > 10.0:
        bonus = 5.0
    elif total > 5.0:
        bonus = 1.0
    elif total > 2.5:
        bonus = 0.5
    total = total + bonus
    n = 0.0
    while n < 3.0:
        total = total - clamp(b, 0.0, 1.0)
        n = n + 1.0
        if total < 0.0:
            break
    return clamp(total, 0.0, 100.0)


def label(ok: bool, name: str) -> str:
    prefix = "no "
    if ok:
        prefix = "yes "
    return prefix + name
`;
  const r = convert(input(source), { target: ["ts", "lira", "py"] });
  assert.deepEqual(r.issues, []);
  assert.match(file(r, "lira"), /define variable total: number = \(a \* 2\)\n  define variable bonus = 0/);
  assert.match(file(r, "lira"), /assign total = \(total - call clamp\(b, 0, 1\)\)/);
  assert.equal(r.ir.body[0].body[0].else[0].op, "if");
  // The Python writer prints the nested if as elif again and reads back the same IR.
  assert.match(file(r, "py"), /    elif \(x > hi\):\n        return hi\n    else:/);
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  const calls = [["score", [1, 0.25]], ["score", [3, 0.5]], ["score", [6, 2]], ["score", [1.3, 0.1]], ["score", [0.1, 0.7]],
    ["clamp", [5, 0, 1]], ["label", [true, "a"]], ["label", [false, "b"]]];
  const ts = (await import("typescript")).default;
  const js = ts.transpileModule(file(r, "ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const fns = new Function(js + "\nreturn { clamp, score, label };")();
  const fromTs = calls.map(([f, args]) => fns[f](...args));
  // Only this fixed test source runs in CPython.
  const fromPy = JSON.parse(execFileSync("python3", ["-I", "-c",
    "import json, sys\nsrc, calls = json.load(sys.stdin)\nns = {}\nexec(src, ns)\n" +
    "print(json.dumps([ns[f](*[float(a) if type(a) is int else a for a in args]) for f, args in calls]))"],
    { input: JSON.stringify([source, calls]) }).toString());
  assert.deepEqual(fromTs, fromPy);
});

test("Python assignments Lira cannot keep exact stay native", () => {
  const cases = [
    "def f(x: float) -> float:\n    f = 2.0\n    return x\n",          // module name: Python makes it local
    "def f(x: float) -> float:\n    x: float = 1.0\n    return x\n",      // re-annotation of a visible name
    "def f(x: float) -> float:\n    y = 2\n    return x\n",               // int literal
    "def f(x: float) -> float:\n    y = x\n    y += 1.0\n    return y\n", // augmented assignment
    "def f(x: float) -> float:\n    a = b = x\n    return a\n",           // chained assignment
    "def f(x: float) -> float:\n    print(x)\n    return x\n",            // print formats floats differently
    "def f(x: float) -> float:\n    return g(x=x)\n",                     // keyword argument
  ];
  for (const source of cases) {
    const r = convert(input(source), { target: ["py", "ts"] });
    assert.ok(r.issues.some(i => i.keyword?.startsWith("py.syntax.")), source);
    // Native statements keep their text; a native expression gains parentheses.
    assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir, source);
  }
  const scoped = convert(input("def f(x: float) -> float:\n    if x > 0.0:\n        y = 1.0\n    else:\n        y = 2.0\n    return y\n"), { target: ["ts"] });
  assert.match(scoped.issues[0].message, /Undeclared name y/);
});

// D093 (LIRA-77): input CPython rejects is refused even where Lezer recovers.
test("invalid Python that CPython rejects is refused with a located issue", () => {
  const invalid = [
    "def f():\n        return 1\n    x = 2\n", "x = 'abc\n", 'x = """abc\n', "if x:\npass\n", "x = (1,\n",
    "def f():\n\treturn 1\n        return 2\n", "x = 0777\n", "x = 1\n  y = 2\n", "def f():\n    x = 1\n   y = 2\n",
    "s = 'a' 'b\n", "x = [1, 2\ny = 3\n", "def f(x: float) -> float:\n    if x:\n    return x\n",
    "f(x for x in y, 1)\n", "f(1, x for x in y)\n", "def f(a=1, b): pass\n", "x: int = 1 = 2\n", "f(**a, *b)\n",
    "f(a=1, b)\n", "del f()\n", "(a, b) += 1\n", "print 'hi'\n", "x = )\n",
  ];
  const valid = [
    "f(x for k, v in y if v)\n", "def f(a, b=g(1, 2), *c, d, e=1): pass\n", "f(a=1, *b)\n", "f(e := 1, x=2)\n",
    "del a.b, c[1], (d, e)\n", "x[0] += 1\n", "s = 'a\\\n'\n", "x = (1,\n     2)\n", "if x:\n    pass\n# c\n  # d\nelse:\n    pass\n",
    "x = 0\ny = 00\nz = 0.5 + 07.5 + 1e5 + 0x1F\n", "def f(\n    a,  # comment\n    b=1,\n): pass\n", "x = f'{y!r}' r'\\d'\ny = rb'\\d'\n",
  ];
  // Only these fixed snippets are parsed by CPython, to confirm the oracle.
  const verdicts = JSON.parse(execFileSync("python3", ["-I", "-c",
    "import ast, json, sys\nout = []\nfor s in json.load(sys.stdin):\n    try:\n        ast.parse(s); out.append(True)\n    except SyntaxError:\n        out.append(False)\nprint(json.dumps(out))"],
    { input: JSON.stringify([...invalid, ...valid]) }).toString());
  assert.deepEqual(verdicts, [...invalid.map(() => false), ...valid.map(() => true)]);
  for (const source of invalid) {
    const r = parse(input(source));
    assert.equal(r.ok, false, source);
    assert.equal(r.issues[0].code, "py-syntax", source);
    assert.ok(r.issues[0].line >= 1, source);
  }
  for (const source of valid) assert.equal(parse(input(source)).ok, true, source);
});
