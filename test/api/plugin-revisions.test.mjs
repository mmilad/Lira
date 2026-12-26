// LIRA-208 (issue 109): successor contracts for external writers. The first
// revision stays pinned in plugin-contract.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ts from "typescript";
import { parse, convert } from "../../api/index.mjs";
import { portableV1, portableV1R2, portableV1R3, preparePortableV1, defineWriter, createLira } from "../../api/plugin.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";

const R2 = { contractRevision: "lira.portable.v1.r2" };
const R3 = { contractRevision: "lira.portable.v1.r3" };
const lira = source => ({ from: "lira", source });
const json = value => ({ from: "json", source: JSON.stringify(value) });
const fn = (...lines) => lira(["module m", "define export function f(a: number, b: boolean) -> number", ...lines.map(l => "  " + l)].join("\n"));
const nested = fn("if (a > 3 and b)", "  return 1", "else", "  if (a < 0)", "    if (b)", "      return 2", "  else", "    return a * 2", "return 3");
const plain = fn("return a + 1");
const names = (id, accepts, extra = {}) => defineWriter({ id, accepts, supports: accepts.features,
  emit: ({ ir }) => ({ files: [{ name: id + ".txt", code: ir.body.map(f => f.name).join() }] }), ...extra });

test("the second revision is the first plus if, frozen under its own identity", () => {
  assert.equal(createHash("sha256").update(JSON.stringify(portableV1R2)).digest("hex"), "7dce4edbde7429af18299573b5dbda41419be280678c19841c3fef281b21624d");
  assert.deepEqual(portableV1R2.features, [...portableV1.features, "stmt.if"]);
  assert.deepEqual([portableV1R2.profile, portableV1R2.documentVersion, portableV1R2.revision], ["portable", 1, "lira.portable.v1.r2"]);
  assert.throws(() => { portableV1R2.catalog.if.required.push("text"); }, TypeError);
  assert.equal(portableV1.catalog.if, undefined);
});

// The inner total shadows the outer one, so its assignment must not escape.
const locals = fn("define variable total: number", "define constant double = a * 2", "if (b)", "  assign total = double", "else",
  "  define variable total = 100", "  assign total = total + a", "  if (a > 3)", "    return total", "  assign a = double", "  return a", "return total");

test("the third revision adds typed or inferred locals and assignment", () => {
  assert.equal(createHash("sha256").update(JSON.stringify(portableV1R3)).digest("hex"), "a7fcc92c2c15e33b752af86dd0c9399b0d50c8d6f7fedb3920fbedb43b45c67c");
  assert.deepEqual(portableV1R3.features, [...portableV1R2.features, "decl.variable", "decl.constant", "stmt.assign"]);
  const admitted = preparePortableV1(locals, R3);
  assert.equal(admitted.ok, true, JSON.stringify(admitted.issues));
  const { document, features, provenance } = admitted.snapshot;
  assert.deepEqual(features, keywordsOf(document.ir));
  const [total, double] = document.ir.body[0].body;
  assert.deepEqual([total.type, "init" in total, "type" in double, double.init.kind], ["number", false, false, "binary"]);
  const { start, end } = provenance.spans["/body/0/body/2/else/1"];
  assert.equal(locals.source.slice(start, end), "assign total = total + a");
  assert.deepEqual(preparePortableV1(json(document), R3).snapshot.document, document);

  // Writers for older revisions refuse the same program by construct.
  const host = createLira({ plugins: [names("first", portableV1), names("second", portableV1R2), names("third", portableV1R3)] });
  const mixed = host.convert(locals, { target: ["first", "second", "third"] });
  assert.deepEqual(mixed.files.map(f => [f.target, f.contractRevision]), [["third", "lira.portable.v1.r3"]]);
  const refused = target => [...new Set(mixed.issues.filter(i => i.target === target).map(i => i.message))].sort();
  const message = (r, keyword, wider) => `Contract lira.portable.v1.${r} does not include ${keyword}. Contract lira.portable.v1.${wider} does.`;
  assert.deepEqual(refused("second"), ["decl.constant", "decl.variable", "stmt.assign"].map(k => message("r2", k, "r3")));
  assert.deepEqual(refused("first"), [["decl.constant", "r3"], ["decl.variable", "r3"], ["stmt.assign", "r3"], ["stmt.if", "r2"]].map(([k, w]) => message("r1", k, w)));
});

