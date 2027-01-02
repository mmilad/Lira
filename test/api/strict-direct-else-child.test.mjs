// STMT-02.if-else packet 1: the only new dimension is direct Else→If
// ownership. Reuse earlier bare-arm, condition, ASI and dangling-else tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictDirectElseChildReadMode,strictDirectElseChainReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {ts} from '../../tools/bidirectional/platform.mjs';

const strict={sourceTrivia:'preserve'},old={...strict,[strictDirectElseChildReadMode]:false},profile='direct-else-child-v1',registered=createLira({plugins:[typescript]});
const header='export function pick(a:()=>boolean,b:()=>boolean,yes:()=>number,no:()=>number,last:()=>number){';
const direct='if(a()){return yes();}else if(b()){return no();}';
const shell=(block,final)=>header+(block?direct.replace('else if','else {if'):direct)+(final?'else{return last();}':'')+(block?'}':'')+'}';
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const site=ir=>ir.body[0].body[0];
function strip(ir){const x=structuredClone(ir);delete x.module.tsTrivia.elseChildSyntax;delete site(x).directElseChild;return x;}
function execute(s,first,second,fail,final){
  const exp={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exp);
  const trace=[],boom={},cb=(label,v)=>()=>{trace.push(label);if(fail===label)throw boom;return v;};
  let value,thrown=false;
  try{value=exp.pick(cb('a',first),cb('b',second),cb('yes',1),cb('no',2),cb('last',3));}catch(e){assert.equal(e,boom);thrown=true;}
  const path=first?['a','yes']:second?['a','b','no']:final?['a','b','last']:['a','b'];
  const hit=path.indexOf(fail);
  assert.deepEqual(trace,hit>=0?path.slice(0,hit+1):path);
  assert.equal(thrown,hit>=0);
  assert.equal(value,hit>=0?undefined:first?1:second?2:final?3:undefined);
}
test('STMT-02.if-else: direct compiler child versus authored Block, optional final else, exact branch paths/maps and lazy abrupt identity',()=>{
  for(const block of [false,true])for(const final of [false,true]){
    const s=shell(block,final),r=roundTrip(s,undefined,strict),before=r.before;
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(s),raw(r.code));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.equal(before.diagnostics.length,0);
    assert.equal(before.ir.module.tsTrivia.elseChildSyntax,block?undefined:profile);assert.equal(site(before.ir).directElseChild,block?undefined:true);
    const prior=importTypeScript(s,undefined,old);assert.deepEqual(strip(before.ir),prior.ir);assert.deepEqual(before.links,prior.links);
    const req={from:'ts',source:s,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
    assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);
    const checked=serializeIR(before.ir);assert.ok(checked.code);assert.deepEqual(importJSON(checked.code).ir,before.ir);
    const sourceFree=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(sourceFree.ok);assert.deepEqual(raw(sourceFree.files[0].code),raw(s));assert.ok(sourceFree.files[0].map.every(m=>!m.source&&m.start===r.after.spans[m.path].start&&m.end===r.after.spans[m.path].end));
    const a=compileUnit(s),g=compileUnit(r.code),q='/body/0/body/0',i=q+'/else/0';
    function nodes(unit){
      const f=unit.file,fn=f.statements[0],outer=fn.body.statements[0],child=outer.elseStatement,inner=block?child.statements[0]:child;
      assert.equal(child.parent,outer);assert.equal(inner.parent,block?child:outer);assert.equal(ts.isBlock(child),block);assert.equal(ts.isIfStatement(inner),true);assert.equal(!!inner.elseStatement,final);
      const keyword=outer.getChildren(f)[5];assert.equal(keyword.kind,ts.SyntaxKind.ElseKeyword);assert.equal(keyword.getText(f),'else');
      assert.equal(unit.checker.getSymbolAtLocation(outer.expression.expression).declarations[0],fn.parameters[0]);assert.equal(unit.checker.getSymbolAtLocation(inner.expression.expression).declarations[0],fn.parameters[1]);
      return {[q]:outer,[q+'/condition']:outer.expression,[q+'/condition/callee']:outer.expression.expression,[q+'/then/0']:outer.thenStatement.statements[0],[i]:inner,[i+'/condition']:inner.expression,[i+'/condition/callee']:inner.expression.expression,[i+'/then/0']:inner.thenStatement.statements[0],...(final?{[i+'/else/0']:inner.elseStatement.statements[0]}:{})};
    }
    const original=nodes(a),generated=nodes(g);for(const [p,n] of Object.entries(original)){
      assert.deepEqual(before.spans[p],span(n,a.file),p);assert.deepEqual(r.after.spans[p],span(generated[p],g.file),p);const m=out.files[0].map.find(x=>x.path===p);assert.deepEqual(m.source,{path:p,...span(n,a.file)},p);assert.deepEqual({start:m.start,end:m.end},span(generated[p],g.file),p);
    }
    assert.deepEqual(before.links.map(l=>[l.name,l.binding]),[['a','/body/0/params/0'],['yes','/body/0/params/2'],['b','/body/0/params/1'],['no','/body/0/params/3'],...(final?[['last','/body/0/params/4']]:[])]);
    assert.deepEqual(operations(before.ir).filter(x=>['branch','return'].includes(x.action)).map(x=>[x.action,x.name,x.at]),[['branch','a()',q],['return','yes()',q+'/then/0'],['branch','b()',i],['return','no()',i+'/then/0'],...(final?[['return','last()',i+'/else/0']]:[])]);
    for(const [a0,b0] of [[true,false],[false,true],[false,false]])for(const fail of [null,'a','b','yes','no','last'])for(const x of [s,r.code])execute(x,a0,b0,fail,final);
  }
  const existingCondition=shell(false,true).replace('if(a())','if(a()&&b())');
  const ec=roundTrip(existingCondition,undefined,strict),ecPrior=importTypeScript(existingCondition,undefined,old);
  assert.ok(ec.ok,JSON.stringify(ec.errors));assert.deepEqual(raw(existingCondition),raw(ec.code));
  assert.deepEqual(strip(ec.before.ir),ecPrior.ir);assert.equal(ec.before.ir.module.tsTrivia.exprSyntax,ecPrior.ir.module.tsTrivia.exprSyntax);
  // Existing real nested Block/statement-list ownership, not arbitrary
  // callable/class/namespace traversal. Reuse existing plain for-of scope.
  const nested='export function f(a:boolean,b:boolean,items:boolean[]){for(const x of items){if(x){let y=1;return y;}else if(b){let y=2;return y;}}}';
  const n=roundTrip(nested,undefined,strict);assert.ok(n.ok,JSON.stringify(n.errors));assert.deepEqual(raw(nested),raw(n.code));assert.equal(n.before.ir.body[0].body[0].body[0].directElseChild,true);assert.ok(n.before.links.some(l=>l.at==='/body/0/body/0/body/0/condition'&&l.name==='x'));assert.equal(n.before.links.filter(l=>l.name==='y').map(l=>l.binding).every((v,i,a)=>a.indexOf(v)===i),true);
});

