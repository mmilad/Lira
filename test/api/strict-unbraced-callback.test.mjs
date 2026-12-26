// LIRA-230: exact direct bare callback call then, not general unbraced
// expression statements, lambda grouping or pre-call comment ownership.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {emitTypeScript,emitPython} from '../../tools/emitters.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='direct-overload-unbraced-arrow-call-v1',registered=createLira({plugins:[typescript]}),span=(n,file)=>({start:n.getStart(file),end:n.end}),at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const source='function f<T>(obj:T,deep?:boolean):T;function f<T>(obj:any,deep:boolean=false):T {if(obj===0||obj===1)return obj; if(deep)Object.entries(obj).forEach(([key,value])=>f(value,true))\nreturn obj;}';
const braced=source.replace('if(deep)Object','if(deep){Object').replace('f(value,true))\nreturn','f(value,true));}\nreturn');
function keep(s){const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));return r;}
function site(unit,i,j){
 const {file,checker}=unit,fn=file.statements[i],symbol=checker.getSymbolAtLocation(fn.name),decls=symbol.declarations,iff=fn.body.statements[j],stmt=iff.thenStatement,call=stmt.expression,receiver=call.expression.expression,arrow=call.arguments[0],param=arrow.parameters[0],pat=param.name,body=arrow.body;
 assert.ok(ts.isFunctionDeclaration(fn)&&fn.body&&decls.at(-1)===fn&&decls.length>1&&ts.isIfStatement(iff)&&!iff.elseStatement&&ts.isExpressionStatement(stmt)&&stmt.parent===iff&&stmt.end===iff.end&&ts.isCallExpression(call)&&ts.isArrowFunction(arrow)&&arrow.parent===call&&ts.isArrayBindingPattern(pat)&&pat.elements.length===2&&ts.isCallExpression(body));
 assert.equal(checker.getSymbolAtLocation(iff.expression).declarations[0],fn.parameters[1]);assert.equal(checker.getSymbolAtLocation(receiver.arguments[0]).declarations[0],fn.parameters[0]);assert.equal(checker.getSymbolAtLocation(body.expression),symbol);assert.ok(decls.slice(0,-1).includes(checker.getResolvedSignature(body).declaration));assert.equal(checker.getSymbolAtLocation(body.arguments[0]).declarations[0],pat.elements[1]);
 assert.equal(checker.getResolvedSignature(receiver).declaration.getSourceFile().fileName,'lib.es2017.object.d.ts');assert.equal(checker.getResolvedSignature(call).declaration.getSourceFile().fileName,'lib.es5.d.ts');assert.equal(checker.typeToString(checker.getContextualType(arrow)),'(value: [string, unknown], index: number, array: [string, unknown][]) => void');assert.equal(checker.typeToString(checker.getTypeAtLocation(param)),'[string, unknown]');
 return {file,fn,decls,iff,stmt,call,receiver,arrow,param,pat,body};
}
function maps(s,r,i,j){
 const out=convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const [file,json]=out.files,doc=JSON.parse(json.code),a=site(compileUnit(s),i,j),b=site(compileUnit(file.code),i,j),root='/body/'+i,q=root+'/body/'+j,base=q+'/then/0/value',arrow=base+'/args/0',p=arrow+'/params/0',pattern=p+'/pattern',body=arrow+'/expression';
 assert.equal(doc.version,3);assert.equal(doc.ir.module.tsTrivia.overloadConditionSyntax,'direct-overload-if-conditions-v1');assert.equal(doc.ir.module.tsTrivia.overloadArrowArgumentSyntax,'direct-overload-array-arrow-argument-v1');assert.equal(doc.ir.module.tsTrivia.ifBodySyntax,'unbraced-then-v1');assert.equal(doc.ir.module.tsTrivia.overloadBareCallSyntax,profile);assert.equal(at(doc.ir,q).unbracedThen,true);assert.equal(at(doc.ir,arrow).bareArrowArgument,true);assert.equal(at(doc.ir,arrow).text,a.arrow.getText(a.file));
 const pair=(k,x,y)=>{const entry=file.map.find(m=>m.path===k);assert.deepEqual(r.before.spans[k],span(x,a.file),k);assert.deepEqual(r.after.spans[k],span(y,b.file),k);assert.deepEqual(entry.source,{path:k,...span(x,a.file)},k);assert.deepEqual([entry.start,entry.end],[y.getStart(b.file),y.end]);};
 for(const [k,d]of a.decls.entries())pair('/body/'+(i-a.decls.length+1+k),d,b.decls[k]);pair(q,a.iff,b.iff);pair(q+'/condition',a.iff.expression,b.iff.expression);pair(q+'/then/0',a.stmt,b.stmt);pair(base,a.call,b.call);pair(base+'/receiver',a.receiver,b.receiver);pair(base+'/receiver/callee',a.receiver.expression,b.receiver.expression);pair(base+'/receiver/args/0',a.receiver.arguments[0],b.receiver.arguments[0]);pair(arrow,a.arrow,b.arrow);pair(p,a.param,b.param);pair(pattern,a.pat,b.pat);
 for(const [k,e]of a.pat.elements.entries()){const x=pattern+'/elements/'+k;pair(x,e,b.pat.elements[k]);pair(x+'/target',e.name,b.pat.elements[k].name);}
 pair(body,a.body,b.body);pair(body+'/callee',a.body.expression,b.body.expression);for(let k=0;k<2;k++)pair(body+'/args/'+k,a.body.arguments[k],b.body.arguments[k]);
 assert.ok(r.before.links.some(l=>l.at===body+'/args/0'&&l.binding===pattern+'/elements/1/target'));assert.ok(r.before.links.some(l=>l.at===base+'/receiver/args/0'&&l.binding===root+'/params/0'));
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok,JSON.stringify(compiled.issues));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(a.file));assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(registered.convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true}),out);
 return {a,doc};
}
test('exact explicit semicolon or direct actual next ReturnKeyword bare callback call preserves compiler/contextual spans and checked maps',()=>{
 const r=keep(source);maps(source,r,1,1);
 for(const gap of [';',';\n','\r\n\t','\u2028','\u2029']){const s=source.replace('))\nreturn','))'+gap+'return'),r=keep(s);maps(s,r,1,1);}
 const oldBraced=keep(braced);assert.equal(oldBraced.before.ir.module.tsTrivia.overloadBareCallSyntax,undefined);assert.equal(oldBraced.before.ir.module.tsTrivia.overloadArrowArgumentSyntax,'direct-overload-array-arrow-argument-v1');assert.equal(oldBraced.before.ir.body[1].body[1].unbracedThen,undefined);
 const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.equal(legacy.before.ir.body[1].body[1].unbracedThen,undefined);const blocked=convert({from:'ts',source,...strict},{target:['lira','py']});assert.equal(blocked.ok,false);assert.deepEqual(blocked.files,[]);
});
test('authored bare callback then preserves false guard, receiver/getter/call and recursive pair order and exact throw identity',()=>{
 const r=keep(source),run=(s,throwAt)=>new Function(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nconst log=[],obj={},err={},entries=Object.entries;const receiver={get forEach(){log.push("getter");return function(cb){log.push(["call",this===receiver]);cb(["first",0]);cb(["second",1]);}}};Object.entries=function(x){log.push(["entries",this===Object,x===obj]);return receiver};const original=f;f=function(x,d){log.push(["f",x===obj?"obj":x,d]);if('+JSON.stringify(throwAt)+'&&x===0)throw err;return original(x,d)};let same=false;try{f(obj,false);same=f(obj,true)===obj;}catch(e){same=e===err}finally{Object.entries=entries}return [same,log];')();
 for(const throwAt of [false,true]){const want=[true,[['f','obj',false],['f','obj',true],['entries',true,true],'getter',['call',true],['f',0,true],...(!throwAt?[['f',1,true]]:[])]];assert.deepEqual(run(source,throwAt),want);assert.deepEqual(run(r.code,throwAt),want);}
});
test('unproved ASI, grouped or recovered call, header, else and nested contexts preserve previous checked Results and replay/refusal',()=>{
 const sources=[
 source.replace('))\nreturn','))\nconst x=1;return'),
 source.replace('))\nreturn','))\nif(deep)return obj;return'),
 source.replace('))\nreturn obj;}', '))\n}'),
 source.replace('))\nreturn','))\nlabel:return'),
 source.replace('))\nreturn',')) return'),
 source.replace('))\nreturn',')) /* after */\nreturn'),
 source.replace('))\nreturn',')) // after\nreturn'),
 source.replace('if(deep)Object','if(deep) /* header */ Object'),
 source.replace('if(deep)Object','if(deep) // header\nObject'),
 source.replace('if(deep)','if(deep /* suffix */)'),
 source.replace('if(deep)','if(/* prefix */ deep)'),
 source.replace('Object.entries(obj)','Object.entries(/*inside*/obj)'),
 source.replace('))\nreturn','))\n(obj);return'),
 source.replace('))\nreturn','))\n[obj];return'),
 source.replace('))\nreturn','))\n.member;return'),
 source.replace('))\nreturn','));else return obj;return'),
 source.replace('if(deep)Object','if(deep)if(deep)Object'),
 source.replace('if(deep)Object','if(deep){if(deep)Object').replace('))\nreturn','));}return'),
 source.replace('([key,value])=>f(value,true)','(([key,value])=>f(value,true))'),
 source.replace('([key,value])=>f(value,true)','([key,value])=>f(key,true)'),
 source.replace('[key,value]','[key,key]'),
 source.replace('[key,value]','[key,...value]'),
 source.replace('([key,value])=>','async ([key,value])=>'),
 source.replace('f(value,true)','f(value,true,0)'),
 source.replace('f(value,true)','f<unknown>(value,true)'),
 source.replace('obj:T,deep?:boolean','obj:string,deep?:boolean'),
 source.replace('obj:T,deep?:boolean','obj:T,deep?:false'),
 source.replace('obj:T,deep?:boolean','obj:T,deep:boolean,third:number'),
 source.replace('Object.entries(obj)','Object.entries({})'),
 source.replace('.forEach(','.forEach?.('),
 source.replace('deep:boolean=false','deep:any=false'),
 source.replace('deep:boolean=false','deep?:boolean'),
 source.replace('function f<T>(obj:T,deep?:boolean):T;',''),
 source.replace('if(obj===0||obj===1)return obj; ',''),
 'export {}; declare global { var Object: {entries(o:any):[string,unknown][]}; } '+source,
 'export {}; declare global { interface ObjectConstructor { entries(o:any):[string,unknown][]; } } '+source,
 'export {}; declare global { interface Array<T> { forEach(cb:(value:T)=>void):void; } } '+source,
 braced];
 for(const s of sources){const p=importTypeScript(s,undefined,strict);assert.equal(p.ir?.module.tsTrivia.overloadBareCallSyntax,undefined,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);const json=a.files.find(f=>f.target==='json');if(json)assert.deepEqual(importJSON(json.code).ir,p.ir,s);}}
});
test('mixed braced and proven bare callbacks do not admit an unproved bare site; new profile/metadata dependencies and owner fail closed',()=>{
 const mixed=source.replace('\nreturn obj;', ';if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}if(deep)Object.entries(obj).forEach((([key,value])=>f(value,true)));\nreturn obj;'),p=importTypeScript(mixed,undefined,strict);assert.ok(p.ir,JSON.stringify(p.errors));const body=p.ir.body[1].body;assert.equal(body[1].unbracedThen,true);assert.equal(body[1].then[0].value.args[0].bareArrowArgument,true);assert.equal(body[2].unbracedThen,undefined);assert.equal(body[2].then[0].value.args[0].bareArrowArgument,true);assert.equal(body[3].unbracedThen,undefined);assert.equal(body[3].then[0].value.args[0].bareArrowArgument,undefined);assert.equal(p.ir.module.tsTrivia.overloadBareCallSyntax,profile);assert.deepEqual(importJSON(serializeIR(p.ir).code).ir,p.ir);assert.equal(roundTrip(mixed,undefined,strict).ok,false);
 const r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);},iff=ir=>ir.body[1].body[1],arg=ir=>iff(ir).then[0].value.args[0];
 for(const mutate of [ir=>delete ir.module.tsTrivia.overloadBareCallSyntax,ir=>delete ir.module.tsTrivia.overloadConditionSyntax,ir=>delete ir.module.tsTrivia.overloadArrowArgumentSyntax,ir=>delete ir.module.tsTrivia.ifBodySyntax,ir=>ir.module.tsTrivia.overloadBareCallSyntax='unknown-profile',ir=>delete iff(ir).unbracedThen,ir=>iff(ir).unbracedThen=false,ir=>delete arg(ir).bareArrowArgument,ir=>arg(ir).bareArrowArgument=false,ir=>arg(ir).text='([key,value])=>f(key,true)',ir=>iff(ir).condition.name='obj',ir=>iff(ir).then[0].value.name='map',ir=>iff(ir).else=[],ir=>ir.body.splice(0,1),ir=>{const stmt=iff(ir).then[0];ir.body[1].body[1]=stmt;}]){const ir=structuredClone(doc.ir);mutate(ir);bad(ir);}
 const old=keep(braced).before.ir,noop=structuredClone(old);noop.module.tsTrivia.overloadBareCallSyntax=profile;bad(noop);const noTable=structuredClone(doc.ir);delete noTable.module.tsTrivia;assert.equal(emit(noTable,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:2,ir:noTable})).ir,null);assert.throws(()=>emitTypeScript(noTable),/compiler validation/);assert.throws(()=>emitPython(noTable));
});
if(process.env.LIRA_FROZEN_CACHE)test('actual pinned complete extracted Immer freeze and helper mask-only later comments full strict parity, real full original read and wider output refusal',()=>{
 // LIRA-238: the same historical source/masks now pass the full raw AST gate.
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=manifest.slices.find(s=>s.id==='immer-common'),e=slice.files.find(f=>f.path.endsWith('/common.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,e.path));assert.equal(bytes.length,e.bytes);assert.equal(gitBlobSha(bytes),e.gitBlob);assert.equal(sha256(bytes),e.sha256);
 const full=bytes.toString('utf8'),unit=compileUnit(full),actual=site(unit,20,3),next=actual.fn.body.statements[4],keyword=next.getFirstToken(unit.file),tokens=actual.iff.getChildren(unit.file);
 assert.deepEqual([actual.iff,...tokens.slice(0,4),actual.stmt,actual.call.getLastToken(unit.file),keyword,actual.arrow].map(n=>span(n,unit.file)),[{start:5483,end:5721},{start:5483,end:5485},{start:5486,end:5487},{start:5487,end:5491},{start:5491,end:5492},{start:5655,end:5721},{start:5720,end:5721},{start:5723,end:5729},{start:5683,end:5720}]);assert.equal(full.slice(actual.iff.end,keyword.getStart(unit.file)),'\n\t');
 let masked=full;for(const [a,b]of [[5495,5575],[5578,5652]])masked=masked.slice(0,a)+masked.slice(a,b).replace(/[^\r\n]/g,' ')+masked.slice(b);
 const shell=masked.slice(5146,5787),r=keep(shell);maps(shell,r,1,3);assert.equal(r.before.links.length,23);assert.equal(fingerprint(r.before.diagnostics).length,5);assert.equal(r.before.ir.body[1].body[0].unbracedThen,true);assert.equal(r.before.ir.body[1].body[1].then[0].value.bareAssignmentRhs,true);assert.deepEqual(r.before.ir.module.tsTrivia.conditionSuffixes[0],{owner:'/body/1/body/1',condition:'/body/1/body/1/condition',parts:[{kind:'ts.whitespace',text:' '},{kind:'ts.comment',form:'block',text:'/* Map or Set */'}]});
 const p=importTypeScript(masked,undefined,strict);assert.ok(p.ir,JSON.stringify(p.errors));assert.equal(p.ir.module.tsTrivia.overloadBareCallSyntax,profile);assert.equal(p.ir.body[20].body[3].unbracedThen,true);assert.equal(p.ir.body[20].body[3].then[0].value.args[0].bareArrowArgument,true);assert.deepEqual(p.spans['/body/20/body/3/then/0/value/args/0'],{start:5683,end:5720});assert.deepEqual(p.spans['/module/tsTrivia/conditionSuffixes/0'],{start:5356,end:5373});assert.equal(roundTrip(masked,undefined,strict).ok,true);const unmodified=importTypeScript(full,undefined,strict);assert.ok(unmodified.ir,JSON.stringify(unmodified.errors));assert.equal(unmodified.ir.module.tsTrivia.overloadBareCallHeadSyntax,'direct-overload-bare-call-head-v1');assert.equal(unmodified.ir.module.tsTrivia.elseIfSyntax,'direct-else-if-v1');assert.equal(unmodified.ir.body[13].body[1].directElseIf,true);assert.deepEqual(unmodified.spans['/body/13/body/1/else/0/condition'],{start:2814,end:2832});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].owner,'/body/20/body/3');assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].statement,'/body/20/body/3/then/0');assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0'],{start:5492,end:5655});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/1'],{start:5495,end:5575});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/3'],{start:5578,end:5652});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[1].text,full.slice(5495,5575));assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[3].text,full.slice(5578,5652));const fullFailureunmodified=roundTrip(full,undefined,strict);assert.ok(fullFailureunmodified.ok,JSON.stringify(fullFailureunmodified.errors));assert.deepEqual(fullFailureunmodified.before.ir,fullFailureunmodified.after.ir);assert.deepEqual(fullFailureunmodified.before.links,fullFailureunmodified.after.links);
});