test("locals outside the third revision are refused at their place", () => {
  const shape = (input, message, path, line) => {
    assert.equal(parse(input).ok, true);
    const [found, ...rest] = preparePortableV1(input, R3).issues;
    assert.deepEqual([found.code, found.message, found.path, found.line, rest.length], ["plugin-contract-incompatible", message, path, line, 0]);
  };
  shape(fn("define variable x", "assign x = 1", "return x"), "A variable needs a type or an initial value", "/body/0/body/0", 3);
  shape(fn("define constant x: number", "return a"), "Missing field: init", "/body/0/body/0", 3);
  shape(lira("module m\ndefine variable x = 1"), "Module-level variable is not part of this contract", "/body/0", 2);
  shape(lira("module m\ndefine constant x = 1"), "Module-level constant is not part of this contract", "/body/0", 2);
  assert.deepEqual(preparePortableV1(fn("define readonly variable x = 1", "return x"), R3).issues.map(i => i.keyword), ["mod.readonly"]);
  assert.deepEqual(preparePortableV1(fn("define variable x: number? = a", "return a"), R3).issues.map(i => i.keyword), ["type.nullable"]);
  // Bindings keep the checks of authored Lira.
  for (const [lines, code] of [
    [["define constant x = 1", "assign x = 2", "return x"], "immutable-binding"],
    [["define variable x: number = b", "return a"], "assignment-type-mismatch"],
    [["define variable x: number", "if (b)", "  assign x = 1", "return x"], "unassigned-read"],
    [["if (b)", "  define variable x = 1", "return x"], "unresolved-name"],
    [["assign y = 1", "return a"], "unresolved-name"],
  ]) assert.equal(preparePortableV1(fn(...lines), R3).issues[0].code, code, lines.join());
  const valid = preparePortableV1(locals, R3).snapshot.document;
  for (const [change, path] of [
    [f => { f[0].modifiers.export = true; }, "/body/0/body/0/modifiers"],
    [f => { f[0].type = "void"; }, "/body/0/body/0/type"],
    [f => { f[1].init = null; }, "/body/0/body/1/init"],
    [f => { f[1].text = "x"; }, "/body/0/body/1"],
    [f => { delete f[1].name; }, "/body/0/body/1"],
    [f => { f[2].then[0].name = "a.b"; }, "/body/0/body/2/then/0/name"],
    [f => { f[2].then[0].form = "postfix"; }, "/body/0/body/2/then/0"],
  ]) {
    const document = structuredClone(valid);
    change(document.ir.body[0].body);
    const result = preparePortableV1(json(document), R3);
    assert.equal(result.ok, false, String(change));
    assert.equal(result.issues[0].path, path, String(change) + JSON.stringify(result.issues));
  }
});

test("nested branches are admitted with every feature and their source text", () => {
  const admitted = preparePortableV1(nested, R2);
  assert.equal(admitted.ok, true, JSON.stringify(admitted.issues));
  const { snapshot } = admitted;
  assert.equal(snapshot.contract, portableV1R2);
  assert.deepEqual(snapshot.document, { version: 1, ir: parse(nested).ir });
  assert.deepEqual(snapshot.features, keywordsOf(snapshot.document.ir));
  assert.equal(snapshot.features.filter(f => f.keyword === "stmt.if").length, 3);
  const { start, end } = snapshot.provenance.spans["/body/0/body/0/else/0/then/0"];
  assert.equal(nested.source.slice(start, end), "if (b)");
  assert.throws(() => { snapshot.document.ir.body[0].body[0].then.length = 0; }, TypeError);
  // The same program as JSON has the same document, without source ranges.
  const saved = preparePortableV1(json(snapshot.document), R2);
  assert.deepEqual(saved.snapshot.document, snapshot.document);
  assert.deepEqual(saved.snapshot.provenance.spans, {});
});

