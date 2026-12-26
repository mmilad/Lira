// LIRA-208 (issue 109): successor contracts for external writers. The first
// revision stays pinned in plugin-contract.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ts from "typescript";
import { parse, convert } from "../../api/index.mjs";
import { portableV1, portableV1R2, preparePortableV1, defineWriter, createLira } from "../../api/plugin.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";

const R2 = { contractRevision: "lira.portable.v1.r2" };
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

test("constructs outside both revisions are named wherever they occur", () => {
  const cases = [
    [fn("define variable x: number = a", "assign x = x + 1", "return x"), ["decl.variable", "stmt.assign"]],
    [fn("while (b)", "  return 1", "return 2"), ["stmt.while"]],
    [fn("return -(a)"), ["expr.unary.-"]],
    [fn("return f(a, b)"), ["expr.call"]],
    [lira("module m\ndefine function g(xs: list[number]) -> void\n  return"), ["type.list", "type.void"]],
    [lira("module m\ndefine class C\n  define property x: number = 1"), ["decl.class", "decl.property"]],
  ];
  for (const [input, expected] of cases) {
    const unit = parse(input);
    assert.equal(unit.ok, true, JSON.stringify(unit.issues));
    for (const revision of ["lira.portable.v1.r1", "lira.portable.v1.r2"]) for (const from of [input, json(unit.ir)]) {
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
  assert.throws(() => names("future", { ...portableV1R2, revision: "lira.portable.v1.r3" }), TypeError);
});

test("an external writer reproduces the behavior of the built-in TypeScript output", async () => {
  const operators = { and: "&&", or: "||" };
  const expression = e => e.kind === "literal" ? JSON.stringify(e.value) : e.kind === "ref" ? e.name
    : `(${expression(e.left)} ${operators[e.op] ?? e.op} ${expression(e.right)})`;
  const block = body => "{" + body.map(s => s.op === "return" ? `return ${expression(s.value)};`
    : `if(${expression(s.condition)})${block(s.then)}${s.else ? "else" + block(s.else) : ""}`).join("") + "}";
  const javascript = names("script", portableV1R2, { emit: ({ ir }) => ({ files: [{ name: "m.js",
    code: ir.body.map(f => `export function ${f.name}(${f.params.map(p => p.name)})${block(f.body)}`).join("\n") }] }) });
  const load = code => import("data:text/javascript," + encodeURIComponent(code));
  const external = createLira({ plugins: [javascript] }).convert(nested, { target: "script" });
  assert.equal(external.ok, true, JSON.stringify(external.issues));
  const mine = await load(external.files[0].code);
  const builtin = await load(ts.transpile(convert(nested, { target: "ts" }).files[0].code, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }));
  const seen = new Set();
  for (const a of [-2, 0, 1, 3, 4]) for (const b of [true, false]) {
    assert.equal(mine.f(a, b), builtin.f(a, b), `f(${a}, ${b})`);
    seen.add(mine.f(a, b));
  }
  assert.deepEqual([...seen].sort((x, y) => x - y), [0, 1, 2, 3, 6, 8]);
});
