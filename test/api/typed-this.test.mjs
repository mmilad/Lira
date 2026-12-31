// LIRA-312: only execute these authored functions, never imported corpus code.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, parse, roundTrip, symbolsOf } from "@mmilad/lira/typescript";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";
import { emitTypeScript, emitPython } from "../../tools/emitters.mjs";

const header = "interface Receiver {value:number;}\n";
const fn = "export function read(this:Receiver, n:number):number{return this.value;}\n";
const path = "/body/1/params/0";
const annotation = { kind: "ts.this_parameter", type: "Receiver", text: "this:Receiver" };
const opaque = { kind: "opaque", language: "ts", syntax: "Parameter", text: annotation.text };
const json = (version, ir) => ({ from: "json", source: JSON.stringify({ version, ir }) });
const ranges = ds => ds.map(d => [d.code, d.start, d.end ?? d.start + d.length]);

function checkNative(unit, expected) {
  const { file, checker, syntax, diagnostics } = compileUnit(unit.source);
  assert.deepEqual([...syntax, ...diagnostics], []);
  const [receiver, owner] = file.statements, [p, n] = owner.parameters;
  const symbol = id => checker.getSymbolAtLocation(id);
  const signature = checker.getSignatureFromDeclaration(owner);
  assert.equal(signature.declaration, owner);
  assert.equal(signature.thisParameter, symbol(p.name));
  assert.equal(signature.thisParameter.valueDeclaration, p);
  assert.equal(symbol(p.type.typeName), symbol(receiver.name));
  assert.equal(signature.parameters.length, 1);
  assert.equal(signature.parameters[0], symbol(n.name));
  assert.equal(signature.parameters[0].valueDeclaration, n);
  assert.deepEqual(unit.spans[path], { start: p.getStart(file), end: p.end });
  assert.equal(p.getText(file), annotation.text);
  const result = ts.skipParentheses(owner.body.statements[0].expression);
  if (expected !== 2) {
    const access = ts.isBinaryExpression(result) ? result.left : result;
    assert.equal(access.expression.kind, ts.SyntaxKind.ThisKeyword);
    assert.equal(symbol(access.name).valueDeclaration, receiver.members[0]);
  }
  if (expected !== 7) assert.equal(symbol(result.right ?? result), signature.parameters[0]);
  for (const target of [ts.ScriptTarget.ES2015, ts.ScriptTarget.ES2022]) {
    const js = ts.transpileModule(unit.source, { compilerOptions: { target, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true });
    assert.deepEqual(js.diagnostics, []);
    const exports = {};
    Function("exports", js.outputText)(exports);
    assert.equal(exports.read.length, 1);
    assert.equal(exports.read.call({ value: 7 }, 2), expected);
  }
  return file.getChildren().flatMap(function shape(node) {
    return [node.kind, ...node.getChildren(file).flatMap(shape)];
  });
}

test("typed this preserves the compiler receiver, physical slots, checked exchange and erasure", () => {
  for (const [expr, expected] of [["this.value", 7], ["(this.value+n)", 9], ["n", 2]]) {
    const source = header + fn.replace("this.value", expr);
    const { ok, before, after } = roundTrip(source);
    assert.ok(ok);
    assert.deepEqual(before.ir.body[1].params, [annotation, { name: "n", type: "number" }]);
    assert.deepEqual(before.spans[path], { start: 56, end: 69 });
    assert.deepEqual(checkNative(before, expected), checkNative(after, expected));
    const at = "/body/1/body/0/value";
    assert.deepEqual(before.links, [
      ...(expected === 2 ? [] : [{ at: at + (expected === 9 ? "/left" : ""), name: "this", binding: "/body/1", capture: false }]),
      ...(expected === 7 ? [] : [{ at: at + (expected === 9 ? "/right" : ""), name: "n", binding: "/body/1/params/1", capture: false }]),
    ]);
    assert.deepEqual(symbolsOf(before.ir).filter(s => s.kind === "parameter").map(s => s.path), ["/body/1/params/1"]);
    const r = convert({ from: "ts", source }, { target: ["ts", "ir", "facts", "lira", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts", "ir", "facts"]);
    assert.deepEqual(r.issues.map(i => [i.target, i.keyword, i.path]), ["lira", "py"].map(t => [t, "ts.param.this", path]));
    const facts = JSON.parse(r.files[2].code);
    assert.ok(!facts.operations.some(o => o.at === path));
    assert.equal(facts.types[path], undefined);
  }

  for (const version of [2, 3]) {
    const { before, code } = roundTrip(header + fn, undefined, version === 3 ? { sourceTrivia: "preserve" } : {});
    const ir = before.ir;
    assert.deepEqual(ir.body[1].params[0], annotation);
    for (const slot of [annotation, opaque]) {
      ir.body[1].params[0] = slot;
      const r = convert(json(version, ir), { target: ["ts", "json"], sourceMap: true });
      assert.ok(r.ok);
      assert.equal(r.files[0].code, code);
      assert.deepEqual(JSON.parse(r.files[1].code), { version, ir });
      assert.deepEqual(r.links, before.links);
      if (slot === annotation) assert.ok(!r.files[0].map.some(m => m.source));
      assert.equal(parse(json(1, ir)).ok, false);
    }
    ir.body[1].params[0] = annotation;
    for (const change of [{ type: "Other" }, { name: "this" }, { text: "this:Receiver, injected:string" }]) {
      const bad = structuredClone(ir);
      Object.assign(bad.body[1].params[0], change);
      assert.equal(parse(json(version, bad)).ok, false);
      for (const raw of [emitTypeScript, emitPython]) assert.throws(() => raw(bad));
    }
  }
  for (const mutate of [f => f.params.reverse(), f => { f.modifiers.async = true; }, f => { f.kind = "method"; }]) {
    const ir = roundTrip(header + fn).before.ir;
    mutate(ir.body[1]);
    assert.equal(parse(json(2, ir)).ok, false);
  }
  const mixed = roundTrip(header + fn + fn.replace("read", "other")).before.ir;
  mixed.body[2].params[0] = opaque;
  assert.equal(parse(json(2, mixed)).ok, false);
});

test("typed receiver exclusions preserve opaque parameters and exact diagnostics", () => {
  const ordinary = "function f(this:Receiver,n:number){return n;}";
  for (const source of [
    ordinary.replace("this:", "/*note*/this:"), ordinary.replace("n;", "/foo/;"),
    ordinary.replace("f(", "f<Receiver>("), ordinary + " interface Receiver {x:number;}",
    "async " + ordinary, ordinary.replace("function", "function*"),
    "class C {f(this:Receiver,n:number){return n;}}", "const g=" + ordinary.replace(" f(", "("),
    "function outer(){" + ordinary + " return 1;}", fn + ordinary.replace("this:", "/*note*/this:"),
  ]) {
    const r = roundTrip(header + source);
    assert.ok(r.ok, source);
    assert.match(JSON.stringify(r.before.ir), /"syntax":"Parameter"/);
    assert.doesNotMatch(JSON.stringify(r.before.ir), /ts\.this_parameter/);
  }
  const bad = params => header + "function f(" + params + "){return 1;}";
  for (const [source, before, after] of [
    [header + fn + 'read.call({value:"x"},2);', [[2322,119,124]], [[2322,150,155]]],
    [header + fn + "read.call({value:7},2,3);", [[2554,130,131]], [[2554,161,162]]],
    [header + "const f=(this:Receiver,n:number)=>n;", [[2730,44,57]], [[2730,69,82]]],
    [bad("n:number,this:Receiver"), [[2680,55,68]], [[2680,79,92]]],
    [bad("this,n:number"), [[7006,46,50]], [[7006,68,72]]],
    [bad("this:Receiver,this:Receiver,n:number"), [[2300,46,50],[2300,60,64],[2680,60,73]], [[2300,68,72],[2300,83,87],[2680,83,96]]],
    ['import { Receiver } from "./a";\n' + fn, [[2792,25,30]], [[2792,41,46]]],
    [header + "function f(this:Receiver,n:number):number;", [[2391,44,45]], [[2391,66,67]]],
    [header + 'function f(this:Receiver,n:number):number{return "x";}', [[2322,77,83]], [[2322,106,112]]],
  ]) {
    const r = roundTrip(source);
    assert.ok(r.ok, source);
    assert.deepEqual(ranges(r.before.diagnostics), before);
    assert.deepEqual(ranges(r.after.diagnostics), after);
    if (!source.startsWith(header + fn)) assert.doesNotMatch(JSON.stringify(r.before.ir), /ts\.this_parameter/);
  }
  // Lira stops at syntax errors. Ask the pinned compiler separately for
  // semantic diagnostics on the recovered AST, without emitting it.
  for (const [params, syntax, semantic] of [
    ["this=1,n:number", [[1005,50,51],[1003,51,52],[1138,52,53]], [[7006,46,50],[7006,51,51]]],
    ["this?:Receiver,n:number", [[1005,50,51]], [[7006,46,50]]],
    ["...this:Receiver[]", [[1359,49,53]], [[7019,46,49],[2680,49,64]]],
  ]) {
    const source = bad(params), r = roundTrip(source);
    assert.equal(r.ok, false);
    assert.deepEqual(ranges(r.before.errors), syntax);
    const options = { strict: true, noEmit: true, noResolve: true, skipLibCheck: true, types: [], lib: ["lib.es2022.d.ts"],
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleDetection: ts.ModuleDetectionKind.Legacy };
    const host = ts.createCompilerHost(options), read = host.readFile;
    host.readFile = name => name === "input.ts" ? source : read(name);
    const program = ts.createProgram(["input.ts"], options, host);
    assert.deepEqual(ranges(program.getSyntacticDiagnostics()), syntax);
    assert.deepEqual(ranges(program.getSemanticDiagnostics()), semantic);
  }
});
