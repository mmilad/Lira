// LIRA-229: exact ordinary block comment in a scalar compiler condition
// suffix, not an ordinary statement-list gap or general expression trivia.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape,collectSourceTrivia,insertSourceTrivia} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {compilerComments,compilerDocAttachments,sourceDirectives} from '../../tools/bidirectional/ts-source-trivia.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='direct-overload-condition-suffix-v1',assignment='direct-overload-member-chain-v1',registered=createLira({plugins:[typescript]}),suffixPath='/module/tsTrivia/conditionSuffixes/0';
const source='function token(){return 1;}\r\nfunction f(x:any):any;function f(x:any){if(x.a===0 \t/* 🧪 suffix */  ){x.a=x.b=token as any;}return x;}';
const plain=source.replace(' \t/* 🧪 suffix */  ','');
function keep(s){const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));return r;}
function site(unit,i,j){
 const {file,checker}=unit,fn=file.statements[i],iff=fn.body.statements[j],tokens=iff.getChildren(file),close=tokens[3],root=iff.thenStatement.statements[0].expression,range={start:iff.expression.end,end:close.getStart(file)};
 assert.ok(ts.isFunctionDeclaration(fn)&&fn.body&&ts.isIfStatement(iff)&&!iff.elseStatement&&tokens.length===5&&tokens[2]===iff.expression&&close.kind===ts.SyntaxKind.CloseParenToken&&ts.isBlock(iff.thenStatement)&&iff.thenStatement.statements.length===1&&ts.isBinaryExpression(root));
 const comments=compilerComments(file).filter(c=>range.start<=c.pos&&c.end<=range.end);assert.equal(comments.length,1);const comment=comments[0];assert.equal(comment.kind,ts.SyntaxKind.MultiLineCommentTrivia);assert.ok(!compilerDocAttachments(file).some(d=>d.start===comment.pos&&d.end===comment.end));assert.ok(!sourceDirectives(file).some(d=>d.start<comment.end&&comment.pos<d.end));assert.equal(checker.getSymbolAtLocation(root.left.expression).declarations[0],fn.parameters[0]);return {file,fn,iff,close,root,range,comment};
}
function maps(s,r,i,j){
 const out=convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const [file,json]=out.files,doc=JSON.parse(json.code),a=site(compileUnit(s),i,j),b=site(compileUnit(file.code),i,j),owner='/body/'+i+'/body/'+j,condition=owner+'/condition',suffix=doc.ir.module.tsTrivia.conditionSuffixes[0];
 assert.equal(doc.version,3);assert.equal(doc.ir.module.tsTrivia.overloadConditionSuffixSyntax,profile);assert.equal(doc.ir.module.tsTrivia.overloadAssignmentSyntax,assignment);assert.deepEqual(suffix.owner,owner);assert.deepEqual(suffix.condition,condition);assert.equal(suffix.parts.map(p=>p.text).join(''),s.slice(a.range.start,a.range.end));
 const pair=(k,x,y)=>{const entry=file.map.find(m=>m.path===k);assert.deepEqual(r.before.spans[k],x,k);assert.deepEqual(r.after.spans[k],y,k);assert.deepEqual(entry.source,{path:k,...x},k);assert.deepEqual([entry.start,entry.end],[y.start,y.end]);};
 pair(suffixPath,a.range,b.range);let offset=0;for(const [k,p]of suffix.parts.entries()){pair(suffixPath+'/parts/'+k,{start:a.range.start+offset,end:a.range.start+offset+p.text.length},{start:b.range.start+offset,end:b.range.start+offset+p.text.length});offset+=p.text.length;}
 pair(condition,{start:a.iff.expression.getStart(a.file),end:a.iff.expression.end},{start:b.iff.expression.getStart(b.file),end:b.iff.expression.end});
 assert.equal(s.slice(a.comment.pos,a.comment.end),file.code.slice(b.comment.pos,b.comment.end));assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok,JSON.stringify(compiled.issues));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(a.file));assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(registered.convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true}),out);
 return {a,doc};
}
test('exact scalar overload condition suffix preserves actual compiler delimiter gap and UTF16 source/generated maps',()=>{
 const r=keep(source);maps(source,r,2,0);const suffix=r.before.ir.module.tsTrivia.conditionSuffixes[0];assert.deepEqual(suffix.parts,[{kind:'ts.whitespace',text:' \t'},{kind:'ts.comment',form:'block',text:'/* 🧪 suffix */'},{kind:'ts.whitespace',text:'  '}]);const without=structuredClone(r.before.ir);delete without.module.tsTrivia.overloadConditionSuffixSyntax;delete without.module.tsTrivia.conditionSuffixes;assert.deepEqual(without,keep(plain).before.ir);
 for(const gap of ['/*ordinary*/',' /* ordinary */','/* 🧪 */\t','\t/*x*/ ']){const s=source.replace(' \t/* 🧪 suffix */  ',gap),r=keep(s);maps(s,r,2,0);}
 const multi=keep(source.replace('return x;}','if(x.a===0 /* second */){x.a=x.b=token as any;}return x;}'));const entries=multi.before.ir.module.tsTrivia.conditionSuffixes;assert.deepEqual(entries.map(e=>e.owner),['/body/2/body/0','/body/2/body/1']);const reordered=structuredClone(multi.before.ir);reordered.module.tsTrivia.conditionSuffixes.reverse();assert.equal(serializeIR(reordered).code,null);
 const blocked=convert({from:'ts',source,...strict},{target:['lira','py']});assert.equal(blocked.ok,false);assert.deepEqual(blocked.files,[]);
});
test('authored suffix leaves diagnostic identity, right-to-left setter order, receiver and original thrown object unchanged',()=>{
 const r=keep(source),run=(s,throwAt)=>new Function(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nconst log=[],err={},x={get a(){log.push("guard");return 0;},set a(v){log.push(["a",v===token,this===x]);},set b(v){log.push(["b",v===token,this===x]);if('+JSON.stringify(throwAt)+')throw err;}};let same=false;try{same=f(x)===x}catch(e){same=e===err}return [same,log];')();
 for(const throwAt of [false,true]){const want=[true,['guard',['b',true,true],...(!throwAt?[['a',true,true]]:[])]];assert.deepEqual(run(source,throwAt),want);assert.deepEqual(run(r.code,throwAt),want);}
 const diagnostic=keep(source.replace('return 1','return missing'));assert.ok(diagnostic.before.diagnostics.some(d=>d.code===2304));
});
test('unproved suffix contexts, protected opaque routes and annotations retain old marker-free success/refusal',()=>{
 const suffix=' \t/* 🧪 suffix */  ',sources=[
 ...['/* first */ /* second */','/* multi\nline */','/* multi\rline */','/* multi\u2028line */','/* multi\u2029line */','\n/* next line */','/* comment */\n','// line\n','/** documentation */','/*! license */','/* @ts-ignore */','/* @ts-expect-error */','/* @ts-check */','/*#__PURE__*/','/*@__NO_SIDE_EFFECTS__*/','/*# sourceMappingURL=foo */','/*@sourceURL=foo*/','/*eslint-disable*/','/* istanbul ignore next */','/* @vite-ignore */','/* webpackIgnore: true */','/* @jsx h */','/* v8 ignore next */','/* deno-lint-ignore */','/* tslint:disable */'].map(g=>source.replace(suffix,g)),
 source.replace('x.a===0'+suffix,'/*prefix*/x.a===0'),
 source.replace('x.a===0'+suffix,'x.a/*operand*/===0'),
 source.replace(suffix+')',')/*after*/'),
 source.replace('x.a===0','x.a'),
 source.replace('x.a=x.b=token as any','x.a=token as any'),
 source.replace('x.a=x.b=token as any','x.a=(x.b=token as any)'),
 source.replace('x.a=x.b=token as any','x.a=y.b=token as any'),
 source.replace('x.a=x.b=token as any','x.a=x.b=missing as any'),
 source.replace('function f(x:any):any;',''),
 source.replace('if(x.a===0'+suffix+'){x.a=x.b=token as any;}','if(x.a===0'+suffix+')x.a=x.b=token as any;'),
 source.replace('if(x.a===0'+suffix+'){x.a=x.b=token as any;}','if(x.a===0'+suffix+'){x.a=x.b=token as any;}else return x;'),
 source.replace('x.a=x.b=token as any;','x.a=x.b=token as any; /* inside */')];
 for(const s of sources){const p=importTypeScript(s,undefined,strict);assert.equal(p.ir?.module.tsTrivia.overloadConditionSuffixSyntax,undefined,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);const json=a.files.find(f=>f.target==='json');if(json)assert.deepEqual(importJSON(json.code).ir,p.ir,s);}}
});
test('scalar suffix profile, parts, actual mapped compiler condition and owner cannot be forged',()=>{
 const r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);},table=ir=>ir.module.tsTrivia,suffix=ir=>table(ir).conditionSuffixes[0];
 for(const mutate of [ir=>delete table(ir).overloadConditionSuffixSyntax,ir=>delete table(ir).overloadAssignmentSyntax,ir=>delete table(ir).overloadConditionSyntax,ir=>delete table(ir).conditionSuffixes,ir=>table(ir).conditionSuffixes=[],ir=>table(ir).overloadConditionSuffixSyntax='unknown-profile',ir=>suffix(ir).owner='/body/2/body/1',ir=>suffix(ir).condition='/body/2/body/0/condition/0',ir=>table(ir).conditionSuffixes.push(structuredClone(suffix(ir))),ir=>suffix(ir).parts[1].text='/* @ts-ignore */',ir=>suffix(ir).parts[1].text='/*#__PURE__*/',ir=>suffix(ir).parts[1].text='/*eslint-disable*/',ir=>suffix(ir).parts[1].text='/*x\ny*/',ir=>suffix(ir).parts[1].text='/**x*/',ir=>suffix(ir).parts[1].form='line',ir=>suffix(ir).parts[0].text='\n',ir=>suffix(ir).parts=[{kind:'ts.whitespace',text:' '}],ir=>suffix(ir).parts.push({kind:'ts.comment',form:'block',text:'/* second */'}),ir=>delete ir.body[2].body[0].then[0].value.bareAssignmentRhs]){const ir=structuredClone(doc.ir);mutate(ir);bad(ir);}
 const unit=compileUnit(source),without=structuredClone(r.before.ir);delete without.module.tsTrivia;
 for(const p of ['/body/2','/body/1','/body/2/body/0','/body/2/body/0/condition','/body/2/body/0/then/0','/body/2/body/0/then/0/target','/body/2/body/0/then/0/value','/body/2/body/0/then/0/value/right/annotation/type']){
   const spans={...r.before.spans};delete spans[p];assert.throws(()=>collectSourceTrivia(unit.file,without,spans,undefined,undefined,undefined,assignment,undefined,true),/proven statement gap/,p);
 }
 const baseline=keep(plain),base=structuredClone(baseline.after.ir);delete base.module.tsTrivia;const spans={...baseline.after.spans};delete spans['/body/2/body/0/condition'];assert.throws(()=>insertSourceTrivia(compileUnit(baseline.code).file,base,spans,doc.ir.module.tsTrivia),/proven empty compiler delimiter gap/);
 // A well-formed ordinary comment edit is allowed in a checked JSON document,
 // but it has no original source provenance claim.
 const edited=structuredClone(doc.ir);suffix(edited).parts[1].text='/* edited ordinary */';const replay=importJSON(JSON.stringify({version:3,ir:edited}));assert.deepEqual(replay.ir,edited);
});
if(process.env.LIRA_FROZEN_CACHE)test('actual pinned Immer original suffix in strongest bounded braced-call shell exact; full original read retains exact later head comments and wider output refusal',()=>{
 // LIRA-238: the same historical source/masks now pass the full raw AST gate.
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=manifest.slices.find(s=>s.id==='immer-common'),e=slice.files.find(f=>f.path.endsWith('/common.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,e.path));assert.equal(bytes.length,e.bytes);assert.equal(gitBlobSha(bytes),e.gitBlob);assert.equal(sha256(bytes),e.sha256);
 const full=bytes.toString('utf8'),unit=compileUnit(full),actual=site(unit,20,1);assert.deepEqual([actual.iff.getStart(unit.file),actual.iff.end,actual.iff.expression.getStart(unit.file),actual.iff.expression.end,actual.close.getStart(unit.file),actual.close.end,actual.comment.pos,actual.comment.end],[5332,5461,5336,5356,5373,5374,5357,5373]);assert.equal(full.slice(actual.range.start,actual.range.end),' /* Map or Set */');
 const shell=full.slice(5146,5262)+'\n'+full.slice(5264,5330)+'\n'+full.slice(5332,5461)+'\n'+full.slice(5463,5481)+'\nif (deep) {\n'+full.slice(5655,5721)+'\n}\n'+full.slice(5723,5735)+'\n'+full.slice(5737,5787),r=keep(shell);maps(shell,r,1,1);assert.equal(r.before.links.length,23);assert.equal(fingerprint(r.before.diagnostics).length,5);assert.equal(r.before.ir.body[1].body[0].unbracedThen,true);assert.equal(r.before.ir.body[1].body[1].then[0].value.bareAssignmentRhs,true);assert.equal(r.before.ir.body[1].body[3].then[0].value.args[0].bareArrowArgument,true);
 const masked=keep(shell.replace(' /* Map or Set */','')),without=structuredClone(r.before.ir);delete without.module.tsTrivia.overloadConditionSuffixSyntax;delete without.module.tsTrivia.conditionSuffixes;assert.deepEqual(without,masked.before.ir);
 const unmodified=importTypeScript(full,undefined,strict);assert.ok(unmodified.ir,JSON.stringify(unmodified.errors));assert.equal(unmodified.ir.module.tsTrivia.overloadBareCallHeadSyntax,'direct-overload-bare-call-head-v1');assert.equal(unmodified.ir.module.tsTrivia.elseIfSyntax,'direct-else-if-v1');assert.equal(unmodified.ir.body[13].body[1].directElseIf,true);assert.deepEqual(unmodified.spans['/body/13/body/1/else/0/condition'],{start:2814,end:2832});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].owner,'/body/20/body/3');assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].statement,'/body/20/body/3/then/0');assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0'],{start:5492,end:5655});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/1'],{start:5495,end:5575});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/3'],{start:5578,end:5652});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[1].text,full.slice(5495,5575));assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[3].text,full.slice(5578,5652));const fullFailureunmodified=roundTrip(full,undefined,strict);assert.ok(fullFailureunmodified.ok,JSON.stringify(fullFailureunmodified.errors));assert.deepEqual(fullFailureunmodified.before.ir,fullFailureunmodified.after.ir);assert.deepEqual(fullFailureunmodified.before.links,fullFailureunmodified.after.links);let laterMasked=full;for(const [a,b]of [[5495,5575],[5578,5652]])laterMasked=laterMasked.slice(0,a)+laterMasked.slice(a,b).replace(/[^\r\n]/g,' ')+laterMasked.slice(b);const p=importTypeScript(laterMasked,undefined,strict);assert.ok(p.ir,JSON.stringify(p.errors));assert.deepEqual(p.spans[suffixPath],{start:5356,end:5373});assert.equal(p.ir.module.tsTrivia.conditionSuffixes[0].owner,'/body/20/body/1');assert.equal(p.ir.body[20].body[3].unbracedThen,true);assert.equal(p.ir.module.tsTrivia.overloadBareCallSyntax,'direct-overload-unbraced-arrow-call-v1');assert.equal(p.ir.body[20].body[3].then[0].value.args[0].bareArrowArgument,true);assert.equal(roundTrip(laterMasked,undefined,strict).ok,true);
});