test('STMT-02.if-else: narrow one-level shape, unproved old routes and forged metadata fail closed',()=>{
  const base=shell(false,true),progressed=base.replace('else{return last();}','else if(a()){return last();}'),negatives=[
    shell(true,true),base.replace('else if','else /* boundary */ if'),base.replace('else if(b()){return no();}','else if(b())return no();'),
    progressed,base.replace('else if(b())','else if((b()))'),
    base.replace('b:()=>boolean','a:()=>boolean'),base.replace('b:()=>boolean','b:number'),base.replace('if(b())','if(missing())'),
    base.replace('return yes();','if(b())return yes();'),
    'function choose(a:boolean,b:boolean,run:(n:number)=>number):number; export function choose(a:boolean,b:boolean,run:(n:number)=>number){if(a){return run(1);}else if(b){return run(2);}else{return run(3);}}',
    'export function choose(a:boolean,b:boolean,run:(n:number)=>number):number; function choose(a:boolean,b:boolean,run:(n:number)=>number){if(a){return run(1);}else if(b){return run(2);}else{return run(3);}}',
    'export function choose(a:boolean,b:boolean,run:(n:number)=>number){if(a){return run(1);}else if(b){return run(2);}else{return run(3);}} function choose(a:boolean,b:boolean,run:(n:number)=>number):number;',
    'export function choose(a:boolean,b:boolean,run:(n:number)=>number){if(a){return run(1);}else if(b){return run(2);}else{return run(3);}} function choose(a:boolean):number;',
    'class C{pick(a:boolean,b:boolean){if(a){return 1;}else if(b){return 2;}}}',
    'export const pick=(a:boolean,b:boolean)=>{if(a){return 1;}else if(b){return 2;}};',
    'export function pick(a:boolean,b:boolean){if(a)if(b){return 1;}else if(a){return 2;}}',
  ];
  for(const s of negatives){
    // Packet 2 now proves consecutive direct children. Retain the exact
    // earlier one-edge negative in its original independent profile.
    const options=s===progressed?{...strict,[strictDirectElseChainReadMode]:false}:strict;
    const x=importTypeScript(s,undefined,options),y=importTypeScript(s,undefined,old);
    assert.equal(x.ir?.module.tsTrivia.elseChildSyntax,undefined,s);assert.deepEqual(x,y,s);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:s,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),s);}
  }
  const newer=roundTrip(progressed,undefined,strict);
  assert.ok(newer.ok,JSON.stringify(newer.errors));assert.deepEqual(raw(progressed),raw(newer.code));
  assert.equal(newer.before.ir.module.tsTrivia.elseChainSyntax,'direct-else-chain-v1');
  assert.equal(site(newer.before.ir).directElseChild,true);assert.equal(site(newer.before.ir).else[0].directElseChild,true);
  assert.deepEqual(importJSON(serializeIR(newer.before.ir).code).ir,newer.before.ir);
  const doc=JSON.parse(serializeIR(importTypeScript(base,undefined,strict).ir).code);
  for(const change of [
    ir=>delete ir.module.tsTrivia.elseChildSyntax,ir=>ir.module.tsTrivia.elseChildSyntax='wrong',ir=>delete site(ir).directElseChild,
    ir=>site(ir).directElseChild=false,ir=>site(ir).directElseChild=1,ir=>site(ir).else=null,ir=>site(ir).else.push(structuredClone(site(ir).else[0])),
    ir=>{delete site(ir).directElseChild;site(ir).else[0].directElseChild=true;},ir=>site(ir).directElseIf=true,
    ir=>site(ir).else[0].then[0].directElseChild=true,
  ]){
    const ir=structuredClone(doc.ir);change(ir);assert.equal(emit(ir,'ts').code,null);assert.equal(serializeIR(ir).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);
  }
});
