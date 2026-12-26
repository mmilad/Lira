// LIRA-228: exact direct bare array-binding callback argument in a proven
// overload implementation, not general lambda grouping or unbraced calls.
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
const strict={sourceTrivia:'preserve'},profile='direct-overload-array-arrow-argument-v1',registered=createLira({plugins:[typescript]}),span=(n,file)=>({start:n.getStart(file),end:n.end}),at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
const source='function f<T>(obj:T,deep?:boolean):T;function f<T>(obj:any,deep:boolean=false):T {if(obj===0||obj===1)return obj; if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}return obj;}';
function keep(s){const r=roundTrip(s,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(s).file),triviaAstShape(compileUnit(r.code).file));assert.deepEqual(operations(r.before.ir),operations(r.after.ir));return r;}
function site(unit,i,j){
 const {file,checker}=unit,fn=file.statements[i],symbol=checker.getSymbolAtLocation(fn.name),decls=symbol.declarations,iff=fn.body.statements[j],stmt=iff.thenStatement.statements[0],call=stmt.expression,receiver=call.expression.expression,arrow=call.arguments[0],param=arrow.parameters[0],pat=param.name,body=arrow.body;
 assert.ok(ts.isFunctionDeclaration(fn)&&fn.body&&decls.at(-1)===fn&&decls.length>1&&ts.isIfStatement(iff)&&!iff.elseStatement&&ts.isBlock(iff.thenStatement)&&iff.thenStatement.statements.length===1&&ts.isCallExpression(call)&&ts.isArrowFunction(arrow)&&arrow.parent===call&&ts.isArrayBindingPattern(pat)&&pat.elements.length===2&&ts.isCallExpression(body));
 assert.equal(checker.getSymbolAtLocation(iff.expression).declarations[0],fn.parameters[1]);assert.equal(checker.getSymbolAtLocation(receiver.arguments[0]).declarations[0],fn.parameters[0]);assert.equal(checker.getSymbolAtLocation(body.expression),symbol);assert.ok(decls.slice(0,-1).includes(checker.getResolvedSignature(body).declaration));assert.equal(checker.getSymbolAtLocation(body.arguments[0]).declarations[0],pat.elements[1]);
 assert.equal(checker.getResolvedSignature(receiver).declaration.getSourceFile().fileName,'lib.es2017.object.d.ts');assert.equal(checker.getResolvedSignature(call).declaration.getSourceFile().fileName,'lib.es5.d.ts');assert.equal(checker.typeToString(checker.getContextualType(arrow)),'(value: [string, unknown], index: number, array: [string, unknown][]) => void');assert.equal(checker.typeToString(checker.getTypeAtLocation(param)),'[string, unknown]');
 return {file,fn,decls,iff,stmt,call,receiver,arrow,param,pat,body};
}
function maps(s,r,i,j){
 const out=convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const [file,json]=out.files,doc=JSON.parse(json.code),a=site(compileUnit(s),i,j),b=site(compileUnit(file.code),i,j),root='/body/'+i,q=root+'/body/'+j,base=q+'/then/0/value',arrow=base+'/args/0',p=arrow+'/params/0',pattern=p+'/pattern',body=arrow+'/expression';
 assert.equal(doc.version,3);assert.equal(doc.ir.module.tsTrivia.overloadConditionSyntax,'direct-overload-if-conditions-v1');assert.equal(doc.ir.module.tsTrivia.overloadArrowArgumentSyntax,profile);assert.equal(at(doc.ir,arrow).bareArrowArgument,true);assert.equal(at(doc.ir,arrow).text,a.arrow.getText(a.file));
 const pair=(k,x,y)=>{const entry=file.map.find(m=>m.path===k);assert.deepEqual(r.before.spans[k],span(x,a.file),k);assert.deepEqual(r.after.spans[k],span(y,b.file),k);assert.deepEqual(entry.source,{path:k,...span(x,a.file)},k);assert.deepEqual([entry.start,entry.end],[y.getStart(b.file),y.end]);};
 for(const [k,d]of a.decls.entries())pair('/body/'+(i-a.decls.length+1+k),d,b.decls[k]);pair(q,a.iff,b.iff);pair(q+'/condition',a.iff.expression,b.iff.expression);pair(q+'/then/0',a.stmt,b.stmt);pair(base,a.call,b.call);pair(base+'/receiver',a.receiver,b.receiver);pair(base+'/receiver/callee',a.receiver.expression,b.receiver.expression);pair(base+'/receiver/args/0',a.receiver.arguments[0],b.receiver.arguments[0]);pair(arrow,a.arrow,b.arrow);pair(p,a.param,b.param);pair(pattern,a.pat,b.pat);
 for(const [k,e]of a.pat.elements.entries()){const x=pattern+'/elements/'+k;pair(x,e,b.pat.elements[k]);pair(x+'/target',e.name,b.pat.elements[k].name);}
 pair(body,a.body,b.body);pair(body+'/callee',a.body.expression,b.body.expression);for(let k=0;k<2;k++)pair(body+'/args/'+k,a.body.arguments[k],b.body.arguments[k]);
 assert.ok(r.before.links.some(l=>l.at===body+'/args/0'&&l.binding===pattern+'/elements/1/target'));assert.ok(r.before.links.some(l=>l.at===base+'/receiver/args/0'&&l.binding===root+'/params/0'));
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok,JSON.stringify(compiled.issues));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(a.file));assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(registered.convert({from:'ts',source:s,...strict},{target:['ts','json'],sourceMap:true}),out);
 return {a,doc};
}
test('exact direct overload array-binding arrow argument preserves actual compiler library/contextual and lexical binders and checked maps',()=>{
 const r=keep(source);maps(source,r,1,1);const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.equal(legacy.before.ir.body[1].body[1].then[0].value.args[0].bareArrowArgument,undefined);const blocked=convert({from:'ts',source,...strict},{target:['lira','py']});assert.equal(blocked.ok,false);assert.deepEqual(blocked.files,[]);
});
test('authored bare callback argument keeps receiver getter/call order, false guard, recursive pair binding and thrown identity',()=>{
 const r=keep(source),run=(s,throwAt)=>new Function(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nconst log=[],obj={},err={},entries=Object.entries;const receiver={get forEach(){log.push("getter");return function(cb){log.push(["call",this===receiver]);cb(["first",0]);cb(["second",1]);}}};Object.entries=function(x){log.push(["entries",this===Object,x===obj]);return receiver};const original=f;f=function(x,d){log.push(["f",x===obj?"obj":x,d]);if('+JSON.stringify(throwAt)+'&&x===0)throw err;return original(x,d)};let same=false;try{f(obj,false);same=f(obj,true)===obj;}catch(e){same=e===err}finally{Object.entries=entries}return [same,log];')();
 for(const throwAt of [false,true]){const want=[true,[['f','obj',false],['f','obj',true],['entries',true,true],'getter',['call',true],['f',0,true],...(!throwAt?[['f',1,true]]:[])]];assert.deepEqual(run(source,throwAt),want);assert.deepEqual(run(r.code,throwAt),want);}
});
test('unproved grouped, alternate binders, receiver, argument and owner forms preserve old checked JSON/replay or refusal',()=>{
 const sources=[
 source.replace('([key,value])=>f(value,true)','(([key,value])=>f(value,true))'),
 source.replace('([key,value])=>f(value,true)','([key,value])=>f(key,true)'),
 source.replace('[key,value]','[key,key]'),
 source.replace('[key,value]','[key,,value]'),
 source.replace('[key,value]','[key,...value]'),
 source.replace('[key,value]','[key,value=0]'),
 source.replace('([key,value])','([key,value]:[string,unknown])'),
 source.replace('([key,value])=>','async ([key,value])=>'),
 source.replace('([key,value])=>f(value,true)','([key,value])=>{f(value,true);}'),
 source.replace('f(value,true)','f(value,true,0)'),
 source.replace('f(value,true)','f(value,true as boolean)'),
 source.replace('f(value,true)','f(value,true,)'),
 source.replace('f(value,true)','f(value,deep)'),
 source.replace('f(value,true)','f<unknown>(value,true)'),
 source.replace('f(value,true)','other(value,true)'),
 source.replace('Object.entries(obj)','Object.entries({})'),
 source.replace('Object.entries(obj)','Object.entries(obj,)'),
 source.replace('Object.entries(obj)','Object.entries<any>(obj)'),
 source.replace('.forEach(','.forEach?.('),
 source.replace('=>f(value,true));','=>f(value,true),obj);'),
 source.replace('=>f(value,true));','=>f(value,true),);'),
 source.replace('if(deep){','if(!deep){'),
 source.replace('deep:boolean=false','deep:any=false'),
 source.replace('deep:boolean=false','deep?:boolean'),
 source.replace('if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}','if(deep)Object.entries(obj).forEach(([key,value])=>f(value,true))\nconst x=1;'),
 source.replace('if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}','if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}else return obj;'),
 source.replace('if(obj===0||obj===1)return obj; ',''),
 source.replace('function f<T>(obj:T,deep?:boolean):T;',''),
 source.replace('obj:T,deep?:boolean','obj:string,deep?:boolean'),
 source.replace('obj:any,deep:boolean=false','obj:undefined,deep:boolean=false'),
 'export {}; declare global { var Object: {entries(o:any):[string,unknown][]}; } '+source,
 'export {}; declare global { interface ObjectConstructor { entries(o:any):[string,unknown][]; } } '+source,
 'export {}; declare global { interface Array<T> { forEach(cb:(value:T)=>void):void; } } '+source];
 for(const s of sources){const p=importTypeScript(s,undefined,strict);assert.equal(p.ir?.module.tsTrivia.overloadArrowArgumentSyntax,undefined,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);const json=a.files.find(f=>f.target==='json');if(json)assert.deepEqual(importJSON(json.code).ir,p.ir,s);}}
 const grouped=keep(sources[0]);assert.equal(grouped.before.ir.module.tsTrivia.overloadArrowArgumentSyntax,undefined);const bare=keep(source.replace('if(deep){Object.entries(obj).forEach(([key,value])=>f(value,true));}','if(deep)Object.entries(obj).forEach(([key,value])=>f(value,true));'));assert.equal(bare.before.ir.module.tsTrivia.overloadBareCallSyntax,'direct-overload-unbraced-arrow-call-v1');assert.equal(bare.before.ir.body[1].body[1].unbracedThen,true);assert.equal(bare.before.ir.body[1].body[1].then[0].value.args[0].bareArrowArgument,true);
});
test('actual recovered recursive signature call diagnostics are not mistaken for proven calls',()=>{
 const bad=[
 [source.replace('obj:T,deep?:boolean','obj:string,deep?:boolean'),2345],
 [source.replace('function f<T>(obj:T,deep?:boolean):T;','function f<T>(obj:string,deep?:boolean):T;function f<T>(obj:number,deep?:boolean):T;'),2769],
 [source.replace('function f<T>(obj:T,deep?:boolean):T;','function f<T extends string>(obj:T,deep?:boolean):T;'),2345],
 [source.replace('obj:T,deep?:boolean','obj:T,deep?:false'),2345],
 [source.replace('obj:T,deep?:boolean','obj:T,deep:boolean,third:number'),2554]];
 for(const [s,code]of bad){const p=importTypeScript(s,undefined,strict);assert.ok(p.ir,s);assert.ok(p.diagnostics.some(d=>d.code===code),s);assert.equal(p.ir.module.tsTrivia.overloadArrowArgumentSyntax,undefined,s);for(const target of ['json',['ts','json']]){const a=convert({from:'ts',source:s,...strict},{target,sourceMap:true}),b=registered.convert({from:'ts',source:s,...strict},{target,sourceMap:true});assert.deepEqual(a,b);const json=a.files.find(f=>f.target==='json');if(json)assert.deepEqual(importJSON(json.code).ir,p.ir,s);}}
 const unrelated=keep(source.replace('return obj;}','missing();return obj;}'));assert.equal(unrelated.before.ir.module.tsTrivia.overloadArrowArgumentSyntax,profile);assert.ok(unrelated.before.diagnostics.some(d=>d.code===2304));
});
test('new profile and true-only argument metadata fail closed for forged shape, spelling, lexical binding and owner',()=>{
 const r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);},iff=ir=>ir.body[1].body[1],arg=ir=>iff(ir).then[0].value.args[0];
 for(const mutate of [ir=>delete ir.module.tsTrivia.overloadArrowArgumentSyntax,ir=>delete ir.module.tsTrivia.overloadConditionSyntax,ir=>ir.module.tsTrivia.overloadArrowArgumentSyntax='unknown-profile',ir=>delete arg(ir).bareArrowArgument,ir=>arg(ir).bareArrowArgument=false,ir=>arg(ir).text='([key,value])=>f(key,true)',ir=>arg(ir).expression.args[0].name='key',ir=>arg(ir).params[0].pattern.elements.reverse(),ir=>iff(ir).condition.name='obj',ir=>iff(ir).then[0].value.receiver.args[0].name='deep',ir=>iff(ir).else=[],ir=>ir.body.splice(0,1),ir=>{const stmt=iff(ir).then[0];ir.body[1].body[1]=stmt;}]){const ir=structuredClone(doc.ir);mutate(ir);bad(ir);}
 const old=keep(source.replace('([key,value])=>f(value,true)','(([key,value])=>f(value,true))')).before.ir,noop=structuredClone(old);noop.module.tsTrivia.overloadArrowArgumentSyntax=profile;bad(noop);const noTable=structuredClone(doc.ir);delete noTable.module.tsTrivia;assert.equal(emit(noTable,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:2,ir:noTable})).ir,null);assert.throws(()=>emitTypeScript(noTable),/compiler validation/);assert.throws(()=>emitPython(noTable));
});
if(process.env.LIRA_FROZEN_CACHE)test('actual pinned Immer strongest bounded original-header braced-call shell exact, full mask-all read only with exact later bare call',()=>{
 // LIRA-238: the same historical source/masks now pass the full raw AST gate.
 const manifest=JSON.parse(fs.readFileSync(new URL('../frozen/typescript-slices.json',import.meta.url))),slice=manifest.slices.find(s=>s.id==='immer-common'),e=slice.files.find(f=>f.path.endsWith('/common.ts')),bytes=fs.readFileSync(path.join(process.env.LIRA_FROZEN_CACHE,slice.id,slice.commit,e.path));assert.equal(bytes.length,e.bytes);assert.equal(gitBlobSha(bytes),e.gitBlob);assert.equal(sha256(bytes),e.sha256);
 const full=bytes.toString('utf8'),unit=compileUnit(full),fn=unit.file.statements[20],iff=fn.body.statements[3],call=iff.thenStatement.expression,arrow=call.arguments[0],pat=arrow.parameters[0].name,body=arrow.body;
 assert.deepEqual([iff,iff.expression,call,call.expression,call.expression.expression,arrow,pat,...pat.elements,arrow.equalsGreaterThanToken,body,body.expression,body.arguments[0]].map(n=>span(n,unit.file)),[{start:5483,end:5721},{start:5487,end:5491},{start:5655,end:5721},{start:5655,end:5682},{start:5655,end:5674},{start:5683,end:5720},{start:5684,end:5696},{start:5685,end:5688},{start:5690,end:5695},{start:5698,end:5700},{start:5701,end:5720},{start:5701,end:5707},{start:5708,end:5713}]);
 let masked=full;for(const [a,b]of [[5357,5373],[5495,5575],[5578,5652]])masked=masked.slice(0,a)+masked.slice(a,b).replace(/[^\r\n]/g,' ')+masked.slice(b);
 const shell=full.slice(5146,5262)+'\n'+full.slice(5264,5330)+'\n'+masked.slice(5332,5461)+'\n'+full.slice(5463,5481)+'\nif (deep) {\n'+full.slice(5655,5721)+'\n}\n'+full.slice(5723,5735)+'\n'+full.slice(5737,5787),r=keep(shell);maps(shell,r,1,3);assert.equal(r.before.links.length,23);assert.equal(fingerprint(r.before.diagnostics).length,5);assert.equal(r.before.ir.body[1].body[0].unbracedThen,true);assert.equal(r.before.ir.body[1].body[1].then[0].value.bareAssignmentRhs,true);
 const p=importTypeScript(masked,undefined,strict);assert.ok(p.ir,JSON.stringify(p.errors));assert.equal(p.ir.module.tsTrivia.overloadArrowArgumentSyntax,profile);assert.equal(p.ir.body[20].body[3].unbracedThen,true);assert.equal(p.ir.module.tsTrivia.overloadBareCallSyntax,'direct-overload-unbraced-arrow-call-v1');assert.equal(p.ir.body[20].body[3].then[0].value.args[0].bareArrowArgument,true);assert.deepEqual(p.spans['/body/20/body/3/then/0/value/args/0'],{start:5683,end:5720});const failed=roundTrip(masked,undefined,strict);assert.ok(failed.ok,JSON.stringify(failed.errors));assert.deepEqual(failed.before.ir,failed.after.ir);assert.deepEqual(failed.before.links,failed.after.links);const unmodified=importTypeScript(full,undefined,strict);assert.ok(unmodified.ir,JSON.stringify(unmodified.errors));assert.equal(unmodified.ir.module.tsTrivia.overloadBareCallHeadSyntax,'direct-overload-bare-call-head-v1');assert.equal(unmodified.ir.module.tsTrivia.elseIfSyntax,'direct-else-if-v1');assert.equal(unmodified.ir.body[13].body[1].directElseIf,true);assert.deepEqual(unmodified.spans['/body/13/body/1/else/0/condition'],{start:2814,end:2832});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].owner,'/body/20/body/3');assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].statement,'/body/20/body/3/then/0');assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0'],{start:5492,end:5655});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/1'],{start:5495,end:5575});assert.deepEqual(unmodified.spans['/module/tsTrivia/bareCallHeads/0/parts/3'],{start:5578,end:5652});assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[1].text,full.slice(5495,5575));assert.equal(unmodified.ir.module.tsTrivia.bareCallHeads[0].parts[3].text,full.slice(5578,5652));const fullFailureunmodified=roundTrip(full,undefined,strict);assert.ok(fullFailureunmodified.ok,JSON.stringify(fullFailureunmodified.errors));assert.deepEqual(fullFailureunmodified.before.ir,fullFailureunmodified.after.ir);assert.deepEqual(fullFailureunmodified.before.links,fullFailureunmodified.after.links);assert.equal(full.slice(5495,5575),"// See #590, don\'t recurse into non-enumerable / Symbol properties when freezing");
});
