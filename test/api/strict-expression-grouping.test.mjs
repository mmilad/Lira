import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {convert,compile,roundTrip} from '@mmilad/lira/typescript';
import {parse as portableParse} from '@mmilad/lira';
import {importTypeScript,importJSON,serializeIR,emit,operations} from '../../tools/bidirectional/index.mjs';
import {emitTypeScript} from '../../tools/emitters.mts';
import {strictOrdinaryExpressionArrowBodyReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
const strict={sourceTrivia:'preserve'},profile='authored-groups-v1';
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function keep(s){const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));return r;}
function runtime(s,expression){const out=ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;return new Function('exports',out+'\nreturn '+expression+';')({});}
function raw(n){const a=[n.kind];if(typeof n.text==='string')a.push(n.text);ts.forEachChild(n,c=>{a.push(raw(c));});return a;}
function assertSpans(r,s,code,root,path,map){
 const of=compileUnit(s).file,gf=compileUnit(code).file;
 const generated=gf.statements[0].body.statements[0].expression;
 function walk(n,g,p){
  const pair=(a,b,k)=>{const start=a.getStart(of),end=a.end,from={start,end},dest={start:b.getStart(gf),end:b.end};assert.deepEqual(r.before.spans[k],from,k);assert.deepEqual(r.after.spans[k],dest,k);const m=map.find(m=>m.path===k);assert.deepEqual(m.source,{path:k,...from});assert.deepEqual([m.start,m.end],[dest.start,dest.end]);};
  pair(n,g,p);assert.deepEqual(raw(n),raw(g));
  if(ts.isBinaryExpression(n)){pair(n.operatorToken,g.operatorToken,p+'/operator');walk(n.left,g.left,p+'/left');walk(n.right,g.right,p+'/right');}
  else if(ts.isPrefixUnaryExpression(n)){pair(n.getFirstToken(of),g.getFirstToken(gf),p+'/operator');walk(n.operand,g.operand,p+'/expr');}
  else if(ts.isParenthesizedExpression(n)){pair(n.getFirstToken(of),g.getFirstToken(gf),p+'/open');pair(n.getLastToken(of),g.getLastToken(gf),p+'/close');walk(n.expression,g.expression,p+'/expr');}
  else if(ts.isConditionalExpression(n)){pair(n.questionToken,g.questionToken,p+'/question');pair(n.colonToken,g.colonToken,p+'/colon');walk(n.condition,g.condition,p+'/condition');walk(n.whenTrue,g.whenTrue,p+'/then');walk(n.whenFalse,g.whenFalse,p+'/else');}
 }
 walk(root,generated,path);
}

