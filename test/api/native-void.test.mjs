// LIRA-314. Runtime execution is limited to these authored fixtures.
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { convert, parse, roundTrip } from "@mmilad/lira/typescript";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";
import { operations } from "../../tools/bidirectional/inspect.mjs";
import { emitPython, emitTypeScript } from "../../tools/emitters.mts";

const source = "export let hits=0;function bump(n:number){hits+=n;return n;}export function read(n:number){return void bump(n);}";
const simple = text => "export function f(n:number){return " + text + ";}";
const ref = name => ({kind:"ref", name});
const call = {kind:"call", callee:ref("bump"), args:[ref("n")]};
const json = (version, ir) => ({from:"json", source:JSON.stringify({version,ir})});
const value = ir => ir.body.at(-1).body[0].value;
const span = (file, n) => ({start:n.getStart(file), end:n.end});

function exercise(text, throws) {
  for (const target of [ts.ScriptTarget.ES2015, ts.ScriptTarget.ES2022]) {
    const out = ts.transpileModule(text, {compilerOptions:{target, module:ts.ModuleKind.CommonJS}, reportDiagnostics:true});
    assert.deepEqual(out.diagnostics, []);
    const exports = {};
    Function("exports", out.outputText)(exports);
    assert.equal(exports.hits, 0);
    for (const [n, sum] of [[3,3],[4,7]]) {
      if (throws) assert.throws(() => exports.read(n), /boom/);
      else assert.equal(exports.read(n), undefined);
      assert.equal(exports.hits, sum);
    }
  }
}

test("void retains the selected operand, checked spelling and once-only effects", () => {
  for (const [input, text, expr, start, throws] of [
    [simple("void n"), "void n", ref("n"), 35, false],
    [source, "void bump(n)", call, 98, false],
    [source.replace("return n;", 'throw new Error("boom");'), "void bump(n)", call, 113, true],
  ]) {
    const r = roundTrip(input);
    assert.ok(r.ok, input);
    const owner = expr === call ? "/body/2" : "/body/0", at = owner + "/body/0/value";
    assert.equal(r.before.spans[at].start, start);
    for (const unit of [r.before, r.after]) {
      const {file,checker,syntax,diagnostics} = compileUnit(unit.source);
      assert.deepEqual([...syntax,...diagnostics], []);
      const fn = file.statements.at(-1), root = ts.skipParentheses(fn.body.statements[0].expression);
      assert.ok(ts.isVoidExpression(root));
      assert.deepEqual(value(unit.ir), {kind:"ts.void",expr,text});
      assert.deepEqual(unit.spans[at], span(file, root));
      const child = root.expression, arg = expr === call ? child.arguments[0] : child;
      assert.deepEqual(unit.spans[at+"/expr"], span(file, child));
      assert.equal(checker.getSymbolAtLocation(arg).valueDeclaration, fn.parameters[0]);
      const argPath = at + (expr === call ? "/expr/args/0" : "/expr");
      assert.deepEqual(unit.spans[argPath], span(file, arg));
      const links = unit.links.filter(l => l.at.startsWith(at));
      assert.deepEqual(links, [
        ...(expr === call ? [{at:at+"/expr/callee", name:"bump", binding:"/body/1", capture:false}] : []),
        {at:argPath, name:"n", binding:owner+"/params/0", capture:false},
      ]);
      const events = operations(unit.ir).filter(o => o.at.startsWith(at));
      assert.ok(events.some(o => o.at === argPath && o.action === "read"));
      if (expr === call) {
        assert.equal(checker.getResolvedSignature(child).declaration, file.statements[1]);
        assert.equal(checker.getSymbolAtLocation(child.expression).valueDeclaration, file.statements[1]);
        assert.deepEqual(unit.spans[at+"/expr/callee"], span(file, child.expression));
        assert.deepEqual(events.filter(o => o.action === "call").map(o => o.at), [at+"/expr"]);
        exercise(unit.source, throws);
      }
    }
    const output = convert({from:"ts", source:input}, {target:["ts","json","py","lira"]});
    assert.deepEqual(output.files.map(f => f.target), ["ts","json"]);
    for (const target of ["py","lira"]) assert.ok(output.issues.some(i =>
      i.target === target && i.keyword === "ts.void" && i.path === at && i.blocking));
  }
});

