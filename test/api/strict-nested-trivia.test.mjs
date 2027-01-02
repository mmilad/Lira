import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {parse,convert,compile,resolveProject,roundTrip} from '@mmilad/lira/typescript';
import {importTypeScript,importJSON,serializeIR,emit,operations} from '../../tools/bidirectional/index.mts';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mts';
import {measureProject} from '../../tools/ts_project_gate.mjs';
import {ts} from '../../tools/bidirectional/platform.mts';

const strict={sourceTrivia:'preserve'};
const table=r=>r.ir.module.tsTrivia,at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const text=(s,r,p)=>s.slice(r.spans[p].start,r.spans[p].end);
function keep(s){
 const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));
 assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);
 assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));
 assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));
 return r;
}
function runtime(s,expression){const out=ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;return new Function('exports',out+'\nreturn '+expression+';')({});}
function refused(s,fragment,message=/internal comment/){const r=importTypeScript(s,undefined,strict);assert.equal(r.ir,null,s);assert.equal(r.errors.length,1);const e=r.errors[0];assert.match(e.message,message);assert.equal(s.slice(e.start,e.end),fragment);return e;}

test('nested ordinary gaps use exact explicit statement-list owners, ordering, UTF16 and generated source maps',()=>{
 const s='// top\nexport function f(x:boolean){\r\n  // leading 🚀\r\n  if(x){ /* yes */ return 1; // trailing\n } else { /* no */ return 2; }\r\n  /* end */\r\n}\n// eof';
 const r=keep(s),t=table(r.before),base='/body/0/body',branch=base+'/0';
 assert.deepEqual(t.gaps.map(g=>[g.owner??null,g.left,g.right]),[
  [null,null,'/body/0'],[base,null,base+'/0'],
  [branch+'/then',null,branch+'/then/0'],
  [branch+'/then',branch+'/then/0',null],
  [branch+'/else',null,branch+'/else/0'],
  [base,base+'/0',null],[null,'/body/0',null]
 ]);
 assert.deepEqual(t.gaps.flatMap(g=>g.parts.filter(p=>p.kind==='ts.comment').map(p=>p.text)),['// top','// leading 🚀','/* yes */','// trailing','/* no */','/* end */','// eof']);
 assert.deepEqual(t.covered,[]);assert.ok(!operations(r.before.ir).some(e=>e.at.startsWith('/module/tsTrivia')));
 assert.equal(runtime(s,'f(true)'),1);assert.equal(runtime(r.code,'f(false)'),2);
 const result=convert({from:'ts',source:s,...strict},{target:['ts','json','lira','py'],sourceMap:true});
 assert.deepEqual(result.files.map(f=>f.target),['ts','json']);const generated=result.files[0];
 for(const [i,g]of t.gaps.entries())for(const [j,piece]of g.parts.entries()){
  const p=`/module/tsTrivia/gaps/${i}/parts/${j}`,map=generated.map.find(m=>m.path===p);assert.ok(map,p);
  assert.equal(text(s,r.before,p),piece.text);assert.deepEqual(map.source,{path:p,...r.before.spans[p]});assert.equal(generated.code.slice(map.start,map.end),piece.text);
 }
 const doc=JSON.parse(result.files[1].code);assert.equal(doc.version,3);assert.deepEqual(doc.ir,r.before.ir);
 const json=convert({from:'json',source:JSON.stringify(doc)},{target:'ts',sourceMap:true});assert.ok(json.ok);assert.ok(json.files[0].map.some(m=>m.path.includes('tsTrivia')));assert.ok(json.files[0].map.every(m=>!m.source));
 assert.deepEqual(importJSON(JSON.stringify(doc)).ir,doc.ir);assert.ok(compile(doc.ir,{target:'ts'}).ok);
 for(const target of ['lira','py'])assert.ok(result.issues.some(i=>i.target===target&&i.keyword==='ts.source_trivia'&&i.blocking));
});
test('explicit empty blocks, within-block adjacent statements and ordinary loop bodies preserve actual runtime',()=>{
 for(const [s,call,value]of [
  ['export function f(){/* empty */}','f()',undefined],
  ['export function f(){if(true){/* a */}else{/* b */}}','f()',undefined],
  ['export function f(){const x=1; /* gap */ return x;}','f()',1],
  ['export function f(flag:boolean){while(flag){\n// loop\nbreak;\n}return 2;}','f(true)',2],
  ['export function f(xs:number[]){for(const x of xs){/* each */ return x;}return 0;}','f([3])',3],
  ['export function f(){for(let i=0;true;i+=1){/* c style */ break;}return 1;}','f()',1],
  ['export function f(xs:number[][]){for(const [x] of xs){/* destructured */ return x;}return 0;}','f([[4]])',4],
 ]){
  const r=keep(s);assert.ok(table(r.before).gaps.every(g=>g.owner));
  assert.equal(runtime(s,call),value);assert.equal(runtime(r.code,call),value);
 }
 const e=keep('export function f(){/* empty */}');assert.deepEqual(table(e.before).gaps.map(g=>[g.owner,g.left,g.right]),[['/body/0/body',null,null]]);
 const adjacent=keep('export function f(){const x=1; /* gap */ return x;}');assert.deepEqual(table(adjacent.before).gaps.map(g=>[g.left,g.right]),[['/body/0/body/0','/body/0/body/1']]);
});
test('ordinary nested gaps retain genuine captures and distinguish comment-looking literal/template/regex text',()=>{
 const capture='export function outer(x:number){function f(){/* retained */ return x;} /* gap */ return f;}';
 const c=keep(capture);assert.ok(c.before.links.some(l=>l.name==='x'&&l.capture&&l.binding==='/body/0/params/0'));
 assert.equal(runtime(capture,'outer(17)()'),17);assert.equal(runtime(c.code,'outer(17)()'),17);
 assert.equal(table(c.before).covered.length,1);assert.equal(c.code.match(/\/\* retained \*\//g).length,1);assert.equal(c.code.match(/\/\* gap \*\//g).length,1);
 const literals='export function f(){const a="/* literal */"; /* gap */ const b=`// template ${1}`; const r=(/a\\/\\/b/); // last\n return a;}';
 const r=keep(literals);assert.deepEqual(table(r.before).gaps.flatMap(g=>g.parts.filter(p=>p.kind==='ts.comment').map(p=>p.text)),['/* gap */','// last']);assert.equal(runtime(r.code,'f()'),'/* literal */');
 const normalized='export function outer(x:number){const f=()=>x; /* gap */ return f;}';assert.ok(parse({from:'ts',source:normalized,...strict}).ok);assert.equal(roundTrip(normalized,undefined,strict).ok,false);
});
test('unsafe nested ASI, unbraced branches, internal expressions, methods and attached docs remain explicit refusals',()=>{
 refused('export function f(x:number){return/*\n*/x;}','/*\n*/');
 refused('export function f(){if(true) /* unbraced */ return 1;}','/* unbraced */');
 const elseIf='export function f(x:boolean){if(x) return 1; else if(x){/* else-if gap */ return 2;}return 3;}';
 const nested=roundTrip(elseIf,undefined,strict);assert.ok(nested.before.ir);assert.equal(table(nested.before).gaps[0].owner,'/body/0/body/0/else/0/then');assert.equal(nested.ok,false);assert.match(nested.errors[0].message,/original native AST/);
 refused('function f(){return 1 /* operand */ + 2;}','/* operand */');
 refused('export function f(){const b=`text ${1 /* substitution */ + 2}`; return b;}','/* substitution */');
 refused('class C{get m(){/* unknown owner */ return 1;}}','/* unknown owner */');
 refused('function f(){/** nested documentation */\nconst x=1;return x;}','/** nested documentation */',/documentation/);
 refused('function f(){return 1;} //# sourceMappingURL=foo.map','//# sourceMappingURL=foo.map',/source map comment/);
 // Actual governed directives remain exact outer retained text; no duplicate.
 const protectedSource='export function f(){\n/* @ts-expect-error */\n// ordinary\nreturn missing;\n}';
 // Directive semantics can prevent ordinary structured coverage; it must
 // never be moved as a nested gap.
 const p=keep(protectedSource);assert.equal(p.before.ir.body[0].op,'opaque');assert.deepEqual(table(p.before).gaps,[]);assert.equal(table(p.before).covered.length,1);assert.equal(p.code.match(/@ts-expect-error/g).length,1);assert.equal(p.code.split("// ordinary").length-1,1);
});
test('manual nested gap anchors, owner paths, ordering and smuggled source fail closed',()=>{
 const s='// top\nexport function f(){const x=1; /* between */ return x; // tail\n}\n// eof',r=keep(s),doc=JSON.parse(serializeIR(r.before.ir).code),i=1;
 assert.equal(doc.ir.module.tsTrivia.gaps[i].owner,'/body/0/body');
 const mutations=[
  x=>delete x.module.tsTrivia.gaps[i].owner,
  x=>x.module.tsTrivia.gaps[i].owner='/body/00/body',
  x=>x.module.tsTrivia.gaps[i].owner='/body/0/__proto__',
  x=>x.module.tsTrivia.gaps[i].owner='/body/0/body/0/body',
  x=>x.module.tsTrivia.gaps[i].owner='/body/0/body/1',
  x=>x.module.tsTrivia.gaps[i].left='/body/0/body/00',
  x=>x.module.tsTrivia.gaps[i].right='/body/0/body/0',
  x=>x.module.tsTrivia.gaps[i].right='/body/0/body/2',
  x=>x.module.tsTrivia.gaps[i].right='/body/0',
  x=>x.module.tsTrivia.gaps[i].extra=true,
  x=>x.module.tsTrivia.gaps.reverse(),
  x=>x.module.tsTrivia.gaps.push(x.module.tsTrivia.gaps[i]),
  x=>x.module.tsTrivia.gaps[i].parts[1].text='/* */evil();/* */',
  x=>x.module.tsTrivia.gaps[i].parts[0].text='evil();',
  x=>{const p=x.module.tsTrivia.gaps[i].parts[1];p.form='doc';p.text='/** doc */';p.owner=x.module.tsTrivia.gaps[i].right;p.ordinal=0;},
  x=>{const p=x.module.tsTrivia.gaps[i].parts[1];p.form='line';p.text='// @ts-ignore';x.module.tsTrivia.gaps[i].parts[2].text='\n';},
  x=>{const p=x.module.tsTrivia.gaps[i].parts[1];p.form='line';p.text='//# sourceMappingURL=evil.map';x.module.tsTrivia.gaps[i].parts[2].text='\n';},
  x=>x.module.tsTrivia.gaps[2].parts.pop(),
 ];
 for(const mutate of mutations){const bad=structuredClone(doc.ir);mutate(bad);assert.equal(emit(bad,'ts').code,null,String(mutate));assert.equal(importJSON(JSON.stringify({...doc,ir:bad})).ir,null,String(mutate));assert.equal(serializeIR(bad).code,null,String(mutate));}
 for(const version of [1,2,4])assert.equal(importJSON(JSON.stringify({...doc,version})).ir,null);
 // A previously non-block branch is not a compiler Block and cannot be
 // guessed from an original source conversion; checked source still refuses.
 const legacy=importTypeScript('function f(){if(true)return 1;}').ir;assert.ok(legacy);
});
test('nested comments preserve supplied-map compiler diagnostics and captured binding evidence',()=>{
 const files={'dep.ts':'export const n:number=1;','use.ts':'import {n} from "./dep.js"; export function f():number{ /* nested */ return n; }','bad.ts':'import {n} from "./dep.js"; export function f():string{ /* nested */ return n; }'};
 const generated=Object.fromEntries(Object.entries(files).map(([name,s])=>[name,keep(s).code]));
 assert.deepEqual(resolveProject({files}).links,resolveProject({files:generated}).links);
 assert.deepEqual(resolveProject({files}).edges,resolveProject({files:generated}).edges);
 const old=measureProject(files,{compiler:{packageType:'module'}}),now=measureProject(generated,{compiler:{packageType:'module'}});
 assert.equal(old.graphRoundTrip.status,'equal');assert.equal(now.graphRoundTrip.status,'equal');
 const raw=r=>r.diagnostics.original.diagnostics.map(d=>[d.file,d.code,d.message,d.text]);
 assert.deepEqual(raw(old),raw(now));assert.ok(old.diagnostics.original.diagnostics.some(d=>d.code===2322));
 assert.ok(now.nativeEvidence.bindings.every(b=>b.status==='verified'));
});

if(process.env.LIRA_FROZEN_CACHE)test('actual pinned statement comments cross previous refusal boundaries without broadening unsupported syntax',()=>{
 // LIRA-240: the unchanged genuine Ky predicate now passes the full raw AST gate.
 // LIRA-239: the same historical actual source now passes the full raw AST gate.
 // LIRA-238: the same historical source/masks now pass the full raw AST gate.
 const m=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url)));
 const wanted={'src/utils/common.ts':{root:[2910,3178],comment:[2957,3083],owner:'/body/0/body',fullHead:true},'src/vs/base/common/arrays.ts':{root:[6166,7499],comment:[7158,7166],owner:'/body/0/body/4/body/5/then',fullDoc:true},'src/vs/base/common/arraysFind.ts':{structuredDoc:true}};
 let parsed=0,passed=0,total=0;
 for(const slice of m.slices)for(const f of slice.files){
  const b=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,f.path));assert.equal(b.length,f.bytes);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),f.sha256);
  const s=b.toString('utf8'),p=parse({from:'ts',source:s,...strict}),r=roundTrip(s,undefined,strict);total++;parsed+=p.ok;passed+=r.ok;
  if(f.path==='source/utils/is.ts'){assert.ok(p.ok);assert.ok(r.ok,JSON.stringify(r.errors));assert.equal(p.ir.module.tsTrivia.objectPredicateArrowSyntax,'direct-object-predicate-arrow-v1');assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));}
  if(f.path==='source/utils/merge.ts'){assert.ok(p.ok);assert.ok(r.ok,JSON.stringify(r.errors));assert.equal(p.ir.module.tsTrivia.elseChildSyntax,'direct-else-child-v1');assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));assert.equal(p.ir.module.tsTrivia.objectRecordArrowSyntax,'direct-object-record-arrow-v1');const output=emit(p.ir,'ts');assert.ok(output.code,JSON.stringify(output.errors));const a=compileUnit(s).file,b=compileUnit(output.code).file;assert.deepEqual(triviaAstShape(a.statements[6]),triviaAstShape(b.statements[6]));assert.equal(p.ir.module.tsTrivia.genericConditionalReturnSyntax,'direct-generic-conditional-return-v1');assert.deepEqual(triviaAstShape(a.statements[5]),triviaAstShape(b.statements[5]));assert.equal(p.ir.module.tsTrivia.restValidatorArrowSyntax,'direct-rest-validator-arrow-v1');assert.deepEqual(triviaAstShape(a.statements[3]),triviaAstShape(b.statements[3]));assert.deepEqual(a.statements.map((n,i)=>JSON.stringify(triviaAstShape(n))===JSON.stringify(triviaAstShape(b.statements[i]))?null:i).filter(n=>n!==null),[]);}
  const w=wanted[f.path];if(!w)continue;
  if(w.structuredDoc){assert.equal(p.ok,true);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);continue;}
  if(w.fullDoc){assert.ok(p.ok,JSON.stringify(p.issues));const gi=p.ir.module.tsTrivia.gaps.findIndex(g=>g.owner==='/body/62/members/1/params');assert.ok(gi>=0);assert.deepEqual(p.spans[`/module/tsTrivia/gaps/${gi}/parts/1`],{start:23277,end:23369});assert.equal(p.ir.module.tsTrivia.gaps[gi].parts[1].owner,'/body/62/members/1/params/0');assert.equal(r.ok,false);assert.match(r.errors[0].message,/structural candidate/);}else if(w.fullHead){assert.ok(p.ok,JSON.stringify(p.issues));assert.equal(p.ir.module.tsTrivia.overloadBareCallHeadSyntax,'direct-overload-bare-call-head-v1');const h=p.ir.module.tsTrivia.bareCallHeads[0];assert.equal(h.owner,'/body/20/body/3');assert.equal(h.statement,'/body/20/body/3/then/0');assert.deepEqual(p.spans['/module/tsTrivia/bareCallHeads/0'],{start:5492,end:5655});assert.deepEqual(p.spans['/module/tsTrivia/bareCallHeads/0/parts/1'],{start:5495,end:5575});assert.deepEqual(p.spans['/module/tsTrivia/bareCallHeads/0/parts/3'],{start:5578,end:5652});assert.equal(h.parts[1].text,s.slice(5495,5575));assert.equal(h.parts[3].text,s.slice(5578,5652));assert.deepEqual([h.parts[1].text,h.parts[3].text],["// See #590, don't recurse into non-enumerable / Symbol properties when freezing","// So use Object.entries (only string-like, enumerables) instead of each()"]);assert.equal(p.ir.module.tsTrivia.elseIfSyntax,'direct-else-if-v1');assert.equal(p.ir.body[13].body[1].directElseIf,true);assert.deepEqual(p.spans['/body/13/body/1/else/0/condition'],{start:2814,end:2832});assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);}else{assert.equal(p.ok,false);assert.deepEqual([p.issues[0].start,p.issues[0].end],w.next);}
  if(!w.root)continue;
  const [a,z]=w.root,source=s.slice(a,z),single=importTypeScript(source,undefined,strict);assert.ok(single.ir,JSON.stringify(single.errors));
  const exact=Object.entries(single.spans).filter(([path,range])=>range.start+a===w.comment[0]&&range.end+a===w.comment[1]);assert.equal(exact.length,1);
  const [p0]=exact[0],gapIndex=Number(p0.split('/')[4]);const gap=table(single).gaps[gapIndex];
  assert.equal(gap.owner,w.owner);assert.equal(at(single.ir,p0).text,s.slice(...w.comment));
  // The bounded Immer function now strictly reprints; the VS Code arrow
  // grouping outside this lane still refuses. Whole-file gates remain.
  const isolated=roundTrip(source,undefined,strict);
  if(f.path==="src/utils/common.ts"){assert.ok(isolated.ok,JSON.stringify(isolated.errors));assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(isolated.code).file));assert.deepEqual(isolated.before.links,isolated.after.links);assert.deepEqual(fingerprint(isolated.before.diagnostics),fingerprint(isolated.after.diagnostics));}
  else{assert.equal(isolated.ok,false);assert.match(isolated.errors[0].message,/Native trivia structural candidate would change the IR/);}
 }
 assert.deepEqual([total,parsed,passed],[6,6,5]);
});