test("saved branches are checked field by field", () => {
  const valid = preparePortableV1(nested, R2).snapshot.document;
  for (const [change, path] of [
    [s => delete s.else, "/body/0/body/0"],
    [s => { s.else = {}; }, "/body/0/body/0/else"],
    [s => { s.then = null; }, "/body/0/body/0/then"],
    [s => { s.unbracedThen = true; }, "/body/0/body/0"],
    [s => { s.condition = null; }, "/body/0/body/0/condition"],
    [s => { s.then[0].text = "return 1"; }, "/body/0/body/0/then/0"],
    [s => { s.op = "unless"; }, "/body/0/body/0"],
  ]) {
    const document = structuredClone(valid);
    change(document.ir.body[0].body[0]);
    const result = preparePortableV1(json(document), R2);
    assert.equal(result.ok, false, String(change));
    assert.equal(result.issues[0].path, path, String(change));
  }
  // Conditions and result paths keep the checks of authored Lira.
  assert.equal(preparePortableV1(fn("if (a)", "  return 1", "return 2"), R2).issues[0].code, "condition-type-mismatch");
  assert.equal(preparePortableV1(fn("if (b)", "  return 1"), R2).issues[0].code, "missing-return");
});

test("a first revision writer keeps its output and refuses if by name and place", () => {
  let calls = 0;
  const first = names("first", portableV1, { check() { calls++; } });
  const host = createLira({ plugins: [first, names("second", portableV1R2)] });
  const both = host.convert(plain, { target: ["first", "second"] });
  assert.equal(both.ok, true, JSON.stringify(both.issues));
  assert.deepEqual(both.files.map(f => f.contractRevision), ["lira.portable.v1.r1", "lira.portable.v1.r2"]);
  assert.deepEqual(createLira({ plugins: [first] }).convert(plain, { target: "first" }).files, both.files.slice(0, 1));
  assert.equal(calls, 2);

  const mixed = host.convert(nested, { target: ["first", "second", "ts"] });
  assert.deepEqual(mixed.files.map(f => f.target), ["second", "ts"]);
  assert.equal(calls, 2);
  assert.deepEqual(mixed.issues.map(({ code, target, keyword, path, line, column }) => ({ code, target, keyword, path, line, column })), [
    ["/body/0/body/0", 3, 3], ["/body/0/body/0/else/0", 6, 5], ["/body/0/body/0/else/0/then/0", 7, 7],
  ].map(([path, line, column]) => ({ code: "plugin-contract-incompatible", target: "first", keyword: "stmt.if", path, line, column })));
  assert.equal(mixed.issues[0].message, "Contract lira.portable.v1.r1 does not include stmt.if. Contract lira.portable.v1.r2 does.");

  // A writer may accept the wider contract without supporting if.
  const narrow = names("narrow", portableV1R2, { supports: portableV1.features });
  const refused = createLira({ plugins: [narrow] }).convert(nested, { target: "narrow" });
  assert.deepEqual(refused.issues.map(i => [i.code, i.keyword, i.line]), [3, 6, 7].map(line => ["unsupported-output", "stmt.if", line]));
});

