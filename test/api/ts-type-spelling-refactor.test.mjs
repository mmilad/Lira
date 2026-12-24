// LIRA-161: literal writer expectations from the existing TypeScript spelling contract.
// Extraction only; compiler-origin uncertainty and diagnostic decisions remain separate.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emitTsType as compatType,emitNativeTypeMember as compatMember,emitNativeHeritageEntry as compatHeritage} from '../../tools/emitters.mjs';
import {emitTsType,emitNativeTypeMember,emitNativeHeritageEntry,emitNativeTypeParameters,emitNativeTypeMembers,emitNativeInterfaceHeritage,emitNativeTypeArgs,emitTsTypeParams,nativeNameSpelling} from '../../tools/bidirectional/ts-type-spelling.mjs';
import {convert,roundTrip} from '@mmilad/lira/typescript';
import {importTypeScript,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mjs';
import {fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const kind=(kind,props={})=>({kind,...props});
const list=element=>kind('list',{element});
const union=(...types)=>kind('ts.union',{types});
const inter=(...types)=>kind('ts.intersection',{types});
const tuple=(...elements)=>kind('ts.tuple',{elements});
const named=(name)=>kind('named',{name});
const opaque=text=>kind('opaque',{language:'ts',text});
const parameter=(name,type,extra={})=>({name,type,...extra});
const structural=(members)=>kind('ts.type_literal',{members});
const prop=(name,type,extra={})=>kind('ts.property_signature',{name,type,...extra});
const callback=(params,returns,extra={})=>kind('ts.function',{params,returns,...extra});
const error=(fn,input,wanted)=>assert.throws(()=>fn(input),e=>e.message===wanted,JSON.stringify(input));

test('pure TS type spelling preserves grouped shared and native types and stable compatibility imports',()=>{
 assert.equal(compatType,emitTsType);assert.equal(compatMember,emitNativeTypeMember);assert.equal(compatHeritage,emitNativeHeritageEntry);
 const rows=[
  [null,'void'],[undefined,'void'],['number','number'],['string','string'],['boolean','boolean'],['null','null'],[named('T'),'T'],
  [opaque('typeof Root.member'),'typeof Root.member'],[list(opaque('conditional')), '(conditional)[]'],
  [kind('nullable',{inner:'number'}),'number | null'],[kind('nullable',{inner:union('A','B')}),'(A | B) | null'],
  [list(kind('nullable',{inner:'number'})),'(number | null)[]'],[list(union('A','B')),'(A | B)[]'],[list(inter('A','B')),'(A & B)[]'],
  [list(kind('ts.keyof',{type:'T'})),'(keyof T)[]'],[list(kind('ts.readonly',{element:'T'})),'(readonly T[])[]'],
  [kind('map',{key:'string',value:list('number')}),'Record<string, number[]>'],
  [kind('function',{params:['number','string'],returns:'boolean'}),'((p0: number, p1: string) => boolean)'],
  [kind('record',{fields:[{name:'a',type:'number'},{name:'b',type:'string'}]}),'{ a: number; b: string }'],
  ...['any','unknown','undefined','object','never','symbol','bigint'].map(k=>[kind('ts.'+k),k]),
  [kind('ts.literal',{form:'string',text:"'headers'"}),"'headers'"],[kind('ts.literal',{form:'number',text:'-0x10'}),'-0x10'],
  [kind('ts.literal',{form:'bigint',text:'-2n'}),'-2n'],[kind('ts.literal',{form:'boolean',text:'true'}),'true'],[kind('ts.literal',{form:'template',text:'`hi`'}),'`hi`'],
  [tuple({type:'number'},{label:'名',type:'string',optional:true},{label:'rest',type:list('boolean'),rest:true}),'[number, 名?: string, ...rest: boolean[]]'],
  [tuple({type:'number',optional:true},{type:list('string'),rest:true}),'[number?, ...string[]]'],[tuple(),'[]'],
  [list(kind('ts.readonly_tuple',{type:tuple({type:'number'})})),'(readonly [number])[]'],
  [kind('ts.indexed',{object:kind('ts.paren',{type:inter('A','B')}),index:kind('ts.literal',{form:'string',text:'"x"'})}),'(A & B)["x"]'],
  [kind('ts.generic',{name:'Array',args:[kind('ts.paren',{type:inter('A','B')})]}),'Array<(A & B)>'],
  [kind('ts.predicate',{parameter:'x',type:'string'}),'x is string'],[kind('ts.predicate',{parameter:'x',asserts:true}),'asserts x'],
  [kind('ts.predicate',{receiver:true,asserts:true,type:'T'}),'asserts this is T'],
  [callback([parameter('this','T'),parameter('x','U',{optional:true}),parameter('rest',list('T'),{rest:true})],'U',{typeParameters:[{name:'T',constraint:{kind:'ts.object'}},{name:'U',default:'T'}]}),'<T extends object, U = T>(this: T, x?: U, ...rest: T[]) => U'],
  [list(callback([parameter('x','number')],'string')),'((x: number) => string)[]'],
  [structural([prop('x','number',{optional:true,readonly:true})]),'{\n  readonly x?: number;\n}'],[structural([]),'{}'],
 ];for(const [input,expected]of rows)assert.equal(emitTsType(input),expected,JSON.stringify(input));
 // The old raw fallback does not invent an unknown type's meaning. Preserve
 // object identity rather than changing the public checked refusal contract.
 const unknown={kind:'unrecognized'};assert.equal(emitTsType(unknown),unknown);
 for(const name of ['x','名','é','$value','a\u200Cb','this'])assert.equal(nativeNameSpelling(name),true,name);
 for(const name of ['', 'A.B','1a','a-b','\u200Ca'])assert.equal(nativeNameSpelling(name),false,name);
});
test('type-only member, heritage, generic list and predicate shape checks preserve exact text and error messages',()=>{
 const mem=[prop('名','number',{readonly:true,optional:true}),kind('ts.index_signature',{parameter:parameter('key','string'),type:'T',readonly:true}),kind('ts.method_signature',{name:'map',optional:true,typeParameters:[{name:'U',constraint:'T'}],params:[parameter('this','T'),parameter('x','U')],returns:'U'}),kind('ts.call_signature',{params:[parameter('x','T')],returns:'T'}),kind('ts.construct_signature',{typeParameters:[{name:'T'}],params:[parameter('x','T')],returns:kind('ts.object')}),opaque('get x(): number;')];
 const printed=['readonly 名?: number;','readonly [key: string]: T;','map?<U extends T>(this: T, x: U): U;','(x: T): T;','new <T>(x: T): object;','get x(): number;'];assert.deepEqual(mem.map(emitNativeTypeMember),printed);assert.equal(emitNativeTypeMembers(mem),'{\n'+printed.map(x=>'  '+x).join('\n')+'\n}');
 assert.equal(emitNativeHeritageEntry({name:'Base',args:['T']}),'Base<T>');assert.equal(emitNativeHeritageEntry(opaque('N.Base<T>')),'N.Base<T>');assert.equal(emitNativeInterfaceHeritage([{name:'Base',args:['T']},{name:'Empty'}]),' extends Base<T>, Empty');
 assert.equal(emitNativeTypeParameters([{name:'T',constraint:union('A','B'),default:'A'},{name:'U'}]),'<T extends A | B = A, U>');assert.equal(emitNativeTypeArgs([{type:'T'},{type:list('U')}]),'<T, U[]>');assert.equal(emitTsTypeParams({typeParams:['T','U'],typeBounds:[{constraint:'object'},{default:'T'}]}),'<T extends object, U = T>');assert.equal(emitTsTypeParams({typeParams:[]}), '');
 for(const f of [emitNativeTypeArgs,emitNativeTypeParameters,emitNativeInterfaceHeritage])assert.equal(f(undefined),'');
 const badTypes=[
  [kind('ts.literal',{form:'number',text:'1 + 2'}),'Invalid native literal type'],[inter('A'),'Intersection needs two or more operand types'],
  [kind('ts.tuple',{elements:null}),'Tuple needs ordered elements'],[tuple({type:'T',extra:true}),'Invalid tuple element'],[tuple({label:'a.b',type:'T'}),'Invalid tuple label'],[tuple({type:'T',optional:true,rest:true}),'Invalid unnamed tuple modifiers'],
  [kind('ts.readonly_tuple',{type:'T'}),'Readonly tuple requires a tuple operand'],[structural('wrong'),'Native structural type needs ordered members'],[kind('ts.type_literal',{members:[],extra:true}),'Invalid native type literal'],
  [callback([parameter('this','T',{optional:true})],'T'),'Invalid native function type parameter'],[callback([],null),'Native function type needs parameters and return type'],[kind('ts.predicate',{receiver:true,parameter:'x',type:'T'}),'A type predicate names one parameter or the receiver, and has a type unless it asserts'],[kind('ts.predicate',{parameter:'x'}),'A type predicate names one parameter or the receiver, and has a type unless it asserts'],
 ];for(const [input,msg]of badTypes)error(emitTsType,input,msg);
 for(const [input,msg]of [[null,'Invalid native type member'],[prop('x','T',{readonly:false}),'Invalid native property signature'],[kind('ts.index_signature',{parameter:parameter('this','T'),type:'T'}),'Invalid native index signature'],[kind('ts.method_signature',{name:'x.y',params:[],returns:'T'}),'Invalid native callable signature'],[kind('unknown'),'Unsupported native type member']])error(emitNativeTypeMember,input,msg);
 error(emitNativeHeritageEntry,{name:'N.Base',args:['T']},'Invalid native interface heritage');error(emitNativeHeritageEntry,{name:'Base',args:[]},'Invalid native interface heritage');error(emitNativeInterfaceHeritage,[],'Native interface heritage needs ordered entries');error(emitNativeTypeArgs,[],'Invalid generic type arguments');error(emitNativeTypeArgs,[{type:'T',extra:true}],'Invalid generic type arguments');error(emitNativeTypeParameters,[],'Native type parameters need an ordered nonempty list');error(emitNativeTypeParameters,[{name:'N.T'}],'Invalid native type parameter');
});
test('checked type source retains native diagnostic excerpts, type-only facts and source spans after spelling extraction',()=>{
 const source='interface Base<T> {x:T;} export interface I<T extends object, U=T> extends Base<T> { readonly 名?: U; map?<V>(this: I<T,U>, ...rest:V[]):V; }';const t=roundTrip(source);assert.ok(t.ok,JSON.stringify(t.errors));assert.deepEqual(t.before.ir,t.after.ir);assert.deepEqual(t.before.links,t.after.links);assert.deepEqual(operations(t.before.ir),operations(t.after.ir));assert.deepEqual(fingerprint(t.before.diagnostics),[]);const doc=JSON.parse(serializeIR(t.before.ir).code);assert.equal(doc.version,2);assert.deepEqual(importJSON(JSON.stringify(doc)).ir,t.before.ir);assert.equal(importJSON(JSON.stringify({...doc,version:1})).ir,null);
 const r=convert({from:'ts',source},{target:['ts','json','lira','py'],sourceMap:true});assert.deepEqual(r.files.map(f=>f.target),['ts','json']);const p='/body/1/members/0',span=t.before.spans[p];assert.equal(source.slice(span.start,span.end),'readonly 名?: U;');assert.ok(r.issues.some(i=>i.target==='lira'&&i.blocking));assert.ok(r.issues.some(i=>i.target==='py'&&i.blocking));
 const dep='export interface B<T extends object>{x:T;} export const original={a:1}; export function create(){return original;}';
 for(const [code,excerpt]of [['import {B} from "./dep.js"; export interface I extends B<number|string>{}', 'number|string'],['import {create} from "./dep.js"; const local=create(); export interface I<T extends typeof local = number|string>{x?:T;}', 'number|string']]){
  const files={'dep.ts':dep,'use.ts':code};const m=measureProject(files,{compiler:{packageType:'module'}});assert.ok(m.files.every(f=>f.roundTrip==='equal'));assert.equal(m.diagnostics.raw.status,'equal');assert.equal(m.graphRoundTrip.status,'equal');assert.ok(m.diagnostics.original.diagnostics.some(d=>d.code===2344&&d.text===excerpt));
 }
 const strict=roundTrip('/** exact type */\nexport type T=readonly [number];',undefined,{sourceTrivia:'preserve'});assert.ok(strict.ok,JSON.stringify(strict.errors));assert.equal(strict.before.ir.module.tsTrivia.gaps[0].parts[0].form,'doc');assert.equal(JSON.parse(serializeIR(strict.before.ir).code).version,3);
});
