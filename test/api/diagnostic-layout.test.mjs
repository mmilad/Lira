// LIRA-200: prove only exact compiler-owned whitespace layout in default roundTrip.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {roundTrip,convert} from '@mmilad/lira/typescript';
import {importTypeScript,emit,semanticView} from '../../tools/bidirectional/index.mjs';
import {compileUnit,canonicalFingerprint,fingerprint,equivalentRoundTripDiagnosticLayout as proof} from '../../tools/bidirectional/compiler.mjs';
import {gate} from '../../tools/ts_directive_gate.mjs';
const reported='declare function g(): void;\nexport const f = () => {\n      g({\n        a: 1 });\n};';
const wrap=x=>'declare function g():void;export function f(){g('+x+');}';
const pair=s=>{const a=importTypeScript(s),o=emit(a.ir,'ts');assert.ok(o.code,JSON.stringify(o.errors));return [a,importTypeScript(o.code)];};
function matched(r,code,path,kind){assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(semanticView(r.before),semanticView(r.after));assert.notDeepEqual(fingerprint(r.before.diagnostics),fingerprint(r.after.diagnostics));assert.notDeepEqual(canonicalFingerprint(r.before.diagnostics,r.before.source),canonicalFingerprint(r.after.diagnostics,r.after.source));for(const unit of [r.before,r.after]){const [d]=unit.diagnostics;assert.equal(d.code,code);assert.equal(unit.source.slice(d.start,d.end),d.text);assert.deepEqual(unit.spans[path],{start:d.start,end:d.end});const sf=compileUnit(unit.source).file,ns=[];function visit(n){if(n.kind===kind&&n.getStart(sf)===d.start&&n.end===d.end)ns.push(n);ts.forEachChild(n,visit);}visit(sf);assert.equal(ns.length,1);}}

test('reported multiline TS2554 compares exact compiler-owned argument, keeps raw excerpts and independent canonical reporting',()=>{
 const r=roundTrip(reported);matched(r,2554,'/body/1/init/body/0/args/0',ts.SyntaxKind.ObjectLiteralExpression);
 assert.deepEqual(r.before.diagnostics,[{code:2554,message:'Expected 0 arguments, but got 1.',text:'{\n        a: 1 }',start:61,end:77}]);assert.deepEqual(r.after.diagnostics,[{code:2554,message:'Expected 0 arguments, but got 1.',text:'{ a: 1 }',start:75,end:83}]);
 const g=gate(reported);assert.equal(g.roundTrip,'equal');assert.equal(g.rawDiagnostics.status,'changed');assert.equal(g.canonicalDiagnostics.status,'changed');
 const publicResult=convert({from:'ts',source:reported},{target:['ts','json']});assert.ok(publicResult.ok);assert.deepEqual(publicResult.diagnostics??r.before.diagnostics,r.before.diagnostics);assert.equal(publicResult.files[0].code,r.code);
});

test('TS2352 exact object assertions retain diagnostic role and complete compiler message; outer parentheses are outside excerpt',()=>{
 for(const source of ['export const f = {\na:1\n} as string;','export const f = ({\n a:1\n} as {\nb:string\n});']){const r=roundTrip(source);matched(r,2352,'/body/0/init',ts.SyntaxKind.AsExpression);assert.equal(r.before.diagnostics[0].message,r.after.diagnostics[0].message);assert.ok(r.after.source.includes('('+r.after.diagnostics[0].text+')'));}
});

