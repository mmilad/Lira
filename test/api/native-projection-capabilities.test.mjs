// LIRA-159: literal capability expectations from the pre-extraction contract.
// This is not a new native feature policy. Preserve deliberately different guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,emit,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {emitTypeScript,emitPython,hasNativeDeclarationProjection as oldT,isNativeExpressionProjection as oldExpression} from '../../tools/emitters.mjs';
import {expressionTypes} from '../../tools/bidirectional/inspect.mjs';
import {fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {keywordReport} from '../../tools/keywords.mjs';
import {
  isNativeExpressionProjection,hasNativeDeclarationProjection,hasNativePythonProjection,nativeCandidateDescriptor,retainedNativeText,
  hasNativeInferenceProjection,hasNativeConstructorProjection,hasNativeConstructorOperatorDefault,
} from '../../tools/bidirectional/native-projections.mjs';
const unit=n=>({module:{op:'module',name:'fixture'},body:[n]});
const mask=n=>[
  hasNativeDeclarationProjection(n)&&'T',hasNativePythonProjection(n)&&'P',hasNativeInferenceProjection(n)&&'I',
  hasNativeConstructorProjection(n)&&'D',hasNativeConstructorOperatorDefault(n)&&'V',
].filter(Boolean).join('');
const expr=(kind,extra={})=>({kind,text:'authentic spelling',...extra});
const stmt=(op,extra={})=>({op,text:'authentic spelling',...extra});
const candidate=(form,field,syntax,error)=>({form,field,syntax,error:'Missing native '+error+' spelling'});
const E=syntax=>candidate('kind','text',syntax,'expression');
const O=(syntax,error)=>candidate('op','text',syntax,error);
const table=[
  [expr('ts.template'),'TV',true,E('TemplateExpression')],
  [expr('ts.unary_plus'),'TV',true,E('PrefixUnaryExpression')],
  [expr('ts.binary_operator',{operator:'%'}),'TV',true,E('BinaryExpression')],
  [expr('ts.binary_operator',{operator:'**'}),'TV',true,E('BinaryExpression')],
  [expr('ts.native_callable',{form:'arrow'}),'TPID',true,E('ArrowFunction')],
  [expr('ts.native_callable',{form:'function'}),'TPID',true,E('FunctionExpression')],
  [expr('ts.generator_expression'),'TPID',true,E('FunctionExpression')],
  [expr('ts.yield'),'TPID',true,E('YieldExpression')],
  [expr('ts.iife'),'TPID',true,E('CallExpression')],
  [expr('ts.iife_chain'),'TPID',true,E('CallExpression')],
  [expr('ts.await'),'TPID',true,E('AwaitExpression')],
  [stmt('ts.variable_group'),'TID',true,O('VariableStatement','declaration')],
  [stmt('ts.nested_function'),'TID',true,O('FunctionDeclaration','declaration')],
  [stmt('ts.native_expression_statement'),'TPID',true,O('ExpressionStatement','statement')],
  [stmt('ts.namespace'),'TPI',true,O('ModuleDeclaration','namespace')],
  [{op:'define',kind:'function',nativeGeneratorText:'authentic spelling'},'TPID',true,candidate('op','nativeGeneratorText','FunctionDeclaration','generator')],
  [{op:'define',kind:'class',nativeComputedText:'authentic spelling'},'TP',true,candidate('op','nativeComputedText','ClassDeclaration','class')],
  [stmt('ts.computed_member'),'TPI',false,undefined],
  [{op:'opaque',language:'ts',text:'authentic spelling'},'',true,undefined],
  [{kind:'opaque',language:'ts',text:'authentic spelling'},'',true,undefined],
  [{kind:'opaque',language:'py',text:'authentic spelling'},'',false,undefined],
  ...['==','!=','&','|','^','<<','>>','>>>','?',''].map(operator=>[expr('ts.binary_operator',{operator}),'V',false,undefined]),
  ...['ts.assignment_expression','ts.update_expression','ts.delete','ts.bitwise_not'].map(kind=>[expr(kind),'V',false,undefined]),
  [stmt('ts.operator_statement'),'V',false,undefined],
  [stmt('ts.throw'),'',false,undefined],
  [expr('ts.spread'),'',false,undefined],
  ...['ts.chain','ts.as','ts.satisfies','ts.angle','ts.non_null','ts.typeof','ts.instanceof','ts.in','ts.nullish','ts.object','ts.new','ts.any','ts.union','ts.type_literal','ts.array_hole','ts.binding_parameter','ts.parameter_property','literal'].map(kind=>[expr(kind),'',false,undefined]),
  // LIRA-234: only an own true marker on the actual native instanceof
  // classifies the new checked writing capability; older incidental fields
  // and malformed marker values do not change the literal vocabulary.
  [expr('ts.instanceof',{operator:'instanceof'}),'',false,undefined],
  [expr('ts.instanceof',{operator:'instanceof',barePredicateInstanceof:false}),'',false,undefined],
  [expr('ts.instanceof',{operator:'instanceof',barePredicateInstanceof:'true'}),'',false,undefined],
  [expr('ts.instanceof',{operator:'instanceof',barePredicateInstanceof:true,left:{kind:'ref',name:'x'},right:{kind:'ref',name:'Map'}}),'TP',false,undefined],
  [expr('literal',{barePredicateInstanceof:true}),'',false,undefined],
  ...['ts.for','ts.for_of','ts.signature','ts.type_alias','ts.interface','ts.expression'].map(op=>[stmt(op),'',false,undefined]),
  [{op:'define',kind:'class',text:'authentic spelling'},'',false,undefined],
  [{op:'define',kind:'function',text:'authentic spelling'},'',false,undefined],
  [{op:'unrecognized',nativeComputedText:'authentic spelling'},'TP',false,undefined],
  [{kind:'literal',nativeGeneratorText:'authentic spelling'},'TPID',false,undefined],
  [{op:'unrecognized',tsTrivia:{}},'T',false,undefined],
  [null,'',false,undefined],
];
test('native projection capability vocabulary keeps independent literal guards, candidates and cover eligibility',()=>{
 assert.equal(oldT,hasNativeDeclarationProjection);assert.equal(oldExpression,isNativeExpressionProjection);
 for(const [n,flags,cover,descriptor]of table){const label=JSON.stringify(n);assert.equal(mask(unit(n)),flags,label);assert.equal(mask(unit({foreign:[{nested:n}]})),flags,label);assert.equal(retainedNativeText(n),cover?'authentic spelling':undefined,label);assert.deepEqual(nativeCandidateDescriptor(n),descriptor,label);assert.equal(isNativeExpressionProjection(n),descriptor?.form==='kind',label);}
 const strict={module:{op:'module',name:'fixture',tsTrivia:{kind:'ts.trivia',gaps:[],covered:[]}},body:[]};assert.equal(mask(strict),'TP');assert.equal(nativeCandidateDescriptor(strict.module),undefined);assert.equal(retainedNativeText(strict.module),undefined);
 const realClass={op:'define',kind:'class',nativeComputedText:'authentic spelling',members:[{op:'ts.computed_member'}]};assert.equal(mask(unit(realClass)),'TPI');
 // Broad presence guards must remain broad, even if a candidate cannot emit.
 for(const text of [undefined,null,'',123]){const n={op:'define',kind:'class',nativeComputedText:text};assert.equal(mask(unit(n)),'TP');assert.equal(retainedNativeText(n),text);assert.deepEqual(nativeCandidateDescriptor(n),candidate('op','nativeComputedText','ClassDeclaration','class'));const f={op:'define',kind:'function',nativeGeneratorText:text};assert.equal(mask(unit(f)),'TPID');assert.equal(retainedNativeText(f),text);}
 const inherited=Object.create({nativeComputedText:'authentic spelling'});inherited.op='define';inherited.kind='class';assert.equal(mask(unit(inherited)),'');assert.equal(nativeCandidateDescriptor(inherited),undefined);assert.equal(retainedNativeText(inherited),'authentic spelling');
 const conflict={op:'ts.namespace',kind:'ts.await',text:'authentic spelling'};assert.equal(mask(unit(conflict)),'TPID');assert.deepEqual(nativeCandidateDescriptor(conflict),O('ModuleDeclaration','namespace'));assert.equal(retainedNativeText(conflict),'authentic spelling');
});
const samples=[
 ['export function f(){return `${"x"}`;}',[['/body/0/body/0/value','TemplateExpression']],['ts.template']],
 ['export const x=(+ /* covered */ "1");',[['/body/0/init','PrefixUnaryExpression']],['ts.unary_plus']],
 ['export const x=(1 /* covered */ % 2);',[['/body/0/init','BinaryExpression']],['ts.binary_operator']],
 ['export const x=(2**3);',[['/body/0/init','BinaryExpression']],['ts.binary_operator']],
 ['export const f=(async (x:number)=>x);',[['/body/0/init','ArrowFunction']],['ts.native_callable']],
 ['export const f=(function(x:number){return x;});',[['/body/0/init','FunctionExpression']],['ts.native_callable']],
 ['export function* f(){yield 1;}',[['/body/0','FunctionDeclaration'],['/body/0/body/0','ExpressionStatement'],['/body/0/body/0/value','YieldExpression']],['ts.generator','ts.native_expression_statement','ts.yield']],
 ['export const f=(function*(){yield 1;});',[['/body/0/init','FunctionExpression'],['/body/0/init/body/0','ExpressionStatement'],['/body/0/init/body/0/value','YieldExpression']],['ts.generator_expression','ts.native_expression_statement','ts.yield']],
 ['export const x=(function(){return 1;})();',[['/body/0/init','CallExpression'],['/body/0/init/callee','FunctionExpression']],['ts.iife','ts.native_callable']],
 ['export const x=(function(){return {a:1};})().a;',[['/body/0/init','CallExpression'],['/body/0/init/base','CallExpression'],['/body/0/init/base/callee','FunctionExpression']],['ts.iife_chain','ts.iife','ts.native_callable']],
 ['export async function f(x:Promise<number>){return await x;}',[['/body/0/body/0/value','AwaitExpression']],['ts.type.generic','ts.await']],
 ['export async function f(x:Promise<number>){await x;}',[['/body/0/body/0','ExpressionStatement'],['/body/0/body/0/value','AwaitExpression']],['ts.type.generic','ts.native_expression_statement','ts.await']],
 ['export class C{["x"]=1;}',[['/body/0','ClassDeclaration']],['ts.computed_member']],
 ['export const a=1,b=2;',[['/body/0','VariableStatement']],['ts.variable_group']],
 ['export function f(){function g(){return 1;}return g();}',[['/body/0/body/0','FunctionDeclaration']],['ts.nested_function']],
 ['export namespace N{export const x=1;}',[['/body/0','ModuleDeclaration']],['ts.namespace']],
];
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function actualDescriptors(n,path='',out=[]){if(n&&typeof n==='object'){const d=nativeCandidateDescriptor(n);if(d)out.push([path,d.syntax]);for(const[k,v]of Object.entries(n))actualDescriptors(v,path+'/'+k,out);}return out;}
test('all checked native candidate variants retain exact generated compiler map and ordered portable refusals',()=>{
 for(const [source,expected,blocked] of samples){const trip=roundTrip(source);assert.ok(trip.ok,source+JSON.stringify(trip.errors));const {before,after}=trip;assert.equal(hasNativeDeclarationProjection(before.ir),true,source);assert.deepEqual(actualDescriptors(before.ir),expected,source);assert.deepEqual(before.ir,after.ir,source);assert.deepEqual(before.links,after.links,source);assert.deepEqual(operations(before.ir),operations(after.ir),source);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(after.diagnostics),source);assert.throws(()=>emitTypeScript(before.ir),/Native projection requires compiler validation/);const report=keywordReport(before.ir);assert.deepEqual(report.targets.ts,[],source);for(const target of ['lira','py'])assert.deepEqual(report.targets[target].map(b=>b.keyword),blocked,source);
 const result=convert({from:'ts',source},{target:['ts','lira','py','json'],sourceMap:true});assert.deepEqual(result.files.map(f=>f.target),['ts','json'],source);const [generated,json]=result.files,doc=JSON.parse(json.code);assert.equal(doc.version,2);assert.deepEqual(importJSON(json.code).ir,before.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);for(const target of ['lira','py'])assert.deepEqual(result.issues.filter(i=>i.target===target&&i.blocking).map(i=>[i.keyword,i.path]),report.targets[target].map(b=>[b.keyword,b.path]),source);
 for(const [p]of expected){const d=nativeCandidateDescriptor(at(before.ir,p)),m=generated.map.find(m=>m.path===p);assert.ok(m,p);const text=at(before.ir,p)[d.field];assert.equal(text,source.slice(m.source.start,m.source.end),p);assert.equal(text,generated.code.slice(m.start,m.end),p);const bad=structuredClone(doc.ir);at(bad,p)[d.field]='';const rejected=emit(bad,'ts');assert.equal(rejected.code,null,p);if(!expected.some(([owner])=>p.startsWith(owner+'/')))assert.equal(rejected.errors[0].message,d.error,p);assert.equal(importJSON(JSON.stringify({version:2,ir:bad})).ir,null,p);assert.equal(serializeIR(bad).code,null,p);const inconsistent=structuredClone(doc.ir);at(inconsistent,p)[d.field]='999';assert.equal(emit(inconsistent,'ts').code,null,p);}
 }
 const shared=importTypeScript('export const x=1;').ir;assert.equal(JSON.parse(serializeIR(shared).code).version,1);assert.deepEqual(importJSON(serializeIR(shared).code).ir,shared);
});
test('old exact spellings retain explicit guarded versus raw and strict covered versus refused distinctions',()=>{
 for(const [source,kept]of [['export const x=(1 /* inside */ == 2);',false],['export const x=(1 /* inside */ % 2);',true],['export const x=(~ /* inside */ 2);',false],['export const x=(+ /* inside */ 2);',true],['export function f(x:number){return (x /* inside */ += 2);}',false],['export function f(x:number){return [ ... /* inside */ [x] ];}',false]]){
  const legacy=roundTrip(source);assert.ok(legacy.ok,source);assert.ok(legacy.code.includes('/* inside */'),source);const strict=roundTrip(source,undefined,{sourceTrivia:'preserve'});assert.equal(strict.ok,kept,source);if(kept){assert.equal(strict.before.ir.module.tsTrivia.covered.length,1);assert.equal(strict.code.match(/\/\* inside \*\//g).length,1);assert.equal(JSON.parse(serializeIR(strict.before.ir).code).version,3);}else{const error=strict.errors[0];assert.match(error.message,/internal comment/);assert.equal(source.slice(error.start,error.end),'/* inside */');}
 }
 // The older internal raw spelling helper is not the public checked API.
 // Do not silently widen raw guards here; the checked path still rejects forgery.
 const bad=importTypeScript('export const x=(1 == 2);').ir;bad.body[0].init.text='999';assert.match(emitTypeScript(bad),/export const x = \(999\);/);assert.equal(emit(bad,'ts').code,null);assert.equal(serializeIR(bad).code,null);
 for(const field of ['nativeComputedText','nativeGeneratorText','tsTrivia']){const forged=importTypeScript('export const x=1;').ir;forged.body[0][field]='wrong owner';assert.equal(hasNativeDeclarationProjection(forged),true);assert.equal(nativeCandidateDescriptor(forged.body[0]),undefined);assert.throws(()=>emitTypeScript(forged),/Native projection requires compiler validation/);assert.equal(emit(forged,'ts').code,null);assert.equal(serializeIR(forged).code,null);}
 const computed=importTypeScript('export class C{["x"]=1;}').ir;const portable=structuredClone(computed);delete portable.module.sourceKind;assert.throws(()=>emitPython(portable),/Native projection has no proven Python lowering/);
 // Old marker-absent decorative instanceof fields retain raw capability
 // and the exact older checked structural refusal, not the new marker gate.
 const predSource='function f(x:any){return (x instanceof Map);}';
 for(const options of [{},{sourceTrivia:'preserve'}]){
  const old=importTypeScript(predSource,undefined,options),version=options.sourceTrivia?3:2,message=options.sourceTrivia?'Native trivia structural candidate would change the IR':'Output would change the IR';
  for(const fields of [{text:'authentic spelling'},{operator:'instanceof'},{text:'x instanceof Map',operator:'instanceof'},{text:''},{operator:'other'},{text:null,operator:false}]){
   const ir=structuredClone(old.ir);Object.assign(ir.body[0].body[0].value,fields);
   const out=emit(ir,'ts');assert.equal(out.code,null);assert.equal(out.errors[0].message,message);assert.equal(serializeIR(ir).errors[0].message,message);assert.equal(importJSON(JSON.stringify({version,ir})).errors[0].message,message);
   if(!options.sourceTrivia)assert.equal(emitTypeScript(ir),emitTypeScript(old.ir));
  }
  const forged=structuredClone(old.ir);forged.body[0].body[0].value.barePredicateInstanceof=false;
  assert.equal(emit(forged,'ts').errors[0].message,options.sourceTrivia?'Invalid strict TypeScript trivia profile':'Bare predicate instanceof requires strict TypeScript trivia');assert.equal(serializeIR(forged).code,null);
 }
 const grouped=importTypeScript('export const a=1,b=2;').ir;assert.deepEqual(expressionTypes(grouped),{});const ordinary=importTypeScript('export const x=1;').ir;assert.notEqual(Object.keys(expressionTypes(ordinary)).length,0);
 const strict=roundTrip('/** doc */\nexport namespace N{\n/** nested */\nexport const x=1;} // end',undefined,{sourceTrivia:'preserve'});assert.ok(strict.ok,JSON.stringify(strict.errors));assert.equal(strict.before.ir.module.tsTrivia.covered.length,1);assert.equal(strict.code.match(/\/\*\* nested \*\//g).length,1);assert.equal(strict.before.ir.module.tsTrivia.gaps[0].parts[0].form,'doc');const doc=JSON.parse(serializeIR(strict.before.ir).code);assert.equal(doc.version,3);assert.equal(importJSON(JSON.stringify({...doc,version:2})).ir,null);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,strict.before.ir);
 const forged=structuredClone(doc);forged.ir.module.tsTrivia.covered[0].owner='/body/0/body/0';assert.equal(importJSON(JSON.stringify(forged)).ir,null);
});
