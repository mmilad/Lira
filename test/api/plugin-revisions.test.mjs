// LIRA-208 (issue 109): successor contracts for external writers. The first
// revision stays pinned in plugin-contract.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ts from "typescript";
import { parse, convert } from "../../api/index.mjs";
import { portableV1, portableV1R2, portableV1R3, portableV1R4, preparePortableV1, defineWriter, createLira } from "../../api/plugin.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";

const R2 = { contractRevision: "lira.portable.v1.r2" };
const R3 = { contractRevision: "lira.portable.v1.r3" };
const R4 = { contractRevision: "lira.portable.v1.r4" };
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
  assert.equal(createHash("sha256").update(JSON.stringify(portableV1R3)).digest("hex"), "542f2e62a8aa89d6d1ec002240f21a4c23cb72bc1d559c7003d35f07ba1d9071");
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

test("r3 new write slots require actual primitive lexical bindings before either writer hook", () => {
  const prefix = "module m\ndefine function g(a:number) -> number\n  return a\ndefine export function f(a:number) -> number\n  ";
  const cases = [
    ["define variable x:number\n  assign x = g\n  return x", "/body/1/body/1/value", "assign x = g"],
    ["define variable x=g\n  return a", "/body/1/body/0/init", "define variable x=g"],
    ["define constant x=g\n  return a", "/body/1/body/0/init", "define constant x=g"],
    ["assign a=g\n  return a", "/body/1/body/0/value", "assign a=g"],
    ["assign a=f\n  return a", "/body/1/body/0/value", "assign a=f"],
    ["define constant x=g\n  define constant y=x\n  return a", "/body/1/body/0/init", "define constant x=g"],
    ["define variable x = g + \"s\"\n  return a", "/body/1/body/0/init/left", "define variable x = g + \"s\""],
  ];
  let checks = 0, emits = 0;
  const third = names("third", portableV1R3, { check() { checks++; }, emit() { emits++; return { files: [{ name: "bad.txt", code: "bad" }] }; } });
  const host = createLira({ plugins: [third] });
  for (const [body, path, text] of cases) {
    const input = lira(prefix + body), unit = parse(input);
    // These are actual legacy accepted programs, not just malformed IR.
    assert.equal(unit.ok, true, JSON.stringify(unit.issues));
    for (const from of [input, json({ version: 1, ir: unit.ir }), json(unit.ir)]) {
      const denied = preparePortableV1(from, R3);
      assert.equal(denied.ok, false, body);
      assert.equal(denied.snapshot, null);
      assert.equal(denied.issues.length, 1);
      const i = denied.issues[0];
      assert.deepEqual([i.code, i.path, i.blocking], ["plugin-contract-incompatible", path, true]);
      assert.match(i.message, /checked primitive binding/);
      if (from.from === "lira") assert.equal(from.source.slice(i.start, i.end), text);
      else assert.equal(i.start, undefined);
      const mixed = host.convert(from, { target: ["third", "ts"] });
      assert.equal(mixed.ok, false);
      assert.ok(mixed.issues.some(x => x.target === "third" && x.path === path && x.blocking));
      assert.deepEqual(mixed.files.filter(f => f.target === "third"), []);
      assert.deepEqual(mixed.files.filter(f => f.target === "ts"), convert(from, { target: "ts" }).files);
      assert.equal(checks, 0); assert.equal(emits, 0);
    }
  }
  // The concrete first counterexample generates an actual compiler error
  // on the legacy route, not merely a theoretical difference.
  const invalid = convert(lira(prefix + cases[0][0]), { target: "ts" }).files[0].code;
  assert.ok(compilerDiagnostics(invalid).some(d => d.code === 2322));
  // No change to prior return/reference admission or its frozen descriptors.
  const legacy = lira(prefix + "return g"), old = parse(legacy);
  for (const contract of [portableV1, portableV1R2, portableV1R3]) for (const from of [legacy, json({version:1,ir:old.ir}), json(old.ir)]) {
    const r = preparePortableV1(from, { contractRevision: contract.revision });
    assert.equal(r.ok, true, JSON.stringify(r.issues));
    assert.deepEqual(r.snapshot.document.ir, old.ir);
  }
});