test('same-code sibling args use distinct ordered paths; unchanged unrelated diagnostic remains exact',()=>{
 const s='declare function g():void;export function f(){g({\na:1\n});g({\na:1\n});}',r=roundTrip(s);assert.ok(r.ok);assert.deepEqual(r.before.diagnostics.map(d=>d.code),[2554,2554]);assert.deepEqual(r.after.diagnostics.map(d=>d.code),[2554,2554]);
 for(const a of [r.before,r.after])assert.deepEqual(a.diagnostics.map(d=>Object.entries(a.spans).filter(([,v])=>v.start===d.start&&v.end===d.end).map(x=>x[0])),[['/body/1/body/0/args/0'],['/body/1/body/1/args/0']]);
 const mixed=roundTrip(wrap('{\na:missing\n}'));assert.ok(mixed.ok);assert.deepEqual(mixed.before.diagnostics.map(d=>[d.code,d.message]),mixed.after.diagnostics.map(d=>[d.code,d.message]));assert.equal(mixed.before.diagnostics[1].text,'missing');assert.equal(mixed.after.diagnostics[1].text,'missing');
 for(const literal of ['{a:1}','{\na:{\nb:1\n}\n}','{\na:"x y"\n}'])assert.ok(roundTrip(wrap(literal)).ok,literal);
});

test('changed token spelling, comment, punctuation, inner or diagnosed grouping and out-of-scope roles stay refused',()=>{
 const negatives=[wrap('{\na:\'x\'\n}'),wrap('{\na:1, // note\nb:2\n}'),wrap('{\na:1,\n}'),wrap('({\na:1\n})'),wrap('{\na:1+2\n}'),'export const f = {\na:1+2\n} as string;','export const f=({\na:1,\n} as string);','export const f=({\na:1 /* note */\n} as string);','declare const g:()=>void;export function f(){g?.({\na:1\n});}','declare function g(x:number):void;export function f(){g({\na:1\n});}',wrap('{\na:1\n} as string')];
 for(const s of negatives){const r=roundTrip(s);assert.equal(r.ok,false,s);assert.equal(r.errors[0].code,'diagnostics-changed',s);}
 const malformed=roundTrip('declare function g():void; g({a:});');assert.equal(malformed.ok,false);assert.equal(malformed.before.ir,null);
 const other='export function f(x:number){return x;} export function g(){return f(\'foo\');}';assert.equal(roundTrip(other).errors[0].code,'diagnostics-changed');
});

test('pairwise proof rejects fabricated ranges, swapped or duplicate diagnostics, wrong code/message, missing/added data and changed IR',()=>{
 const [a,b]=pair('declare function g():void;export function f(){g({\na:1\n});g({\na:1\n});}');assert.ok(proof(a,b));
 for(const mutate of [x=>x.diagnostics.reverse(),x=>x.diagnostics.pop(),x=>x.diagnostics.push(x.diagnostics[0]),x=>x.diagnostics[0].code=2345,x=>x.diagnostics[0].message+=' changed',x=>x.diagnostics[0].start++,x=>x.diagnostics[0].text='wrong',x=>x.spans['/body/1/body/0/args/0']=x.spans['/body/1/body/1/args/0'],x=>x.spans['/body/1/body/1/args/0']=x.spans['/body/1/body/0/args/0'],x=>x.ir.body[1].body[0].args[0].fields[0].value.value=2]){const x=structuredClone(b);mutate(x);assert.equal(proof(a,x),false,String(mutate));}
 const y=structuredClone(a);y.diagnostics.reverse();assert.equal(proof(y,b),false);
});

test('strict raw diagnostic gate and D098 global canonical policy remain unchanged',()=>{
 const s='declare function g(): void;\nexport const f = (() => {\n  g({\n    a: 1 });\n});';assert.ok(roundTrip(s).ok);const strict=roundTrip(s,undefined,{sourceTrivia:'preserve'});assert.equal(strict.ok,false);assert.match(strict.errors[0].message,/original native AST, diagnostics or links/);
 const canonical='declare function g(): void;\n\nexport const f = (() => {\n  g({ a: 1 });\n});\n';assert.ok(roundTrip(canonical,undefined,{sourceTrivia:'preserve'}).ok);
 const a='import { x } from \'./missing.js\';',b=a.replace("'./missing.js'",'"./missing.js"');assert.notDeepEqual(fingerprint(compileUnit(a).diagnostics),fingerprint(compileUnit(b).diagnostics));assert.deepEqual(canonicalFingerprint(compileUnit(a).diagnostics,a),canonicalFingerprint(compileUnit(b).diagnostics,b));
});
