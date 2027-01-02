// LIRA-316. Runtime execution is restricted to these authored input strings.
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { convert, parse, roundTrip } from "@mmilad/lira/typescript";
import { compileUnit } from "../../tools/bidirectional/compiler.mjs";
import { operations } from "../../tools/bidirectional/inspect.mts";
import { emitPython, emitTypeScript } from "../../tools/emitters.mts";

const source = "export let hits=0;function bump(n:number){hits+=n;return 0;}export function read(n:number){return (bump(n),n);}";
const throwing = source.replace("return 0;", 'throw new Error("boom");');
const at = "/body/2/body/0/value";
const val = ir => ir.body[2].body[0].value;
const ref = name => ({kind:"ref",name});
const json = (version,ir) => ({from:"json",source:JSON.stringify({version,ir})});
const span = (file,n) => ({start:n.getStart(file),end:n.end});
const links = [
  {at:at+"/left/callee",name:"bump",binding:"/body/1",capture:false},
  {at:at+"/left/args/0",name:"n",binding:"/body/2/params/0",capture:false},
  {at:at+"/right",name:"n",binding:"/body/2/params/0",capture:false},
];
function ast(n) { const children=[]; ts.forEachChild(n,c=>{children.push(ast(c));}); return [n.kind,children.length?children:n.getText()]; }
function exercise(text,throws) {
  for(const target of [ts.ScriptTarget.ES2015,ts.ScriptTarget.ES2022]) {
    const out=ts.transpileModule(text,{compilerOptions:{target,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
    assert.deepEqual(out.diagnostics,[]);const e={};Function("exports",out.outputText)(e);
    assert.equal(e.hits,0);
    for(const [n,sum] of [[3,3],[4,7]]) {
      if(throws) assert.throws(()=>e.read(n),/boom/);else assert.equal(e.read(n),n);
      assert.equal(e.hits,sum);
    }
  }
}

test("grouped native comma retains one left call, right value and ordered compiler origins",()=>{
  for(const [input,text,start,throws] of [[source,"bump(n),n",99,false],[throwing,"bump(n),n",114,true],[source.replace("bump(n),n","bump(n), n"),"bump(n), n",99,false]]) {
    for(const sourceTrivia of [undefined,"preserve"]) {
      const trip=roundTrip(input,undefined,sourceTrivia?{sourceTrivia}:{});assert.ok(trip.ok);
      assert.deepEqual(trip.before.spans[at],{start,end:start+text.length});
      for(const unit of [trip.before,trip.after]) {
        const {file,checker,syntax,diagnostics}=compileUnit(unit.source);assert.deepEqual([...syntax,...diagnostics],[]);
        const owner=file.statements[2],group=owner.body.statements[0].expression,root=group.expression;
        assert.ok(ts.isParenthesizedExpression(group));assert.ok(ts.isBinaryExpression(root));assert.equal(root.operatorToken.kind,ts.SyntaxKind.CommaToken);
        assert.deepEqual(val(unit.ir),{kind:"ts.comma",left:{kind:"call",callee:ref("bump"),args:[ref("n")]},right:ref("n"),operator:",",text});
        for(const [path,node] of [["",root],["/left",root.left],["/operator",root.operatorToken],["/right",root.right],["/left/callee",root.left.expression],["/left/args/0",root.left.arguments[0]]]) assert.deepEqual(unit.spans[at+path],span(file,node));
        assert.equal(checker.getResolvedSignature(root.left).declaration,file.statements[1]);
        assert.equal(checker.getSymbolAtLocation(root.left.expression).valueDeclaration,file.statements[1]);
        for(const node of [root.left.arguments[0],root.right]) assert.equal(checker.getSymbolAtLocation(node).valueDeclaration,owner.parameters[0]);
        assert.deepEqual(unit.links.filter(l=>l.at.startsWith(at)),links);
        const events=operations(unit.ir).filter(o=>o.at.startsWith(at));
        assert.deepEqual(events.map(o=>[o.action,o.at]),[["read",at+"/left/callee"],["read",at+"/left/args/0"],["forward",at+"/left/args/0"],["call",at+"/left"],["read",at+"/right"]]);
        exercise(unit.source,throws);
      }
      if(sourceTrivia)assert.deepEqual(ast(compileUnit(input).file),ast(compileUnit(trip.code).file));
      const result=convert({from:"ts",source:input,...(sourceTrivia?{sourceTrivia}:{})},{target:["ts","json","py","lira"]});
      assert.deepEqual(result.files.map(f=>f.target),["ts","json"]);
      for(const target of ["py","lira"])assert.ok(result.issues.some(i=>i.target===target&&i.keyword==="ts.comma"&&i.path===at&&i.blocking));
    }
  }
});

test("comma keeps historical opaque documents, strict grouping and distinct excluded syntax",()=>{
  for(const version of [2,3]) {
    const opt=version===3?{sourceTrivia:"preserve"}:{};const trip=roundTrip(source,undefined,opt);assert.ok(trip.ok);
    const opaque={kind:"opaque",language:"ts",syntax:"BinaryExpression.CommaToken",text:"bump(n),n"};
    for(const legacy of [false,true]) {
      const ir=structuredClone(trip.before.ir);if(legacy)ir.body[2].body[0].value=opaque;
      const replay=convert(json(version,ir),{target:["ts","json"],sourceMap:true});assert.ok(replay.ok);
      assert.equal(replay.files[0].code,trip.code);assert.deepEqual(JSON.parse(replay.files[1].code),{version,ir});
      assert.deepEqual(replay.links,trip.before.links.filter(l=>!legacy||!l.at.startsWith(at)));
      if(!legacy||version===3)assert.ok(!replay.files[0].map.some(m=>m.source));
      assert.equal(parse(json(1,ir)).ok,false);
    }
    for(const patch of [{extra:true},{text:"bump(2),n"},{operator:"+"},{right:ref("bump")},{text:"bump(n),n); bump(n); (n"}]) {
      const ir=structuredClone(trip.before.ir);Object.assign(val(ir),patch);assert.equal(parse(json(version,ir)).ok,false);
      for(const emit of [emitTypeScript,emitPython])assert.throws(()=>emit(ir));
    }
    const wrong=structuredClone(trip.before.ir);wrong.body[2].modifiers.async=true;assert.equal(parse(json(version,wrong)).ok,false);
    const mixed=roundTrip(source+"function read2(n:number){return (bump(n),n);}",undefined,opt).before.ir;
    mixed.body[3].body[0].value=opaque;assert.equal(parse(json(version,mixed)).ok,false);
  }
  const bare=source.replace("(bump(n),n)","bump(n),n");
  assert.equal(val(roundTrip(bare).before.ir).kind,"opaque");assert.equal(roundTrip(bare,undefined,{sourceTrivia:"preserve"}).ok,false);
  for(const [text,diagnostic] of [["missing(n),n",[[2304,99,106]]],["bump(n),/*note*/n",[]],["bump(n),bump(n),n",[]],["bump(n),n,n",[]]]) {
    const input=source.replace("bump(n),n",text);const unit=parse({from:"ts",source:input});
    assert.deepEqual(val(unit.ir),{kind:"opaque",language:"ts",syntax:"BinaryExpression.CommaToken",text});
    assert.deepEqual(unit.spans[at],{start:99,end:99+text.length});assert.deepEqual(unit.links.filter(l=>l.at.startsWith(at)),[]);
    assert.deepEqual(compileUnit(input).diagnostics.map(d=>[d.code,d.start,d.end]),diagnostic);
  }
  for(const input of [source.replace("(bump(n),n)","(n)"),source.replace("(bump(n),n)","bump(n,n)"),source.replace("return (bump(n),n);","const x=(bump(n),n);return x;"),source.replace("export function read","export async function read"),source.replace("function bump(n:number){hits+=n;return 0;}","")+"function bump(n:number){hits+=n;return 0;}","function loop(n:number){for(let i=0,j=0;i<n;i++,j++){ }return n;}"]) assert.doesNotMatch(JSON.stringify(parse({from:"ts",source:input}).ir),/"ts\.comma"/);
});