// A real pinned TypeScript program, not transpileModule's syntax-only check.
function compilerDiagnostics(source) {
  const name = "/r3-consumer.ts", options = { strict: true, noEmit: true, types: [], target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext };
  const host = ts.createCompilerHost(options), old = host.getSourceFile.bind(host);
  host.getSourceFile = (file, language, ...rest) => file === name ? ts.createSourceFile(file, source, language, true) : old(file, language, ...rest);
  return ts.getPreEmitDiagnostics(ts.createProgram([name], options, host));
}

test("r3 positive primitive aliases, parameter assignment, shadowing and mixed concatenation stay checked", async () => {
  const input = lira(["module m", "define function g(a:number) -> number", "  return a", "define export function f(a:number, b:boolean) -> string",
    "  define variable outer = a", "  assign a = outer + 1", "  define constant left = a + \"x\"", "  define constant right = \"y\" + b",
    "  define variable result:string = left", "  if (b)", "    define constant g = right", "    assign result = result + g", "  else", "    define variable g = \"\"", "    assign g = g or right", "    assign result = g + result", "  return result"].join("\n"));
  const unit = parse(input); assert.equal(unit.ok, true, JSON.stringify(unit.issues));
  let seen = 0;
  const writer = names("third", portableV1R3, { check() { seen++; } });
  for (const from of [input, json({version:1,ir:unit.ir}),json(unit.ir)]) {
    const r = preparePortableV1(from, R3); assert.ok(r.ok, JSON.stringify(r.issues));
    assert.deepEqual(r.snapshot.document.ir, unit.ir);
    const mixed = createLira({ plugins: [writer] }).convert(from, { target: ["third", "ts"] });
    assert.ok(mixed.ok, JSON.stringify(mixed.issues));
    const code = mixed.files.find(f => f.target === "ts").code;
    assert.deepEqual(compilerDiagnostics(code), []);
    const js = ts.transpile(code, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
    const actual = await import("data:text/javascript," + encodeURIComponent(js));
    assert.equal(actual.f(2,true), "3xytrue");
    assert.equal(actual.f(2,false), "yfalse3x");
  }
  assert.equal(seen, 3);
});

test("older revision hints name only genuinely eligible r3 local contracts", () => {
  const cases = [lira("module m\ndefine variable x = 1"), lira("module m\ndefine constant x = 1"),
    fn("define variable x", "assign x = 1", "return x"), fn("define constant x: number", "return a"),
    fn("define readonly variable x = 1", "return a")];
  for (const input of cases) {
    const unit = parse(input); assert.ok(unit.ok, JSON.stringify(unit.issues));
    for (const from of [input, json({version:1,ir:unit.ir}),json(unit.ir)]) for (const contract of [portableV1, portableV1R2]) {
      const denied = preparePortableV1(from, {contractRevision:contract.revision});
      assert.equal(denied.ok,false); assert.ok(denied.issues.some(i=>i.keyword === "decl.variable" || i.keyword === "decl.constant"));
      assert.ok(denied.issues.every(i=>!i.message.includes("Contract lira.portable.v1.r3 does.")), JSON.stringify(denied.issues));
    }
  }
});

// Calls before and after the declaration, recursion, nesting and every slot.
const calling = lira(["module m", "define function twice(n: number) -> number", "  return n + n",
  "define export function f(a: number, b: boolean) -> number", "  if (small(a, b))", "    return a", "  define variable rest = f(a - 1, b)", "  if (a > 100)",
  "    define constant twice = 0", "    assign rest = twice", "  assign rest = a * rest", "  if (b)", "    return rest", "  return rest - twice(twice(a) - a) + a",
  "define function small(n: number, b: boolean) -> boolean", "  return n <= 1"].join("\n"));

test("the fourth revision adds calls between functions of the module", () => {
  assert.equal(createHash("sha256").update(JSON.stringify(portableV1R4)).digest("hex"), "b4c6d709cd5349427bc6400d8c46c9339c70ae7641af91053775fa431cfb4a8d");
  assert.deepEqual(portableV1R4.features, [...portableV1R3.features, "expr.call"]);
  const unit = parse(calling);
  assert.equal(unit.ok, true, JSON.stringify(unit.issues));
  for (const input of [calling, json({ version: 1, ir: unit.ir }), json(unit.ir)]) {
    const admitted = preparePortableV1(input, R4);
    assert.equal(admitted.ok, true, JSON.stringify(admitted.issues));
    assert.deepEqual(admitted.snapshot.document, { version: 1, ir: unit.ir });
    assert.deepEqual(admitted.snapshot.features, keywordsOf(unit.ir));
    assert.equal(admitted.snapshot.features.filter(f => f.keyword === "expr.call").length, 4);
  }
  // Older writers refuse it, and every hint names a revision that admits it.
  for (const [contract, keywords] of [[portableV1, ["decl.constant", "decl.variable", "expr.call", "stmt.assign", "stmt.if"]],
    [portableV1R2, ["decl.constant", "decl.variable", "expr.call", "stmt.assign"]], [portableV1R3, ["expr.call"]]]) {
    const { issues } = preparePortableV1(calling, { contractRevision: contract.revision });
    assert.deepEqual([...new Set(issues.map(i => i.keyword))].sort(), keywords);
    for (const i of issues) assert.equal(i.message, `Contract ${contract.revision} does not include ${i.keyword}. Contract lira.portable.v1.${i.keyword === "stmt.if" ? "r2" : "r4"} does.`);
  }

  // Retain the former minimal call-refusal fixture independently of the
  // larger program: only r4 admits it, and admission does not execute it.
  const self = fn("return f(a, b)"), selfUnit = parse(self);
  assert.equal(selfUnit.ok, true, JSON.stringify(selfUnit.issues));
  for (const input of [self, json({ version: 1, ir: selfUnit.ir }), json(selfUnit.ir)]) {
    for (const { revision } of [portableV1, portableV1R2, portableV1R3]) {
      const denied = preparePortableV1(input, { contractRevision: revision });
      assert.equal(denied.ok, false);
      assert.equal(denied.snapshot, null);
      assert.deepEqual(denied.issues, [{ origin: "api", code: "plugin-contract-incompatible", severity: "error", blocking: true,
        message: `Contract ${revision} does not include expr.call. Contract lira.portable.v1.r4 does.`, path: "/body/0/body/0/value", keyword: "expr.call" }]);
    }
    const admitted = preparePortableV1(input, R4);
    assert.equal(admitted.ok, true, JSON.stringify(admitted.issues));
    assert.deepEqual(admitted.issues, []);
    assert.equal(admitted.snapshot.contract.revision, portableV1R4.revision);
    assert.deepEqual(admitted.snapshot.document, { version: 1, ir: selfUnit.ir });
    assert.deepEqual(admitted.snapshot.features, keywordsOf(selfUnit.ir));
    assert.deepEqual(admitted.snapshot.features.filter(f => f.keyword === "expr.call"), [{ keyword: "expr.call", path: "/body/0/body/0/value" }]);
  }
});

test("the fourth revision admits a function name only as a checked callee", () => {
  const prefix = "module m\ndefine function g(n: number) -> number\n  return n\ndefine function yes() -> boolean\n  return true\ndefine function f(a: number, b: boolean) -> number\n  ";
  for (const [body, message, path, text] of [
    ["return g", "Value requires a checked primitive binding: g.", "/body/2/body/0/value", "return g"],
    ["return a + g(a) * g", "Value requires a checked primitive binding: g.", "/body/2/body/0/value/right/right", "return a + g(a) * g"],
    ["return g(g)", "Value requires a checked primitive binding: g.", "/body/2/body/0/value/args/0", "return g(g)"],
    ["if (yes)\n    return 1\n  return 2", "Value requires a checked primitive binding: yes.", "/body/2/body/0/condition", "if (yes)"],
    ["define constant h = g\n  return h(a)", "Value requires a checked primitive binding: g.", "/body/2/body/0/init", "define constant h = g"],
  ]) {
    const input = lira(prefix + body), unit = parse(input);
    assert.equal(unit.ok, true, JSON.stringify(unit.issues));
    for (const from of [input, json(unit.ir)]) {
      const [found, ...rest] = preparePortableV1(from, R4).issues;
      assert.deepEqual([found.code, found.message, found.path, rest.length], ["plugin-contract-incompatible", message, path, 0]);
      if (from === input) assert.equal(input.source.slice(found.start, found.end), text);
      else assert.equal(found.start, undefined);
    }
  }
  // Older revisions do not point a call to r4 when r4 would refuse the program.
  assert.equal(preparePortableV1(lira(prefix + "return g(g)")).issues[0].message, "Contract lira.portable.v1.r1 does not include expr.call.");
  // Calls keep the checks of authored Lira.
  for (const [body, code] of [["return g(a, a)", "argument-count-mismatch"], ["return g(b)", "argument-type-mismatch"], ["return h(a)", "unresolved-name"],
    ["define variable g = 1\n  return g(a)", "invalid-call"], ["return yes()", "return-type-mismatch"]]) assert.equal(preparePortableV1(lira(prefix + body), R4).issues[0].code, code, body);
  const valid = preparePortableV1(lira(prefix + "return g(a)"), R4).snapshot.document;
  for (const [change, path] of [
    [c => { c.ordinary = true; }, "/value"],
    [c => { delete c.args; }, "/value"],
    [c => { c.args = {}; }, "/value/args"],
    [c => { c.args = [null]; }, "/value/args/0"],
    [c => { c.callee = { kind: "call", callee: { kind: "ref", name: "g" }, args: [] }; }, "/value/callee"],
    [c => { c.callee.ordinary = true; }, "/value/callee"],
  ]) {
    const document = structuredClone(valid);
    change(document.ir.body[2].body[0].value);
    const result = preparePortableV1(json(document), R4);
    assert.equal(result.ok, false, String(change));
    assert.equal(result.issues[0].path, "/body/2/body/0" + path, String(change) + JSON.stringify(result.issues));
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
    [fn("call print(a)", "return 1"), ["stmt.call", "builtin.print"]],
    [lira("module m\ndefine function g(xs: list[number]) -> void\n  return"), ["type.list", "type.void"]],
    [lira("module m\ndefine class C\n  define property x: number = 1"), ["decl.class", "decl.property"]],
  ];
  for (const [input, expected] of cases) {
    const unit = parse(input);
    assert.equal(unit.ok, true, JSON.stringify(unit.issues));
    for (const { revision } of [portableV1, portableV1R2, portableV1R3, portableV1R4]) for (const from of [input, json(unit.ir)]) {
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
  assert.throws(() => names("future", { ...portableV1R2, revision: "lira.portable.v1.r5" }), TypeError);
});

test("an external writer reproduces the behavior of the built-in TypeScript output", async () => {
  const operators = { and: "&&", or: "||" };
  const declaration = s => `${s.kind === "constant" ? "const" : "let"} ${s.name}${s.init ? " = " + expression(s.init) : ""};`;
  const expression = e => e.kind === "literal" ? JSON.stringify(e.value) : e.kind === "ref" ? e.name
    : e.kind === "call" ? `${e.callee.name}(${e.args.map(expression)})` : `(${expression(e.left)} ${operators[e.op] ?? e.op} ${expression(e.right)})`;
  const block = body => "{" + body.map(s => s.op === "return" ? `return ${expression(s.value)};`
    : s.op === "define" ? declaration(s) : s.op === "assign" ? `${s.name} = ${expression(s.value)};`
    : `if(${expression(s.condition)})${block(s.then)}${s.else ? "else" + block(s.else) : ""}`).join("") + "}";
  const javascript = contract => names("script", contract, { emit: ({ ir }) => ({ files: [{ name: "m.js",
    code: ir.body.map(f => `export function ${f.name}(${f.params.map(p => p.name)})${block(f.body)}`).join("\n") }] }) });
  const load = code => import("data:text/javascript," + encodeURIComponent(code));
  // Every revision that admits a program must emit it with the same behavior.
  const runs = [
    [nested, [0, 1, 2, 3, 6, 8], [portableV1R2, portableV1R3, portableV1R4]],
    [locals, [-4, 0, 2, 6, 8, 104], [portableV1R3, portableV1R4]],
    [calling, [-16, -3, -2, 0, 1, 6, 24], [portableV1R4]],
  ];
  for (const [input, results, contracts] of runs) for (const contract of contracts) {
    const external = createLira({ plugins: [javascript(contract)] }).convert(input, { target: "script" });
    assert.equal(external.ok, true, JSON.stringify(external.issues));
    assert.equal(external.files[0].contractRevision, contract.revision);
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
