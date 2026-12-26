// LIRA-195: bounded direct while comparison, not a general loop grammar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='direct-while-condition-v1',registered=createLira({plugins:[typescript]});
const source='export function count(n:number,tick:(x:number)=>void):number{let i=0;let j=n;let sum=0;while(i<j){tick(i);i=i+1;if(i===2){continue;}if(i===4){break;}sum=sum+i;}return sum;}';
const raw=s=>triviaAstShape(compileUnit(s).file),span=(n,f)=>({start:n.getStart(f),end:n.end}),edit=(s,es)=>{for(const[a,b,x]of [...es].reverse())s=s.slice(0,a)+x+s.slice(b);return s;};
const sites=ir=>ir?.body.flatMap((m,i)=>m.body?.map((v,j)=>v.op==='while'?[i,j,v]:null).filter(Boolean)??[])??[];
function keep(s,flags){
 const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(s),raw(r.code));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));
 assert.deepEqual(sites(r.before.ir).map(([_i,_j,v])=>v.condition.bareWhileCondition===true),flags);assert.equal(r.before.ir.module.tsTrivia.whileConditionSyntax,flags.some(Boolean)?profile:undefined);
 const z=convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true});assert.ok(z.ok,JSON.stringify(z.issues));assert.deepEqual(z,registered.convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true}));const [out,json]=z.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);assert.deepEqual(importJSON(json.code).ir,r.before.ir);
 const a=compileUnit(s),b=compileUnit(out.code);
 function pair(k,x,y){const m=out.map.find(m=>m.path===k);assert.deepEqual(r.before.spans[k],span(x,a.file),k);assert.deepEqual(r.after.spans[k],span(y,b.file),k);assert.deepEqual(m.source,{path:k,...span(x,a.file)});assert.deepEqual([m.start,m.end],[y.getStart(b.file),y.end]);}
 for(const [i,j,v]of sites(r.before.ir)){const n=a.file.statements[i].body.statements[j],g=b.file.statements[i].body.statements[j],q='/body/'+i+'/body/'+j;if(!v.condition.bareWhileCondition)continue;
   assert.equal(v.condition.kind,'ts.grouped_binary');assert.equal(v.condition.operator,'<');assert.equal(v.condition.text,n.expression.getText(a.file));pair(q,n,g);pair(q+'/condition',n.expression,g.expression);pair(q+'/condition/operator',n.expression.operatorToken,g.expression.operatorToken);pair(q+'/condition/left',n.expression.left,g.expression.left);pair(q+'/condition/right',n.expression.right,g.expression.right);
   for(const [side,node]of [['left',n.expression.left],['right',n.expression.right]]){const binder=a.checker.getSymbolAtLocation(node).valueDeclaration;assert.ok(ts.isVariableDeclaration(binder));assert.ok(binder.parent.flags&ts.NodeFlags.Let);const index=n.parent.statements.indexOf(binder.parent.parent);assert.ok(index>=0&&index<j);assert.ok(r.before.links.some(l=>l.at===q+'/condition/'+side&&l.binding==='/body/'+i+'/body/'+index));}
 }
 const c=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(c.ok,JSON.stringify(c.issues));assert.deepEqual(raw(c.files[0].code),raw(s));assert.ok(c.files[0].map.every(m=>!m.source));return r;
}
test('exact independent direct while marker, actual numeric local binding and token/child source maps',()=>{
 const r=keep(source,[true]);assert.equal(r.before.ir.module.tsTrivia.exprSyntax,'authored-groups-v1');
 const only='function f(n:number){let i=0;let j=n;while(i<j){break;}return i;}';assert.equal(keep(only,[true]).before.ir.module.tsTrivia.exprSyntax,undefined);
 for(const gap of ['\n','\r\n\t','\r','\u2028','\u2029'])keep(only.replace('while(i<j)','while'+gap+'('+gap+'i '+gap+'< j'+gap+')'),[true]);
 keep(only.replace('while(i<j)','while((i<j))'),[false]);keep(source.replace('while(i<j)','while((i<j))')+'\n'+only,[false,true]);
 assert.equal(importTypeScript(source).ir.module.tsTrivia,undefined);
});
test('authored repeated condition, zero/multiple iterations, continue/break, capture and throw identity; short-circuit old path',()=>{
 const r=keep(source,[true]);function run(s,fn='count'){const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);const log=[],err={};const results=[exports[fn](0,x=>log.push(x)),exports[fn](1,x=>log.push(x)),exports[fn](10,x=>log.push(x))];assert.throws(()=>exports[fn](10,x=>{if(x===2)throw err;}),e=>e===err);return[results,log];}
 assert.deepEqual(run(source),[[0,1,4],[0,0,1,2,3]]);assert.deepEqual(run(r.code),run(source));
 // Other operators and short-circuit conditions retain their old
 // source-free checked projection/refusal, not the new marker.
 const other='export function short(n:number,tick:(x:number)=>boolean):number{let i=0;let j=n;while(i<j&&tick(i)){i=i+1;}return i;}',p=importTypeScript(other,undefined,strict),z=emit(p.ir,'ts');assert.ok(z.code);assert.equal(p.ir.module.tsTrivia.whileConditionSyntax,undefined);keep(z.code,[false]);const invoke=s=>{const exports={};new Function('exports',ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);const log=[];return[exports.short(0,i=>{log.push(i);return true;}),exports.short(9,i=>{log.push(i);return i<3;}),log];};assert.deepEqual(invoke(other),[0,3,[0,1,2,3]]);assert.deepEqual(invoke(z.code),invoke(other));
});
test('unproved operators, local declaration forms, numeric type, nested or unbraced owner and comments keep earlier lane',()=>{
 const a='function f(n:number){let i=0;let j=n;while(i<j){i=i+1;}return i;}',sources=[a.replace('i<j','i<=j'),a.replace('i<j','i>j'),a.replace('i<j','(i<j)'),a.replace('i<j','i<j&&true'),a.replace('i<j','i<i'),a.replace('i<j','i<n'),a.replace('i<j','i<1'),a.replace('let i','const i'),a.replace('let j','var j'),a.replace('let i=0;let j=n;','let i=0,j=n;'),a.replace('let i=0','let i:string="0"'),a.replace('let i=0','let i=0 as any'),a.replace('let i=0','let i=Number(0)'),a.replace('let j=n','let j=n+1'),a.replace('let j=n','let j=Infinity'),a.replace('let i=0','let i:unknown=0'),a.replace('n:number','n:any'),a.replace('n:number','n?:number'),a.replace('let i=0','let i=0;let i=1'),a.replace('let j=n','let j=other'),a.replace('while(i<j){i=i+1;}','while(i<j)i=i+1;'),a.replace('while(i<j){i=i+1;}','if(n){while(i<j){i=i+1;}}'),a.replace('while(i<j)','while(i /* gap */ <j)'),a.replace('while(i<j)','while(/* before */ i<j)'),a.replace('while(i<j){i=i+1;}','while(i<j){\n// body comment\ni=i+1;\n}'),a.replace('function f','async function f'),a.replace('function f','function* f'),a.replace('function f(n:number)','function f(n:number):number;function f(n:number)'),a.replace('function f','function outer(){function f')+'}',a.replace('function f(n:number)','class C{f(n:number)')+'}',a.replace('let i=0;','')+'\nlet i=0;',a.replace('while(i<j)','while(i<j')];
 for(const s of sources){const p=importTypeScript(s,undefined,strict);assert.equal(p.ir?.module.tsTrivia.whileConditionSyntax,undefined,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);}}
});
test('checked profile, actual direct owner and grouped binary marker cannot be forged',()=>{
 const r=keep(source,[true]),doc=JSON.parse(serializeIR(r.before.ir).code),w=ir=>sites(ir)[0][2],bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);};
 for(const tamper of [ir=>delete ir.module.tsTrivia.whileConditionSyntax,ir=>ir.module.tsTrivia.whileConditionSyntax='bad',ir=>delete w(ir).condition.bareWhileCondition,ir=>w(ir).condition.bareWhileCondition=false,ir=>w(ir).condition.operator='<=',ir=>w(ir).condition.text='(i<j)',ir=>w(ir).condition.left.name='j',ir=>w(ir).condition.right.name='n',ir=>ir.body[0].body[0].name='k',ir=>w(ir).condition={kind:'binary',op:'<',left:{kind:'ref',name:'i'},right:{kind:'ref',name:'j'},bareWhileCondition:true}]){const ir=structuredClone(doc.ir);tamper(ir);bad(ir);}
 const old=keep(source.replace('while(i<j)','while((i<j))'),[false]).before.ir;old.module.tsTrivia.whileConditionSyntax=profile;bad(old);
});
if(process.env.LIRA_FROZEN_CACHE)test('actual pinned two documented direct while roots exact native AST/IR/maps and separate final callback refusal',()=>{
 // LIRA-239: the same historical actual source now passes the full raw AST gate.
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=manifest.slices.find(s=>s.id==='vscode-arrays'),e=slice.files.find(f=>f.path.endsWith('/arraysFind.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,e.path));assert.equal(bytes.length,e.bytes);assert.equal(gitBlobSha(bytes),e.gitBlob);assert.equal(sha256(bytes),e.sha256);
 const full=bytes.toString('utf8'),s1=full.slice(1362,2007),s2=full.slice(2531,3179),strong=s1+'\n'+s2;
 for(const [s,flags,links]of [[strong,[true,true],32],[s1,[true],16],[s2,[true],16],[s1.replace('while (i < j)','while ((i < j))')+'\n'+s2,[false,true],32],[s1+'\n'+s2.replace('while (i < j)','while ((i < j))'),[true,false],32],[strong.replaceAll('while (i < j)','while ((i < j))'),[false,false],32]]){const r=keep(s,flags);assert.equal(r.before.links.length,links);assert.equal(r.before.diagnostics.length,0);}
 const p=importTypeScript(full,undefined,strict);assert.ok(p.ir,JSON.stringify(p.errors));for(const [i,s,e,c,d,op]of [[4,1867,1990,1874,1879,1876],[6,3043,3166,3050,3055,3052]]){const q='/body/'+i+'/body/2';assert.equal(p.ir.body[i].body[2].condition.bareWhileCondition,true);assert.deepEqual(p.spans[q],{start:s,end:e});assert.deepEqual(p.spans[q+'/condition'],{start:c,end:d});assert.deepEqual(p.spans[q+'/condition/operator'],{start:op,end:op+1});}
 const z=emit(p.ir,'ts');assert.ok(z.code,JSON.stringify(z.errors));const q=importTypeScript(z.code,undefined,strict);assert.deepEqual(p.ir,q.ir);assert.equal(q.ir.body.length,14);assert.deepEqual(p.links,q.links);assert.equal(p.links.length,144);assert.deepEqual(fingerprint(p.diagnostics),fingerprint(q.diagnostics));assert.equal(p.diagnostics.length,3);assert.deepEqual(operations(p.ir),operations(q.ir));const aa=raw(full),bb=raw(z.code);assert.deepEqual(aa,bb);assert.equal(p.ir.module.tsTrivia.comparatorArrowSyntax,"direct-comparator-arrow-v1");assert.equal(roundTrip(full,undefined,strict).ok,true);
 for(const adapter of [convert,registered.convert.bind(registered)])for(const target of ['json',['ts','json']]){const z=adapter({from:'ts',source:full,...strict},{target,sourceMap:true});assert.ok(z.ok,JSON.stringify(z.issues));assert.deepEqual(z.files.map(f=>f.target),target==='json'?['json']:['ts','json']);assert.deepEqual(importJSON(z.files.find(f=>f.target==='json').code).ir,p.ir);}
});
