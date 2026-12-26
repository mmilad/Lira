// LIRA-223: exact conditional sites in a proved directly returned bare block arrow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {convert,compile,roundTrip} from '@mmilad/lira/typescript';
import {emit,importJSON,serializeIR,importTypeScript,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
import {slice} from '../../tools/ts_real_closed_gate.mjs';
import {gitBlobSha,sha256} from '../../tools/ts_project_gate.mjs';
const strict={sourceTrivia:'preserve'},profile='direct-conditional-sites-v1',bareProfile='bare-returned-block-arrow-v1';
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function keep(source){
 const r=roundTrip(source,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.ir,r.after.ir);assert.deepEqual(r.before.links,r.after.links);assert.deepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.deepEqual(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(r.code).file));return r;
}
function runtime(source,expression){const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;return new Function('exports',out+'\nreturn '+expression+';')({});}
function bare(n){assert.ok(ts.isFunctionDeclaration(n));assert.equal(n.body.statements.length,1);const ret=n.body.statements[0];assert.ok(ts.isReturnStatement(ret)&&ts.isArrowFunction(ret.expression)&&ts.isBlock(ret.expression.body));return ret.expression;}
function pairSpans(r,a,b,n,m,p,map){
 const range={start:n.getStart(a),end:n.end},dest={start:m.getStart(b),end:m.end},f=map.find(x=>x.path===p);assert.deepEqual(r.before.spans[p],range,p);assert.deepEqual(r.after.spans[p],dest,p);assert.deepEqual(f.source,{path:p,...range});assert.deepEqual([f.start,f.end],[dest.start,dest.end]);assert.equal(a.text.slice(range.start,range.end),b.text.slice(dest.start,dest.end),p);
}
function exactExpression(r,a,b,n,m,p,map){
 pairSpans(r,a,b,n,m,p,map);assert.equal(n.kind,m.kind);
 if(ts.isConditionalExpression(n)){
  pairSpans(r,a,b,n.questionToken,m.questionToken,p+'/question',map);pairSpans(r,a,b,n.colonToken,m.colonToken,p+'/colon',map);
  for(const [x,y,k]of [[n.condition,m.condition,'condition'],[n.whenTrue,m.whenTrue,'then'],[n.whenFalse,m.whenFalse,'else']])exactExpression(r,a,b,x,y,p+'/'+k,map);
 }else if(ts.isParenthesizedExpression(n)){
  pairSpans(r,a,b,n.getFirstToken(a),m.getFirstToken(b),p+'/open',map);pairSpans(r,a,b,n.getLastToken(a),m.getLastToken(b),p+'/close',map);exactExpression(r,a,b,n.expression,m.expression,p+'/expr',map);
 }else if(ts.isBinaryExpression(n)){
  pairSpans(r,a,b,n.operatorToken,m.operatorToken,p+'/operator',map);exactExpression(r,a,b,n.left,m.left,p+'/left',map);exactExpression(r,a,b,n.right,m.right,p+'/right',map);
 }
}
test('direct bare returned arrow conditional roots preserve exact authored parentheses, binary condition and token/child maps',()=>{
 const source='/** 🚀 */\r\nexport function f(flag:boolean, yes:(n:number)=>number, no:(n:number)=>number){return (x:number)=>{const v=(flag ? yes(x) : no(x)); return ((v===0) ? yes(1) : no(2));};}',r=keep(source),trivia=r.before.ir.module.tsTrivia,root='/body/0/body/0/value/body',p=root+'/0/init',q=root+'/1/value';assert.equal(trivia.returnArrowSyntax,bareProfile);assert.equal(trivia.returnedArrowConditionalSyntax,profile);assert.equal(trivia.typeSyntax,'function-binders-v1');assert.equal(trivia.exprSyntax,undefined);
 assert.equal(at(r.before.ir,p).kind,'ts.expression_group');assert.equal(at(r.before.ir,q).expr.kind,'ts.grouped_conditional');assert.equal(at(r.before.ir,q).expr.condition.kind,'ts.expression_group');assert.equal(at(r.before.ir,q).expr.condition.expr.operator,'===');
 const out=convert({from:'ts',source,...strict},{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const [file,json]=out.files,doc=JSON.parse(json.code);assert.equal(doc.version,3);const a=compileUnit(source).file,b=compileUnit(file.code).file,x=bare(a.statements[0]),y=bare(b.statements[0]);exactExpression(r,a,b,x.body.statements[0].declarationList.declarations[0].initializer,y.body.statements[0].declarationList.declarations[0].initializer,p,file.map);exactExpression(r,a,b,x.body.statements[1].expression,y.body.statements[1].expression,q,file.map);
 assert.deepEqual(importJSON(json.code).ir,r.before.ir);const compiled=compile(doc.ir,{target:'ts',sourceMap:true});assert.ok(compiled.ok);assert.ok(compiled.files[0].map.every(m=>!m.source));assert.deepEqual(triviaAstShape(compileUnit(compiled.files[0].code).file),triviaAstShape(a));
 const calls=operations(r.before.ir).filter(o=>o.action==='call'&&o.at.startsWith(root));assert.deepEqual(calls.map(o=>[o.name,o.conditional]),[['yes',true],['no',true],['yes',true],['no',true]]);assert.ok(calls.every(o=>o.scope==='/body/0/body/0/value'));assert.deepEqual(operations(r.after.ir),operations(r.before.ir));
 const rejected=convert({from:'ts',source,...strict},{target:['lira','py']});assert.equal(rejected.ok,false);assert.deepEqual(rejected.files,[]);
});
test('direct returned conditional grouping retains compiler inferred type, lexical capture and once-only deferred lazy branch runtime',()=>{
 const source='export function f(flag:boolean, yes:(n:number)=>number, no:(n:number)=>number){return (x:number)=>{const v=flag ? yes(x) : no(x); return v===0 ? yes(1) : no(2);};}',r=keep(source),a=compileUnit(source),b=compileUnit(r.code),x=bare(a.file.statements[0]),y=bare(b.file.statements[0]);assert.equal(a.checker.typeToString(a.checker.getTypeAtLocation(x)),b.checker.typeToString(b.checker.getTypeAtLocation(y)));assert.equal(a.checker.typeToString(a.checker.getTypeAtLocation(x.parameters[0].name)),b.checker.typeToString(b.checker.getTypeAtLocation(y.parameters[0].name)));
 for(const [flag,want]of [[true,[0,1,['yes0','yes1']]],[false,[0,1,['no0','yes1']]]]){const expr='(()=>{const seen=[];const g=f('+flag+',n=>{seen.push("yes"+n);return n;},n=>{seen.push("no"+n);return n;});const before=seen.length,value=g(0);return [before,value,seen];})()';assert.deepEqual(runtime(source,expr),want);assert.deepEqual(runtime(r.code,expr),want);}
 const diagnostic=keep('export function f(x:number){return (b:boolean)=>{const v=x==="wrong"?1:2;return b?v:missing;};}');assert.ok(diagnostic.before.diagnostics.some(d=>d.code===2367));assert.ok(diagnostic.before.diagnostics.some(d=>d.code===2304));
 const precedence='export function f(x:number){return (b:boolean)=>{const v=b?x*2:x+1;return (v>0)?v:0;};}',p=keep(precedence);assert.equal(runtime(p.code,'f(3)(true)'),6);assert.equal(runtime(p.code,'f(3)(false)'),4);
});
test('returned conditional profile is independent of existing body and bare-return markers; unsupported new contexts stay old or refuse',()=>{
 const source='export function f(x:number){return (b:boolean)=>{const v=b?x:0;return v===0?0:v;};}',r=keep(source);assert.equal(r.before.ir.module.tsTrivia.exprSyntax,undefined);
 const oldBody=keep('function g(x:number){return x+1;}');assert.equal(oldBody.before.ir.module.tsTrivia.returnedArrowConditionalSyntax,undefined);assert.equal(oldBody.before.ir.module.tsTrivia.exprSyntax,'authored-groups-v1');
 const both=keep(source+'\nfunction g(x:number){return x+1;}');assert.equal(both.before.ir.module.tsTrivia.returnedArrowConditionalSyntax,profile);assert.equal(both.before.ir.module.tsTrivia.exprSyntax,'authored-groups-v1');
 for(const s of [
 'function f(x:number){return ((b:boolean)=>{return b?x:0;});}',
 'function f(x:number){return (b:boolean)=>b?x:0;}',
 'function f(x:number){return (b:boolean)=>{return x+1;};}',
 'function f(x:number){return (b:boolean)=>{return (b?x:0)+1;};}',
 'function f(x:number){return (b:boolean)=>{let v=b?x:0;return v;};}',
 'function f(x:number){return (b:boolean)=>{const v=b?x:0,w=1;return v;};}',
 'function f(x:number){return (b:boolean)=>{if(b){return b?x:0;}return x;};}',
 'function f(x:number){return (b:boolean)=>{const v=b?x:0;return x?b?x:0:1;};}',
 'function f(x:number){return (b:boolean)=>{return b?x:0};}',
 'function f(x:number){return (b:boolean)=>{return b?x:0;};} const g=(b:boolean)=>b?1:0;',
 'function f(x:number){return (b:boolean)=>{return b?x:0;} }',
 'function f(x:number){return (b:boolean)=>{return b?x**2:0;};}',
 'function f(x:number){return (b:boolean)=>{return b?x?.toString():0;};}',
 'function f(x:number){return (b:boolean)=>{return b?/* internal */x:0;};}'
 ]){const p=importTypeScript(s,undefined,strict);if(s.includes('const v=b?x:0;return x?b?x:0:1;')){assert.equal(p.ir?.body[0].body[0].value.body[1].value.kind,'conditional');continue;}if(s.includes('const g=')){assert.equal(p.ir?.body[1].init.expression.kind,'conditional');continue;}assert.equal(p.ir?.module.tsTrivia.returnedArrowConditionalSyntax,undefined,s);}
 // A later opaque body part makes the marked LIRA222 owner fail: the new
 // conditional must not survive as an orphan, nor advertise a marker.
 const orphan=importTypeScript('function f(x:number){return (b:boolean)=>{const v=b?x:0;return /abc/;};}',undefined,strict);assert.equal(orphan.ir,null);assert.match(orphan.errors[0].message,/complete modeled bare arrow owner/);
 const legacy=roundTrip(source);assert.ok(legacy.ok);assert.equal(legacy.before.ir.module.tsTrivia,undefined);assert.equal(legacy.before.ir.body[0].body[0].value.body[0].init.kind,'conditional');
});
test('forged new profile/owner/token/text/no-op and marker absence fail closed, previous modes unaffected',()=>{
 const source='export function f(x:number){return (b:boolean)=>{const v=b?x:0;return v===0?0:v;};}',r=keep(source),doc=JSON.parse(serializeIR(r.before.ir).code),v=d=>d.body[0].body[0].value.body[0].init,bad=ir=>{assert.equal(emit(ir,'ts').code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);assert.equal(serializeIR(ir).code,null);};
 const mutations=[d=>delete d.module.tsTrivia.returnedArrowConditionalSyntax,d=>d.module.tsTrivia.returnedArrowConditionalSyntax='unknown-profile',d=>delete d.module.tsTrivia.returnArrowSyntax,d=>delete d.body[0].body[0].bareReturnedArrow,d=>d.module.tsTrivia.exprSyntax='authored-groups-v1',d=>v(d).question=':',d=>v(d).colon='?',d=>v(d).text='b?0:x',d=>v(d).then.name='missing',d=>v(d).forgedSpan={start:1,end:3},d=>{d.body[0].body[0].value.body[0].kind='variable';},d=>{d.body[0].body.unshift({op:'define',kind:'constant',name:'z',modifiers:{},init:{kind:'literal',type:'number',value:1}});}];
 for(const mutate of mutations){const ir=structuredClone(doc.ir);mutate(ir);bad(ir);}
 const absent=structuredClone(doc.ir);delete absent.module.tsTrivia.returnedArrowConditionalSyntax;absent.module.tsTrivia.exprSyntax='authored-groups-v1';bad(absent);
 const old=keep('function f(x:number){return (y:number)=>{return x;};}').before.ir,noop=structuredClone(old);noop.module.tsTrivia.returnedArrowConditionalSyntax=profile;bad(noop);
 const changed=structuredClone(doc.ir);v(changed).text='b?x:1';v(changed).else.value=1;assert.ok(emit(changed,'ts').code);assert.equal(emit(changed,'ts',{source}).code,null);
});
if(process.env.LIRA_REAL_CLOSED_CACHE)test('actual getRoundingMethod mask-only comment full exact raw AST, two real conditional roots and condition operator maps',()=>{
 const name='src/_lib/getRoundingMethod/index.ts',entry=slice.files.find(f=>f.path===name),bytes=fs.readFileSync(path.join(process.env.LIRA_REAL_CLOSED_CACHE,name));assert.equal(bytes.length,entry.bytes);assert.equal(sha256(bytes),entry.sha256);assert.equal(gitBlobSha(bytes),entry.gitBlob);const source=bytes.toString('utf8');const full=keep(source);assert.deepEqual(full.before.spans['/module/tsTrivia/gaps/0/parts/1'],{start:250,end:274});assert.equal(full.before.ir.module.tsTrivia.gaps[0].owner,'/body/1/body/0/value/body');
 const masked=source.slice(0,250)+source.slice(250,274).replace(/[^\r\n]/g,' ')+source.slice(274),r=keep(masked),root='/body/1/body/0/value/body',p=root+'/0/init',q=root+'/2/value';assert.equal(r.before.ir.module.tsTrivia.returnArrowSyntax,bareProfile);assert.equal(r.before.ir.module.tsTrivia.returnedArrowConditionalSyntax,profile);assert.equal(r.before.ir.module.tsTrivia.exprSyntax,undefined);assert.deepEqual(r.before.spans[p],{start:176,end:210});assert.deepEqual(r.before.spans[q],{start:286,end:311});assert.deepEqual(r.before.spans[q+'/condition'],{start:286,end:298});
 const out=convert({from:'ts',source:masked,...strict},{target:['ts','json'],sourceMap:true});assert.ok(out.ok,JSON.stringify(out.issues));const [file,json]=out.files;assert.deepEqual(importJSON(json.code).ir,r.before.ir);const a=compileUnit(masked).file,b=compileUnit(file.code).file,x=bare(a.statements[1]),y=bare(b.statements[1]);exactExpression(r,a,b,x.body.statements[0].declarationList.declarations[0].initializer,y.body.statements[0].declarationList.declarations[0].initializer,p,file.map);exactExpression(r,a,b,x.body.statements[2].expression,y.body.statements[2].expression,q,file.map);assert.deepEqual(r.before.spans[p+'/question'],{start:183,end:184});assert.deepEqual(r.before.spans[p+'/colon'],{start:198,end:199});assert.deepEqual(r.before.spans[q+'/question'],{start:299,end:300});assert.deepEqual(r.before.spans[q+'/colon'],{start:303,end:304});
});
