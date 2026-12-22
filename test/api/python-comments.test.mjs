// D094: ordinary comments and return a, b no longer hide Python functions.
// A comment on its own line at its suite's indentation is an opaque Comment
// statement; a comment after code stays in that statement's native text; a
// comment inside brackets stays in the exact text of its expression or
// statement. Any other placement keeps the whole declaration opaque, as
// before. Comment text is never dropped or moved, and CPython parses the
// Python output to the same AST.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { convert, compile, parse } from "@mmilad/lira/python";

const input = source => ({ from: "py", source, moduleName: "m" });
const file = (result, target) => result.files.find(f => f.target === target)?.code;
const slice = (source, span) => source.slice(span.start, span.end);
const comment = text => ({ op: "opaque", language: "py", syntax: "Comment", text });
const native = (syntax, text) => ({ op: "opaque", language: "py", syntax, text });
// Only parses with CPython; no input is executed.
const sameAst = pairs => execFileSync("python3", ["-I", "-c",
  "import ast, json, sys\nfor a, b in json.load(sys.stdin):\n    assert ast.dump(ast.parse(a)) == ast.dump(ast.parse(b)), (a, b)"],
  { input: JSON.stringify(pairs) });
// Every comment line of the source appears unchanged in the output.
const keepsCommentLines = (source, code) => {
  const lines = code.split(/\r?\n/);
  for (const line of source.split(/\r?\n/).filter(l => l.includes("#"))) assert.ok(lines.includes(line), line);
};

test("own-line comments inside a function become Comment statements and the function stays modeled", () => {
  // Minimal repro of colorsys.yiq_to_rgb: comment lines used to make the whole definition opaque.
  const source = "def to_rgb(y, i, q):\n    # r = y + 0.9 * i\n    # g = y - 0.3 * i\n\n" +
    "    r = y + 0.95 * i + 0.62 * q\n    if r < 0.0:\n        # clamp\n        r = 0.0\n    return r\n";
  const r = convert(input(source), { target: ["py", "facts"] });
  assert.deepEqual(r.issues, []);
  const [fn] = r.ir.body;
  assert.equal(fn.op, "define");
  assert.equal(fn.name, "to_rgb");
  assert.deepEqual(fn.body.map(s => s.op), ["opaque", "opaque", "define", "if", "return"]);
  assert.deepEqual(fn.body.slice(0, 2), [comment("# r = y + 0.9 * i"), comment("# g = y - 0.3 * i")]);
  assert.deepEqual(fn.body[3].then[0], comment("# clamp"));
  assert.equal(fn.body[3].then[1].op, "assign");
  assert.equal(slice(source, r.spans["/body/0/body/0"]), "# r = y + 0.9 * i");
  assert.equal(slice(source, r.spans["/body/0/body/3/then/0"]), "# clamp");
  const facts = JSON.parse(file(r, "facts"));
  assert.ok(facts.operations.some(o => o.action === "opaque" && o.name === "py.Comment" && o.at === "/body/0/body/0" && o.scope === "/body/0"));
  assert.ok(facts.operations.some(o => o.action === "variable" && o.name === "r" && o.scope === "/body/0"));
  // Unannotated: types stay unknown (LIRA-93).
  assert.deepEqual(facts.types, {});
  const code = file(r, "py");
  keepsCommentLines(source, code);
  assert.deepEqual(parse(input(code)).ir, r.ir);
  sameAst([[source, code]]);
});

test("a comment after code stays in its statement's text; return a, b stays native", () => {
  // Minimal repro of colorsys.hsv_to_rgb and rgb_to_hls.
  const source = "def hue(h, s):\n    i = int(h * 6.0)  # truncates\n    if s == 0.0:\n        return h, h, h\n" +
    "    return i, s  # pair\n\n\ndef one(a):\n    return a,\n";
  const r = convert(input(source), { target: ["py", "facts"] });
  assert.deepEqual(r.issues, []);
  const [hue, one] = r.ir.body;
  assert.equal(hue.op, "define");
  assert.deepEqual(hue.body[0], native("AssignStatement", "i = int(h * 6.0)  # truncates"));
  assert.equal(hue.body[1].op, "if");
  assert.deepEqual(hue.body[1].then, [native("ReturnStatement", "return h, h, h")]);
  assert.deepEqual(hue.body[2], native("ReturnStatement", "return i, s  # pair"));
  // A one-item tuple is never misread as return a.
  assert.deepEqual(one.body, [native("ReturnStatement", "return a,")]);
  for (const at of ["/body/0/body/0", "/body/0/body/1/then/0", "/body/0/body/2", "/body/1/body/0"]) {
    const node = at.split("/").slice(1).reduce((v, k) => v[k], r.ir);
    assert.equal(slice(source, r.spans[at]), node.text, at);
  }
  const code = file(r, "py");
  keepsCommentLines(source, code);
  assert.ok(code.includes("\n        return h, h, h\n"));
  assert.deepEqual(parse(input(code)).ir, r.ir);
  sameAst([[source, code]]);
});