test('strict native grouped expression shape preserves precedence, explicit grouping and exact original/generated token spans',()=>{
 const s='// 🚀 header\r\nexport function f(a:number,b:number,c:number){return ((a+b)*c) + - -a;}';
 const r=keep(s),key='/body/0/body/0/value',v=at(r.before.ir,key);assert.equal(r.before.ir.module.tsTrivia.exprSyntax,profile);
 assert.equal(v.kind,'ts.grouped_binary');assert.equal(v.left.kind,'ts.expression_group');assert.equal(v.left.expr.operator,'*');assert.equal(v.left.expr.left.kind,'ts.expression_group');assert.equal(v.right.expr.operator,'-');assert.match(r.code,/- -a/);
 const out=convert({from:'ts',source:s,...strict},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(out.files.map(f=>f.target),['ts','json']);const [tsFile,jsonFile]=out.files;
 assertSpans(r,s,tsFile.code,compileUnit(s).file.statements[0].body.statements[0].expression,key,tsFile.map);
 const doc=JSON.parse(jsonFile.code);assert.equal(doc.version,3);assert.deepEqual(importJSON(jsonFile.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(m=>!m.source));assert.ok(compiled.files[0].map.some(m=>m.path===key+'/left/open'));
 assert.equal(portableParse({from:'json',source:jsonFile.code}).ok,false);for(const target of ['py','lira'])assert.ok(out.issues.some(i=>i.target===target&&i.keyword==='ts.grouped_binary'));
 for(const [expr,expected]of [['a+b*c',14],['(a+b)*c',20],['a+(b+c)',9],['((a))',2],['a-b-c',-5],['a-(b-c)',3],['- -a',2],['a/b*c',8/3],['a<b?b:c',3],['a<b?(a===2?b:c):a',3]]){
  const source='export function f(a:number,b:number,c:number){return '+expr+';}',q=keep(source);assert.equal(runtime(source,'f(2,3,4)'),expected);assert.equal(runtime(q.code,'f(2,3,4)'),expected);
 }
});

test('native expression facts and runtime preserve receiver and once-only short-circuit/conditional evaluation',()=>{
 const s='export class C { log:string[]=[]; n=0; step(k:string,v:boolean){this.log.push(k);this.n+=1;return v;} run(a:boolean){return this.step("a",a) && !this.step("b",false) ? this.step("yes",true) : this.step("no",false);}}';
 const r=keep(s);const value=r.before.ir.body[0].members.at(-1).body[0].value;assert.equal(value.kind,'ts.grouped_conditional');assert.equal(value.condition.operator,'&&');
 for(const [arg,want]of [[true,[true,['a','b','yes'],3]],[false,[false,['a','no'],2]]]){const expr='(()=>{const c=new C();return [c.run('+arg+'),c.log,c.n]})()';assert.deepEqual(runtime(s,expr),want);assert.deepEqual(runtime(r.code,expr),want);}
 const facts=operations(r.before.ir),prefix='/body/0/members/3/body/0/value';const calls=facts.filter(f=>f.action==='call'&&f.at.startsWith(prefix));assert.deepEqual(calls.map(x=>[x.name,x.conditional??false]),[['this.step',false],['this.step',true],['this.step',true],['this.step',true]]);assert.ok(calls.every(f=>f.scope==='/body/0/members/3'));assert.deepEqual(operations(r.after.ir),facts);
 const local='export function f(a:number):boolean{return a+1;}';const d=keep(local);assert.ok(fingerprint(d.before.diagnostics).some(x=>x.includes('2322')));
 const logical='export function f(a:boolean,b:boolean,c:boolean){return !(a&&b)||c;}';const q=keep(logical);for(const v of [[true,true,false],[true,false,false],[false,true,true]])assert.equal(runtime(q.code,'f('+v.join(',')+')'),runtime(logical,'f('+v.join(',')+')'));
});

test('unsupported syntax and contexts remain existing mode or explicitly refuse, with no new comment coverage or raw writer bypass',()=>{
 const sources=['function f(a:number,b:number){return (a??b)+1;}','function f(a:number,b:number){return a**b;}','function f(a:number,b:number){return a==b;}','function f(a:number,b:number){return a+(b as number);}','function f(a:number){return a?.toString()+1;}','function f(a:number){return (a+1).toString();}','function f(a:number){return (a+1,2);}','function f(a:number){return new Number(a+1);}','function f(a:number){return a+/* keep */1;}','function f(a:number){return a+(()=>1)();}','const f=(a:number)=>a+1;','class C{constructor(a:number){let x=a+1;}}','class C{get x(){return 1+2;}}','function f(a:number){if(a)return a+1;return a;}','function f(a:number){for(let i=0;i<a+1;i++){} }','function f(a:number){while(a+1){} }','function f(a:number){return a??1||2;}','function f(a:number){return a+;}'];
 // LIRA-196 packet2 progresses only this genuine former negative; preserve
 // the exact former expression-grouping mode. Current native proof lives in
 // the dedicated shared arrow-body test.
 for(const s of sources){const p=importTypeScript(s,undefined,s==='const f=(a:number)=>a+1;'?{...strict,[strictOrdinaryExpressionArrowBodyReadMode]:false}:strict);assert.equal(p.ir?.module.tsTrivia.exprSyntax,undefined,s);if(p.ir){const legacy=importTypeScript(s);assert.deepEqual(p.ir.body,legacy.ir.body,s);}else assert.ok(p.errors.length,s);}
 const comment=importTypeScript('function f(a:number){return a+/* real */1;}',undefined,strict);assert.equal(comment.ir,null);assert.match(comment.errors[0].message,/internal comment/);
 const string=keep('function f(a:string){return a+"/* not a comment */";}');assert.equal(string.before.ir.module.tsTrivia.exprSyntax,profile);assert.deepEqual(string.before.ir.module.tsTrivia.covered,[]);
 const newIR=keep('function f(a:number){return a+1;}').before.ir;assert.throws(()=>emitTypeScript(newIR),/compiler validation/);
 const legacy=importTypeScript('function f(a:number){return a+1;}').ir;legacy.body[0].body[0].value={kind:"opaque",language:"ts",syntax:"StrictGroupedExpression",text:"a+1"};assert.match(emitTypeScript(legacy),/return \(a\+1\);/);
});

test('canonical four strict marker combinations and fail-closed edited expression metadata',()=>{
 const inputs=['function f(a:number){return a;}','function f(cb:(x:number)=>boolean){return cb(1);}','function f(a:number){return a+1;}','function f(cb:(x:number)=>boolean){return cb(1)&&true;}'];
 for(const [i,s]of inputs.entries()){const r=keep(s),t=r.before.ir.module.tsTrivia;assert.equal(t.typeSyntax,i&1?'function-binders-v1':undefined);assert.equal(t.exprSyntax,i&2?profile:undefined);assert.deepEqual(importJSON(serializeIR(r.before.ir).code).ir,r.before.ir);}
 const source='function f(a:number,b:number,c:number){return (a+b)*c;}',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),v=x=>x.body[0].body[0].value;
 const reject=x=>{assert.equal(emit(x,'ts').code,null);assert.equal(serializeIR(x).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir:x})).ir,null);};
 for(const mutate of [x=>delete x.module.tsTrivia.exprSyntax,x=>x.module.tsTrivia.exprSyntax=true,x=>x.module.tsTrivia.exprSyntax='unknown',x=>x.module.tsTrivia.extra=true,x=>v(x).text='a+b*c',x=>v(x).operator='+',x=>v(x).left.open='[',x=>v(x).left.text='a+b',x=>v(x).left.expr.left.name='c',x=>v(x).left.expr.text='a/* smuggle */+b',x=>v(x).forgedSpan={start:1,end:3},x=>v(x).text='(a+b)*c; throw 1',x=>v(x).text='(a+b)*c /* hidden */']){const x=structuredClone(doc.ir);mutate(x);reject(x);}
 const noOp=keep(inputs[0]).before.ir;noOp.module.tsTrivia.exprSyntax=profile;reject(noOp);for(const version of [1,2,4])assert.equal(importJSON(JSON.stringify({...doc,version})).ir,null);
 const changed=structuredClone(doc.ir);v(changed).text='(a+b)+c';v(changed).operator='+';assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);
});

