// LIRA-173: only authored fixtures execute. Frozen source is read as data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import ts from 'typescript';
import {parse,convert,roundTrip} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR,emit} from '../../tools/bidirectional/index.mjs';
import {CHECK_MODE,RUNTIME_MODES,compileAuthored,assertRawAstEqual,assertDiagnosticIdentity,assertPhaseDiagnostics,exactNodeAt,assertExactSpan,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const strict={sourceTrivia:'preserve'};
const table=r=>r.ir.module.tsTrivia;
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));
 assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);
 const a=compileAuthored(source,CHECK_MODE),b=compileAuthored(r.code,CHECK_MODE);
 assertRawAstEqual(a,b);assertDiagnosticIdentity(a,b);
 return {r,a,b};
}
function refused(source,comment,message=/internal comment/){
 const r=importTypeScript(source,undefined,strict);assert.equal(r.ir,null,source);
 assert.equal(r.errors.length,1);assert.match(r.errors[0].message,message);assert.equal(source.slice(r.errors[0].start,r.errors[0].end),comment);
}
test('direct block arrow initializer and assignment own exact UTF16 gaps, maps and nested ordered anchors',()=>{
 const s='// top\nexport function outer(x:number){\r\n  let g: (()=>number);\r\n  g=(()=>{\r\n    /* 😀 start */ if(true){/* inner */ return x;} else {/* other */ return 0;}\r\n    // end\r\n  });\r\n  /* after */ return g;\r\n}\nexport const empty=(()=>{/* empty */});\n// eof';
 const {r,a,b}=keep(s);assertPhaseDiagnostics(a,{syntax:[],semantic:[]});assertPhaseDiagnostics(b,{syntax:[],semantic:[]});
 const arrow='/body/0/body/1/value/body',ifPath=arrow+'/0';
 assert.deepEqual(table(r.before).gaps.map(g=>[g.owner??null,g.left,g.right]),[
  [null,null,'/body/0'],[arrow,null,ifPath],[ifPath+'/then',null,ifPath+'/then/0'],[ifPath+'/else',null,ifPath+'/else/0'],[arrow,ifPath,null],['/body/0/body','/body/0/body/1','/body/0/body/2'],['/body/1/init/body',null,null],[null,'/body/1',null]
 ]);
 assert.ok(r.before.links.some(l=>l.name==='x'&&l.capture&&l.binding==='/body/0/params/0'));
 for(const p of ['/body/0/body/1/value','/body/1/init']){
  const span=r.before.spans[p],node=exactNodeAt(a,span,ts.isArrowFunction);assertExactSpan(a,node,span);assert.ok(ts.isBlock(node.body));
  const generatedSpan=r.after.spans[p],after=exactNodeAt(b,generatedSpan,ts.isArrowFunction);assertExactSpan(b,after,generatedSpan);assert.ok(ts.isBlock(after.body));
 }
 assert.deepEqual(table(r.before).covered,[]);
 const result=convert({from:'ts',source:s,...strict},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(result.files.map(f=>f.target),['ts','json']);
 const generated=result.files[0];for(const [i,g]of table(r.before).gaps.entries())for(const [j,piece]of g.parts.entries()){
  const p=`/module/tsTrivia/gaps/${i}/parts/${j}`,m=generated.map.find(m=>m.path===p),span=r.before.spans[p];assert.ok(m,p);
  assert.equal(s.slice(span.start,span.end),piece.text);assert.deepEqual(m.source,{path:p,...span});assert.equal(generated.code.slice(m.start,m.end),piece.text);
 }
 const doc=JSON.parse(result.files[1].code);assert.equal(doc.version,3);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,r.before.ir);
 for(const source of [s,r.code])for(const mode of RUNTIME_MODES){const e=executeAuthored(source,mode);assert.equal(e.outer(17).call({x:4}),17);assert.equal(e.empty(),undefined);}
});
test('adjacent ordinary arrow statements preserve lexical this, actual capture and native diagnostics',()=>{
 const s='export const read=(()=>{const a=1; /* gap */ return this;});';const {r,a}=keep(s);assertPhaseDiagnostics(a,{syntax:[],semantic:[]});
 assert.deepEqual(table(r.before).gaps.map(g=>[g.owner,g.left,g.right]),[['/body/0/init/body','/body/0/init/body/0','/body/0/init/body/1']]);
 assert.ok(r.before.links.some(l=>l.name==='this'&&l.binding==='unresolved'));
 for(const source of [s,r.code])for(const mode of RUNTIME_MODES){const e=executeAuthored(source,mode);assert.equal(e.read.call({notLexical:true}),undefined);}
 const diagnostic='export const bad=(():string=>{/* check */ return 1;});';const d=keep(diagnostic);assert.ok(d.a.semantic.some(x=>x.code===2322));
});
test('unproved arrow expression contexts, documentation and ASI refuse; raw grouping remains distinct',()=>{
 refused('export const f=(()=>{return/*\n*/1;});','/*\n*/');
 refused('export const f=(()=>{/** nested doc */\nreturn 1;});','/** nested doc */',/documentation/);
 refused('function run(f:()=>number){return f();} export const x=run(()=>{/* argument */return 1;});','/* argument */');
 refused('export function f(){let x={g:()=>1}; x.g=(()=>{/* member */return 2;});return x;}','/* member */');
 refused('export const f=(()=>1 /* expression */ + 2);','/* expression */');
 refused('export const f=(()=>{if(true) /* unbraced */ return 1;});','/* unbraced */');
 const ungrouped='export const f=()=>{/* group */return 1;};';
 const r=roundTrip(ungrouped,undefined,strict);assert.ok(r.before.ir);assert.equal(table(r.before).gaps[0].owner,'/body/0/init/body');assert.equal(r.ok,false);assert.equal(r.code,null);assert.match(r.errors[0].message,/change original native AST/);
 refused('export const f=((()=>{/* group */return 1;}));','/* group */');
});
test('new arrow owner paths reject forged non-owners, reordered gaps and smuggled source',()=>{
 const s='export const f=(()=>{/* start */ const x=1; /* next */return x; // tail\n});';const {r}=keep(s),doc=JSON.parse(serializeIR(r.before.ir).code);assert.equal(doc.version,3);
 for(const mutate of [x=>x.module.tsTrivia.gaps[0].owner='/body/0/body',x=>x.module.tsTrivia.gaps[0].owner='/body/0/init/params',x=>x.module.tsTrivia.gaps[0].owner='/body/00/init/body',x=>x.module.tsTrivia.gaps[0].owner='/body/0/init/body/0',x=>x.module.tsTrivia.gaps[0].owner='/body/0/value/body',x=>x.module.tsTrivia.gaps[0].owner='/body/0/init/__proto__/body',x=>x.module.tsTrivia.gaps[0].right='/body/0/init/body/00',x=>x.module.tsTrivia.gaps.reverse(),x=>x.module.tsTrivia.gaps.push(x.module.tsTrivia.gaps[0]),x=>x.module.tsTrivia.gaps[0].parts[0].text='/* */evil();/* */']){
  const bad=structuredClone(doc.ir);mutate(bad);assert.equal(emit(bad,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify({...doc,ir:bad})).ir,null,String(mutate));assert.equal(serializeIR(bad).code,null,String(mutate));
 }
 for(const version of [1,2,4])assert.equal(importJSON(JSON.stringify({...doc,version})).ir,null);
});
if(process.env.LIRA_FROZEN_CACHE)test('actual pinned shuffle arrow comment retains exact range and owner without raw AST overclaim',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url)));const slice=manifest.slices.find(s=>s.id==='vscode-arrays'),f=slice.files.find(f=>f.path.endsWith('/arrays.ts'));const bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,f.path));assert.equal(bytes.length,f.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),f.sha256);
 const source=bytes.toString('utf8'),start=14720,end=15379,isolated=source.slice(start,end),single=importTypeScript(isolated,undefined,strict);assert.ok(single.ir,JSON.stringify(single.errors));
 const exact=Object.entries(single.spans).filter(([p,r])=>r.start+start===15079&&r.end+start===15146);assert.equal(exact.length,1);const [p]=exact[0],g=table(single).gaps[Number(p.split('/')[4])];assert.equal(g.owner,'/body/0/body/1/then/1/value/body');assert.equal(at(single.ir,p).text,source.slice(15079,15146));assert.equal(roundTrip(isolated,undefined,strict).ok,false);
 const r=parse({from:'ts',source,...strict});assert.ok(r.ok,JSON.stringify(r.issues));const gi=r.ir.module.tsTrivia.gaps.findIndex(g=>g.owner==='/body/62/members/1/params');assert.ok(gi>=0);assert.deepEqual(r.spans[`/module/tsTrivia/gaps/${gi}/parts/1`],{start:23277,end:23369});assert.equal(r.ir.module.tsTrivia.gaps[gi].parts[1].owner,'/body/62/members/1/params/0');const full=roundTrip(source,undefined,strict);assert.equal(full.ok,false);assert.match(full.errors[0].message,/structural candidate/);
});