test("an annotated function with a comment keeps its types and refuses portable targets at the comment", () => {
  const source = "def scale(x: float) -> float:\n    # double it\n    return x * 2.0\n";
  const r = convert(input(source), { target: ["ts", "lira", "py", "facts"] });
  assert.deepEqual(r.files.map(f => f.target), ["py", "facts"]);
  assert.equal(r.ok, false);
  for (const target of ["ts", "lira"]) {
    const refusals = r.issues.filter(i => i.target === target);
    assert.deepEqual(refusals.map(i => [i.keyword, i.path]), [["py.syntax.Comment", "/body/0/body/0"]], target);
    assert.equal(source.slice(refusals[0].start, refusals[0].end), "# double it");
    assert.match(refusals[0].message, /D094/);
  }
  assert.equal(JSON.parse(file(r, "facts")).types["/body/0/body/1/value"], "number");
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  sameAst([[source, file(r, "py")]]);
});

test("comments inside brackets keep exact text, and boolean grouping and chained comparisons are not misread", () => {
  // The reader unwraps parentheses as before; the writer adds them back around opaque text.
  const cases = [
    ["def f(a, b):\n    return (not a  # why\n            and b)\n", "not a  # why\n            and b"],
    ["def f(a, b, c):\n    return (a  # why\n            < b < c)\n", "a  # why\n            < b < c"],
    // A trailing comment in an argument list must not become an argument.
    ["def f(a):\n    return g(a,  # why\n    )\n", "g(a,  # why\n    )"],
  ];
  const pairs = [];
  for (const [source, text] of cases) {
    const r = convert(input(source), { target: ["py"] });
    assert.deepEqual(r.issues, [], source);
    const [ret] = r.ir.body[0].body;
    assert.equal(ret.op, "return", source);
    assert.equal(ret.value.kind, "opaque", source);
    assert.equal(ret.value.text, text, source);
    assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir, source);
    pairs.push([source, file(r, "py")]);
  }
  const call = "def f(a):\n    g(a,  # why\n      a)\n    return a\n";
  const r = convert(input(call), { target: ["py"] });
  assert.deepEqual(r.ir.body[0].body[0], native("ExpressionStatement", "g(a,  # why\n      a)"));
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  pairs.push([call, file(r, "py")]);
  sameAst(pairs);
});

test("comments in other places keep the declaration opaque and the source exact", () => {
  for (const source of [
    "def f(x):\n    y = x\n        # deeper\n    return y\n",
    "def f(x):\n    y = x\n# left\n    return y\n",
    "def f(x):\n    if x:\n        return x\n    # other\n    else:\n        return x\n",
    "def f(x) -> float:  # result\n    return x\n",
    "def f(\n    x,  # first\n    y,\n):\n    return x\n",
    "def f(x: float  # value\n      ) -> float:\n    return x\n",
    "class C:\n    # about\n    def f(self) -> None:\n        pass\n",
  ]) {
    const r = convert(input(source), { target: ["py", "ts"] });
    assert.ok(r.ir, source);
    assert.equal(r.ir.body[0].op, "opaque", source);
    assert.equal(file(r, "py"), source, source);
    assert.deepEqual(r.files.map(f => f.target), ["py"], source);
  }
  // A method body may hold comments; the class itself has none at its own level.
  const method = "class C:\n    def f(self, x: float) -> float:\n        # keep\n        return x\n";
  const r = convert(input(method), { target: ["py"] });
  assert.equal(r.ir.body[0].op, "define");
  assert.deepEqual(r.ir.body[0].members[0].body[0], comment("# keep"));
  assert.deepEqual(parse(input(file(r, "py"))).ir, r.ir);
  sameAst([[method, file(r, "py")]]);
});

test("a forged or moved Comment statement is refused through JSON", () => {
  const r = convert(input("def f(x):\n    # note\n    return x\n"), { target: "json" });
  const doc = JSON.parse(file(r, "json"));
  assert.equal(compile(doc.ir, { target: "py" }).ok, true);
  const forged = structuredClone(doc.ir);
  forged.body[0].body[0].text = "x = 1";
  assert.equal(compile(forged, { target: "py" }).ok, false);
  const hidden = structuredClone(doc.ir);
  hidden.body[0].body[0].text = "# a\n    return 2";
  assert.equal(compile(hidden, { target: "py" }).ok, false);
  // A comment after the last statement would leave the function in Python.
  const moved = structuredClone(doc.ir);
  moved.body[0].body.reverse();
  assert.equal(compile(moved, { target: "py" }).ok, false);
});
