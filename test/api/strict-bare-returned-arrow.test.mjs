// LIRA-222: a checked strict bare returned block arrow, not a global unwrap.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip} from '@mmilad/lira/typescript';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {emitTypeScript,emitPython} from '../../tools/emitters.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {slice} from '../../tools/ts_real_closed_gate.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='bare-returned-block-arrow-v1';
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(r.code).file));return r;
}
function runtime(source,expression){const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;return new Function('exports',out+'\nreturn '+expression+';')({});}
function bare(n){assert.ok(ts.isFunctionDeclaration(n));assert.equal(n.body.statements.length,1);const ret=n.body.statements[0];assert.ok(ts.isReturnStatement(ret));assert.ok(ts.isArrowFunction(ret.expression));assert.ok(ts.isBlock(ret.expression.body));return ret;}
test('direct bare returned typed block arrow preserves structured lambda facts and original/generated compiler spans, JSON and source maps',()=>{
 const source='/** outer 🚀 */\r\nexport function f(x:number){return (y:number)=>{const copy=y;return x;};}',r=keep(source),fn=r.before.ir.body[0],ret=fn.body[0],p='/body/0/body/0',q=p+'/value';
 assert.equal(r.before.ir.module.tsTrivia.returnArrowSyntax,profile);assert.equal(ret.bareReturnedArrow,true);assert.equal(ret.value.kind,'lambda');assert.equal(ret.value.receiver,'lexical');assert.ok(Array.isArray(ret.value.body));assert.equal(ret.value.body.length,2);
 const legacy=roundTrip(source);assert.ok(legacy.ok);const stripped=structuredClone(r.before.ir);delete stripped.module.tsTrivia;delete stripped.body[0].body[0].bareReturnedArrow;assert.deepEqual(stripped,legacy.before.ir);assert.deepEqual(r.before.links,legacy.before.links);assert.deepEqual(operations(r.before.ir),operations(legacy.before.ir));assert.ok(r.before.links.some(l=>l.name==='x'&&l.binding==='/body/0/params/0'));
 const result=convert({from:'ts',source,...strict},{target:['ts','json'],sourceMap:true});assert.ok(result.ok,JSON.stringify(result.issues));const [out,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);const a=compileUnit(source).file,g=compileUnit(out.code).file,x=bare(a.statements[0]),y=bare(g.statements[0]);
 for(const [key,n,m]of [[p,x,y],[q,x.expression,y.expression],[q+'/params/0',x.expression.parameters[0],y.expression.parameters[0]],[q+'/body/0',x.expression.body.statements[0],y.expression.body.statements[0]],[q+'/body/1',x.expression.body.statements[1],y.expression.body.statements[1]]]){const range={start:n.getStart(a),end:n.end},map=out.map.find(z=>z.path===key);assert.deepEqual(r.before.spans[key],range);assert.deepEqual(r.after.spans[key],{start:m.getStart(g),end:m.end});assert.deepEqual(map.source,{path:key,...range});assert.deepEqual([map.start,map.end],[m.getStart(g),m.end]);}
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(a));assert.equal(runtime(source,'f(17)(2)'),17);assert.equal(runtime(out.code,'f(17)(2)'),17);
 const refused=convert({from:'ts',source,...strict},{target:['lira','py']});assert.equal(refused.ok,false);assert.deepEqual(refused.files,[]);
});
test('bare return preserves authored lexical capture, deferred invocation, inferred compiler type and diagnostics',()=>{
 for(const [source,call,want]of [
  ['export function f(x:number){return (y:number)=>{return x;};}','f(17)(2)',17],
  ['export function f(x:number){return (y:number)=>{return arguments[0];};}','f(17)(2)',17],
  ['export function f(x:number){return (y:number)=>{return this.x;};}','f.call({x:17},1)(2)',17],
  ['export function f(x:number){return (y:number):number=>{return y;};}','f(17)(2)',2]
 ]){
  const r=keep(source),a=compileUnit(source),b=compileUnit(r.code),x=bare(a.file.statements[0]).expression,y=bare(b.file.statements[0]).expression;
  assert.equal(r.before.ir.module.tsTrivia.returnArrowSyntax,profile);assert.equal(a.checker.typeToString(a.checker.getTypeAtLocation(x)),b.checker.typeToString(b.checker.getTypeAtLocation(y)));assert.deepEqual(x.parameters.map(p=>a.checker.typeToString(a.checker.getTypeAtLocation(p.name))),y.parameters.map(p=>b.checker.typeToString(b.checker.getTypeAtLocation(p.name))));assert.equal(runtime(source,call),want);assert.equal(runtime(r.code,call),want);
 }
 const deferred='export function f(cb:(n:number)=>void){return (y:number)=>{cb(y);return y;};}',r=keep(deferred),run='(()=>{const seen=[];const returned=f(v=>seen.push(v));const before=seen.length;const value=returned(2);return [before,value,seen];})()';
 assert.equal(r.before.ir.module.tsTrivia.typeSyntax,'function-binders-v1');assert.equal(r.before.ir.module.tsTrivia.returnArrowSyntax,profile);assert.deepEqual(runtime(deferred,run),[0,2,[2]]);assert.deepEqual(runtime(r.code,run),[0,2,[2]]);
});
test('authored grouped arrows and out-of-scope returned contexts keep prior strict behavior, no bare profile admission',()=>{
 const grouped='export function f(x:number){return ((y:number)=>{const copy=y;return x;});}';const one=keep(grouped);assert.equal(one.before.ir.module.tsTrivia.returnArrowSyntax,undefined);assert.equal(one.before.ir.body[0].body[0].bareReturnedArrow,undefined);
 const double=roundTrip('export function f(x:number){return (((y:number)=>{const copy=y;return x;}));}',undefined,strict);assert.equal(double.ok,false);assert.equal(double.before.ir.module.tsTrivia.returnArrowSyntax,undefined);assert.match(double.errors[0].message,/original native AST/);
 for(const source of [
  'export function f(x:number): (y:number)=>number {return (y:number)=>{return x;};}',
  'export async function f(x:number){return (y:number)=>{return x;};}',
  'export function f<T>(x:T){return (y:number)=>{return x;};}',
  'export function f(x:number){return async (y:number)=>{return x;};}',
  'export function f(x:number){return <T>(y:T)=>{return x;};}',
  'export function f(x:number){return (y)=>{return x;};}',
  'export function f(x:number){return (y:number=1)=>{return x;};}',
  'export function f(x:number){return (y?:number)=>{return x;};}',
  'export function f(x:number){return (...y:number[])=>{return x;};}',
  'export function f(x:number){return ({y}:{y:number})=>{return x;};}',
  'export function f(x:number){const z=x;return (y:number)=>{return z;};}',
  'export function f(x:number){if(x){return (y:number)=>{return x;};}}',
  'export class C { m(x:number){return (y:number)=>{return x;};}}',
  'export function f(x:number){return (y:number)=>{return x;} }',
  'export function f(x:number){return /* inline */ (y:number)=>{return x;};}',
  'export function f(x:number){return\n(y:number)=>{return x;};}'
 ]){const r=importTypeScript(source,undefined,strict);assert.ok(!r.ir?.module.tsTrivia.returnArrowSyntax,source);assert.ok(!JSON.stringify(r.ir).includes('bareReturnedArrow'),source);}
});
test('forged bare-return marker or owner cannot activate an unchecked writer or nonstrict exchange',()=>{
 const source='export function f(x:number){return (y:number)=>{return x;};}',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);};
 const mutations=[d=>delete d.module.tsTrivia.returnArrowSyntax,d=>d.module.tsTrivia.returnArrowSyntax='unknown-profile',d=>delete d.body[0].body[0].bareReturnedArrow,d=>d.body[0].body[0].bareReturnedArrow=false,d=>d.body[0].body[0].bareReturnedArrow=0,d=>d.body[0].body[0].bareReturnedArrow='true',d=>{d.body[0].body.unshift({op:'define',kind:'constant',name:'z',modifiers:{},init:{kind:'literal',type:'number',value:1}});},d=>d.body[0].returns='number',d=>d.body[0].body[0].value.params[0].type=null,d=>d.body[0].body[0].value.params[0].rest=true,d=>d.body[0].body[0].value.receiver='dynamic',d=>{d.body[0].body[0].value.expression={kind:'literal',type:'number',value:1};},d=>{d.body[0].body[0].op='throw';}];
 for(const mutate of mutations){const ir=structuredClone(doc.ir);mutate(ir);bad(ir);}
 const noTable=structuredClone(doc.ir);delete noTable.module.tsTrivia;for(const target of ['ts','py','dsl'])assert.equal(emit(noTable,target).code,null);assert.equal(importJSON(JSON.stringify({version:2,ir:noTable})).ir,null);assert.throws(()=>emitTypeScript(noTable),/compiler validation/);assert.throws(()=>emitPython(noTable));
 const old=roundTrip('export function f(x:number){return ((y:number)=>{return x;});}',undefined,strict).before.ir;const noOp=structuredClone(old);noOp.module.tsTrivia.returnArrowSyntax=profile;bad(noOp);
 // An explicitly authored grouped source cannot be claimed as original
 // provenance for a bare marker (the unmarked old IR remains valid).
 assert.equal(emit(doc.ir,'ts',{source:'export function f(x:number){return ((y:number)=>{return x;});}'}).code,null);
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual getRoundingMethod mask-only comment: bare wrapper and both bounded conditional roots exact',()=>{
 const name='src/_lib/getRoundingMethod/index.ts',entry=slice.files.find(f=>f.path===name),bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,name));assert.equal(bytes.length,entry.bytes);assert.equal(sha256(bytes),entry.sha256);assert.equal(gitBlobSha(bytes),entry.gitBlob);const source=bytes.toString('utf8');const full=keep(source);assert.deepEqual(full.before.spans['/module/tsTrivia/gaps/0/parts/1'],{start:250,end:274});assert.equal(full.before.ir.module.tsTrivia.gaps[0].owner,'/body/1/body/0/value/body');assert.equal(source.slice(250,274),'// Prevent negative zero');
 const masked=source.slice(0,250)+source.slice(250,274).replace(/[^\r\n]/g,' ')+source.slice(274),r=roundTrip(masked,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.equal(r.before.ir.module.tsTrivia.returnArrowSyntax,profile);assert.equal(r.before.ir.module.tsTrivia.returnedArrowConditionalSyntax,'direct-conditional-sites-v1');assert.equal(r.before.ir.body[1].body[0].bareReturnedArrow,true);
 const checked=emit(r.before.ir,'ts');assert.ok(checked.code,JSON.stringify(checked.errors));const a=compileUnit(masked),b=compileUnit(checked.code),x=bare(a.file.statements[1]),y=bare(b.file.statements[1]);assert.deepEqual(r.before.spans['/body/1/body/0'],{start:129,end:317});assert.deepEqual(r.before.spans['/body/1/body/0/value'],{start:136,end:316});assert.deepEqual([x.expression.body.getStart(a.file),x.expression.body.end],[156,316]);assert.deepEqual(fingerprint(a.diagnostics),fingerprint(b.diagnostics));assert.deepEqual(r.before.links,importTypeScript(checked.code,undefined,strict).links);assert.deepEqual(triviaAstShape(a.file),triviaAstShape(b.file));
 const orig=x.expression.body.statements,gen=y.expression.body.statements;assert.deepEqual([orig[0].declarationList.declarations[0].initializer.getStart(a.file),orig[0].declarationList.declarations[0].initializer.end],[176,210]);assert.ok(ts.isConditionalExpression(orig[0].declarationList.declarations[0].initializer));assert.ok(ts.isConditionalExpression(gen[0].declarationList.declarations[0].initializer));assert.deepEqual([orig[2].expression.getStart(a.file),orig[2].expression.end],[286,311]);assert.ok(ts.isConditionalExpression(orig[2].expression));assert.ok(ts.isConditionalExpression(gen[2].expression));assert.ok(ts.isBinaryExpression(gen[2].expression.condition));assert.deepEqual(triviaAstShape(compileUnit(orig[1].getText(a.file)).file),triviaAstShape(compileUnit(gen[1].getText(b.file)).file));
});