test("constructs outside every revision are named wherever they occur", () => {
  const cases = [
    [fn("while (b)", "  return 1", "return 2"), ["stmt.while"]],
    [fn("return -(a)"), ["expr.unary.-"]],
    [fn("return f(a, b)"), ["expr.call"]],
    [lira("module m\ndefine function g(xs: list[number]) -> void\n  return"), ["type.list", "type.void"]],
    [lira("module m\ndefine class C\n  define property x: number = 1"), ["decl.class", "decl.property"]],
  ];
  for (const [input, expected] of cases) {
    const unit = parse(input);
    assert.equal(unit.ok, true, JSON.stringify(unit.issues));
    for (const { revision } of [portableV1, portableV1R2, portableV1R3]) for (const from of [input, json(unit.ir)]) {
      const result = preparePortableV1(from, { contractRevision: revision });
      assert.equal(result.ok, false);
      assert.deepEqual([...new Set(result.issues.map(i => i.keyword))], expected, JSON.stringify(result.issues));
      for (const i of result.issues) {
        assert.equal(i.code, "plugin-contract-incompatible");
        assert.equal(i.message, `Contract ${revision} does not include ${i.keyword}.`);
      }
    }
  }
  // Strict equality needs document version 2, so it keeps its own code.
  const equality = preparePortableV1(fn("if (a == 1)", "  return 1", "return 2"));
  assert.deepEqual(equality.issues.map(i => [i.code, i.keyword, i.path]), [["plugin-contract-incompatible", "stmt.if", "/body/0/body/0"],
    ["ir-version-not-representable", "expr.binary.==", "/body/0/body/0/condition"]]);
});

test("a requested revision must be the one the writer accepts", () => {
  const host = createLira({ plugins: [names("first", portableV1), names("second", portableV1R2)] });
  for (const [contractRevision, target, other] of [[portableV1.revision, "first", "second"], [portableV1R2.revision, "second", "first"]]) {
    const result = host.convert(plain, { target: ["first", "second"], contractRevision });
    assert.deepEqual(result.files.map(f => f.target), [target]);
    assert.deepEqual(result.issues.map(i => [i.target, i.code]), [[other, "plugin-contract-incompatible"]]);
  }
  assert.throws(() => names("claim", portableV1, { supports: ["stmt.if"] }), TypeError);
  assert.throws(() => names("forged", { ...portableV1R2, revision: portableV1.revision }), TypeError);
  assert.throws(() => names("future", { ...portableV1R2, revision: "lira.portable.v1.r4" }), TypeError);
});

test("an external writer reproduces the behavior of the built-in TypeScript output", async () => {
  const operators = { and: "&&", or: "||" };
  const declaration = s => `${s.kind === "constant" ? "const" : "let"} ${s.name}${s.init ? " = " + expression(s.init) : ""};`;
  const expression = e => e.kind === "literal" ? JSON.stringify(e.value) : e.kind === "ref" ? e.name
    : `(${expression(e.left)} ${operators[e.op] ?? e.op} ${expression(e.right)})`;
  const block = body => "{" + body.map(s => s.op === "return" ? `return ${expression(s.value)};`
    : s.op === "define" ? declaration(s) : s.op === "assign" ? `${s.name} = ${expression(s.value)};`
    : `if(${expression(s.condition)})${block(s.then)}${s.else ? "else" + block(s.else) : ""}`).join("") + "}";
  const javascript = names("script", portableV1R3, { emit: ({ ir }) => ({ files: [{ name: "m.js",
    code: ir.body.map(f => `export function ${f.name}(${f.params.map(p => p.name)})${block(f.body)}`).join("\n") }] }) });
  const load = code => import("data:text/javascript," + encodeURIComponent(code));
  for (const [input, results] of [[nested, [0, 1, 2, 3, 6, 8]], [locals, [-4, 0, 2, 6, 8, 104]]]) {
    const external = createLira({ plugins: [javascript] }).convert(input, { target: "script" });
    assert.equal(external.ok, true, JSON.stringify(external.issues));
    const mine = await load(external.files[0].code);
    const builtin = await load(ts.transpile(convert(input, { target: "ts" }).files[0].code, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }));
    const seen = new Set();
    for (const a of [-2, 0, 1, 3, 4]) for (const b of [true, false]) {
      assert.equal(mine.f(a, b), builtin.f(a, b), `f(${a}, ${b})`);
      seen.add(mine.f(a, b));
    }
    assert.deepEqual([...seen].sort((x, y) => x - y), results);
  }
});