test("void keeps historical opaque replay, strict grouping and excluded sites", () => {
  for (const [version, input, ok] of [
    [2,source,true], [3,source,false], [3,source.replace("void bump(n)", "(void bump(n))"),true],
  ]) {
    const r = roundTrip(input, undefined, version === 3 ? {sourceTrivia:"preserve"} : {});
    assert.equal(r.ok, ok);
    assert.equal(value(r.before.ir).kind, "ts.void");
    if (version === 3 && ok) {
      // Only the explicitly grouped control claims native AST equality.
      function tree(node) {
        const children = [];
        ts.forEachChild(node, child => { children.push(tree(child)); });
        return [node.kind, children.length ? children : node.getText()];
      }
      assert.deepEqual(tree(compileUnit(input).file), tree(compileUnit(r.code).file));
    }
    if (!ok) {
      assert.equal(r.code, null);
      assert.match(r.errors[0].message, /original native AST/);
    }
    for (const legacy of [false,true]) {
      const ir = structuredClone(r.before.ir);
      if (legacy) ir.body[2].body[0].value = {kind:"opaque",language:"ts",syntax:"VoidExpression",text:"void bump(n)"};
      const replay = convert(json(version,ir), {target:["ts","json"], sourceMap:!legacy});
      assert.ok(replay.ok);
      assert.deepEqual(JSON.parse(replay.files[1].code), {version,ir});
      assert.match(replay.files[0].code, /return \(void bump\(n\)\);/);
      assert.deepEqual(replay.links, r.before.links.filter(l => !legacy || !l.at.startsWith("/body/2/")));
      if (!legacy) assert.ok(!replay.files[0].map.some(m => m.source));
      assert.equal(parse(json(1,ir)).ok, false);
    }
    for (const change of [{extra:true}, {text:"void bump(2)"}, {expr:ref("n")}, {text:"void bump(n)); bump(n); ("}]) {
      const ir = structuredClone(r.before.ir);
      Object.assign(value(ir),change);
      assert.equal(parse(json(version,ir)).ok,false);
      for (const emit of [emitTypeScript,emitPython]) assert.throws(() => emit(ir));
    }
  }
  for (const text of ["void missing(n)", "void /* note */ n", "void (n+1)"]) {
    const unit = parse({from:"ts",source:simple(text)});
    assert.deepEqual(value(unit.ir), {kind:"opaque",language:"ts",syntax:"VoidExpression",text});
    assert.deepEqual(unit.links, []);
    assert.deepEqual(unit.spans["/body/0/body/0/value"], {start:35,end:35+text.length});
    const {diagnostics} = compileUnit(simple(text));
    assert.deepEqual(diagnostics.map(d=>[d.code,d.start,d.end]), text.includes("missing") ? [[2304,40,47]] : []);
  }
  for (const excluded of [
    "async " + simple("void n").slice(7),
    "function f(n:number){const x=n;return void n;}",
    "function f(n:number){return void (n);}",
    "function f(n:number){return void f(n);}",
    "function f(n:number){return void n.toString();}",
    "function f(n:number){return void n;} function f(n:number){return void n;}",
  ]) assert.doesNotMatch(JSON.stringify(parse({from:"ts",source:excluded}).ir), /"ts\.void"/);
  const mixed = roundTrip(source + simple("void n")).before.ir;
  mixed.body[3].body[0].value = {kind:"opaque",language:"ts",syntax:"VoidExpression",text:"void n"};
  assert.equal(parse(json(2,mixed)).ok,false);
  const wrongOwner = roundTrip(simple("void n")).before.ir;
  wrongOwner.body[0].modifiers.async = true;
  assert.equal(parse(json(2,wrongOwner)).ok,false);
});