// Exact archived reader 9208b7c02e1b9344fdbdb231b666ce840da9a330.
const priorDocs=[{"version":1,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"function","name":"f","modifiers":{"export":true},"params":[{"name":"a","type":"number"},{"name":"b","type":"number"}],"returns":null,"body":[{"op":"return","value":{"kind":"binary","op":"+","left":{"kind":"ref","name":"a"},"right":{"kind":"ref","name":"b"}}}]}]}},{"version":2,"ir":{"module":{"op":"module","name":"input","sourceKind":"module"},"body":[{"op":"define","kind":"function","name":"f","modifiers":{"export":true},"params":[{"name":"a","type":"number"},{"name":"b","type":"number"}],"returns":null,"body":[{"op":"return","value":{"kind":"binary","op":"==","left":{"kind":"ref","name":"a"},"right":{"kind":"ref","name":"b"}}}]}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"module","tsTrivia":{"kind":"ts.trivia","gaps":[{"left":null,"right":"/body/0","parts":[{"kind":"ts.comment","form":"doc","text":"/** doc */","owner":"/body/0","ordinal":0},{"kind":"ts.whitespace","text":"\n"}]}],"covered":[]}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{"export":true},"params":[{"name":"a","type":"number"},{"name":"b","type":"number"}],"returns":null,"body":[{"op":"return","value":{"kind":"binary","op":"+","left":{"kind":"ref","name":"a"},"right":{"kind":"ref","name":"b"}}}]}]}},{"version":3,"ir":{"module":{"op":"module","name":"input","sourceKind":"module","tsTrivia":{"kind":"ts.trivia","gaps":[{"left":null,"right":"/body/0","parts":[{"kind":"ts.comment","form":"doc","text":"/** doc */","owner":"/body/0","ordinal":0},{"kind":"ts.whitespace","text":"\n"}]}],"covered":[],"typeSyntax":"function-binders-v1"}},"body":[{"op":"define","kind":"function","name":"f","modifiers":{"export":true},"params":[{"name":"cb","type":{"kind":"ts.function","params":[{"name":"x","type":"number"}],"returns":"boolean"}},{"name":"a","type":"number"}],"returns":null,"body":[{"op":"return","value":{"kind":"binary","op":"and","left":{"kind":"call","callee":{"kind":"ref","name":"cb"},"args":[{"kind":"ref","name":"a"}]},"right":{"kind":"literal","type":"boolean","value":true}}}]}]}}];
test('archived v1/v2 and v3 absent/type-only documents preserve older expression representation and maps',()=>{
 assert.deepEqual(priorDocs.map(d=>d.version),[1,2,3,3]);for(const doc of priorDocs){const text=JSON.stringify(doc),r=importJSON(text);assert.ok(r.ir,JSON.stringify(r.errors));assert.deepEqual(r.ir,doc.ir);assert.equal(r.ir.module.tsTrivia?.exprSyntax,undefined);assert.deepEqual(JSON.parse(serializeIR(r.ir).code),doc);
 const out=convert({from:'json',source:text},{target:'ts',sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));assert.ok(out.files[0].map.length);assert.ok(!out.files[0].map.some(m=>m.path.endsWith('/operator')));if(doc.version===3)assert.ok(out.files[0].map.every(m=>!m.source));assert.match(out.files[0].code,/return \(/);}
 const legacy=roundTrip('export function f(a:number,b:number){return (a+b);}');assert.ok(legacy.ok);assert.deepEqual(legacy.before.ir,priorDocs[0].ir);
});

if(process.env.LIRA_FROZEN_CACHE)test('actual pinned three MonotonousArray expressions and complete isolated class now strictly reprint; whole file still refuses',()=>{
 // LIRA-239: the same historical actual source now passes the full raw AST gate.
 const m=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=m.slices.find(s=>s.id==='vscode-arrays'),f=slice.files.find(f=>f.path.endsWith('/arraysFind.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,f.path));assert.equal(bytes.length,f.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),f.sha256);
 const source=bytes.toString('utf8'),start=3708,isolated=source.slice(start,4851),r=keep(isolated),out=convert({from:'ts',source:isolated,...strict},{target:'ts',sourceMap:true});assert.ok(out.ok);assert.equal(r.before.ir.module.tsTrivia.typeSyntax,'function-binders-v1');assert.equal(r.before.ir.module.tsTrivia.exprSyntax,profile);
 const roots=[[4413,4466,'ts.grouped_binary','this._prevFindLastPredicate(item) && !predicate(item)'],[4786,4793,'ts.grouped_binary','idx + 1'],[4804,4845,'ts.grouped_conditional','idx === -1 ? undefined : this._array[idx]']];
 for(const [a,b,kind,text]of roots){const hits=Object.entries(r.before.spans).filter(([p,v])=>v.start+start===a&&v.end+start===b&&at(r.before.ir,p)?.kind===kind);assert.equal(hits.length,1);const [key,span]=hits[0],node=at(r.before.ir,key);assert.equal(node.text,text);const dest=r.after.spans[key],map=out.files[0].map.find(m=>m.path===key);assert.deepEqual(map.source,{path:key,...span});assert.deepEqual([map.start,map.end],[dest.start,dest.end]);assert.equal(r.code.slice(dest.start,dest.end),text);}
 const original=compileUnit(isolated).file,printed=compileUnit(r.code).file;const follow=(n,p)=>p.split('/').slice(1).reduce((v,i)=>{const c=[];ts.forEachChild(v,x=>{c.push(x);});return c[Number(i)];},n);
 for(const p of ['/0/7/3/0/1/0/1/0/2/0/0','/0/7/3/2/0/2','/0/7/3/3/0'])assert.deepEqual(raw(follow(original,p)),raw(follow(printed,p)));
 const whole=roundTrip(source,undefined,strict);assert.ok(whole.before.ir);assert.ok(whole.ok,JSON.stringify(whole.errors));assert.deepEqual(whole.before.ir,whole.after.ir);assert.deepEqual(whole.before.links,whole.after.links);
});
