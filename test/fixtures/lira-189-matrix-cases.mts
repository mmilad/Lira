// Authored bounded routing fixtures. Case IDs are inventory references, not
// evidence/attestation rows. Each example exercises only this explicit form.
import type { NativeCompilerOptions } from "../../api/typescript.mts";

export interface MatrixCase {
  id: string;
  cases: string[];
  source: string;
  kinds: string[];
  sourceTrivia?: "preserve";
  opaque?: boolean;
}

export interface MatrixProject {
  id: string;
  cases: string[];
  entry: string;
  sources: Record<string, string>;
  metadata?: Record<string, string>;
  compiler?: Partial<NativeCompilerOptions>;
  resolution?: "NodeNext-declarations";
  diagnostics: number[];
  bindings: Record<string, unknown>[];
}

export interface MatrixJsonCase {
  id: string;
  cases: string[];
  text?: string;
  nativeSource?: string;
  version?: number;
  code?: string;
  refused?: boolean;
}

const f = (id: string, cases: string, source: string, kinds: string, extra: { sourceTrivia?: "preserve"; opaque?: boolean } = {}): MatrixCase =>
  ({ id, cases: cases ? cases.split(" ") : [], source, kinds: kinds.split(" "), ...extra });
export const cases: MatrixCase[] = [
 f("lexical", "LEX-01.identifier-unicode LEX-01.unicode-range LEX-01.crlf-range LEX-01.string-literal LEX-01.numeric-literal LEX-01.boolean-null API-02.utf16-spans", "const café = \"😀\";\r\nconst flag=true;\r\nconst n=4;\r\nconst empty=null;\r\n", "StringLiteral Identifier"),
 f("nested-doc", "LEX-03.comments LEX-03.jsdoc","export function f(){\n // note\n /** docs */\n function nested(){return 1}\n return nested()\n}","FunctionDeclaration",{sourceTrivia:"preserve"}),
 f("ordinary-binding","BIND-01.const BIND-01.let BIND-01.assignment BIND-01.multi-declarator BIND-01.capture BIND-01.var BIND-01.lexical-shadowing","export function f(){var v=1; const left=1,right=2; let n=left; n=right; {let n=3; v=n;} return ()=>n+v;}","VariableDeclaration ArrowFunction BinaryExpression"),
 f("patterns","BIND-02.array-binding BIND-02.object-binding BIND-02.defaults BIND-02.rest BIND-02.nested BIND-02.alias BIND-02.destructured-parameter","export function f({a:alias=1}:{a?:number},rows:number[][]){const [first,...rest]=rows;const {a:{b}}={a:{b:alias}};return [first,rest,b];}","ArrayBindingPattern ObjectBindingPattern"),
 f("loops","BIND-02.for-of-const-pattern BIND-02.for-of-let-pattern STMT-02.c-style-for STMT-02.break-continue","export function f(rows:number[][]){let n=0;for(let [x] of rows){n=n+x;}for(const [y] of rows){n=n+y;}for(let i=0;i<3;i++){if(i===1)continue;if(i===2)break;n=n+i;}return n;}","ForOfStatement ForStatement ContinueStatement BreakStatement"),
 f("ordinary-callable","FUNC-01.function FUNC-01.plain-parameter FUNC-01.return-inference FUNC-03.expression-arrow FUNC-03.block-arrow FUNC-03.ordinary-function-expression FUNC-03.iife FUNC-03.arguments FUNC-03.self-recursion","export function f(x:number){const a=(y:number)=>y+1;const b=(y:number)=>{return y+1;};const c=function recur(n:number):number{return n?recur(n-1):arguments.length;};return (function(n:number){return a(n)+b(n)+c(n);})(x);}","FunctionDeclaration FunctionExpression ArrowFunction CallExpression"),
 f("class","FUNC-01.method FUNC-01.constructor FUNC-01.getter FUNC-01.setter CLASS-01.instance-field CLASS-01.static-field CLASS-01.method CLASS-01.accessor CLASS-01.constructor","export class C { static count=0; private value:number; constructor(x:number){this.value=x;} get size(){return this.value;} set size(x:number){this.value=x;} method(){return this.size;} }","ClassDeclaration PropertyDeclaration Constructor GetAccessor SetAccessor MethodDeclaration"),
 f("generic-class","CLASS-02.generic-class CLASS-02.plain-heritage CLASS-02.super-constructor CLASS-02.super-method","class Base { method(){return 1;} } export class C<T> extends Base { constructor(){super();} method(){return super.method();} }","ClassDeclaration HeritageClause CallExpression"),
 f("parameter-property","FUNC-02.parameter-property","export class C {constructor(public readonly value:number){} }","Constructor Parameter"),
 f("computed-member","CLASS-01.computed-member","const key='value';export class C { [key](){return 1;} }","ComputedPropertyName MethodDeclaration"),
 f("async","FUNC-05.async-function FUNC-05.await-expression FUNC-05.async-arrow","export async function f(x:number){const g=async (y:number)=>await Promise.resolve(y);return await g(x);}","FunctionDeclaration ArrowFunction AwaitExpression"),
 f("generator","FUNC-06.generator-function FUNC-06.yield FUNC-06.yield-star","export function* f(){yield 1;yield* [2,3];return 4;}","FunctionDeclaration YieldExpression"),
 f("primitive-types","TYPE-01.primitives TYPE-01.any TYPE-01.unknown TYPE-01.undefined TYPE-01.never-symbol-bigint TYPE-01.object-keyword TYPE-01.union TYPE-01.nullable","export type T=number|string|boolean|null|undefined;export type A=any;export type U=unknown;export type N=never;export type S=symbol;export type B=bigint;export type O=object;","TypeAliasDeclaration UnionType"),
 f("tuple-types","TYPE-02.literal-type TYPE-02.tuple TYPE-02.labelled-tuple TYPE-02.optional-rest-tuple TYPE-02.intersection TYPE-02.readonly-tuple","export type T=readonly [first:1,second?:string,...rest:number[]];export type X={a:number}&{b:string};","TupleType NamedTupleMember IntersectionType LiteralType"),
 f("aliases","TYPE-03.type-alias TYPE-03.generic-alias TYPE-03.recursive-alias TYPE-01.generic-reference","export type Box<T>={value:T};export type Tree={next?:Tree};export type Num=Box<number>;","TypeAliasDeclaration TypeReference"),
 f("interfaces","TYPE-04.generic-interface TYPE-04.parameterized-heritage TYPE-04.index-signature TYPE-04.member-signature TYPE-04.call-signature TYPE-04.construct-signature TYPE-04.type-literal","interface Base<T>{value:T;}export interface More<T> extends Base<T>{[key:string]:any; (x:T):T;new(x:T):More<T>;method(x:T):T;}export type Obj={x:number};","InterfaceDeclaration HeritageClause IndexSignature MethodSignature CallSignature ConstructSignature TypeLiteral"),
 f("function-types","TYPE-05.function-type TYPE-05.callback-union TYPE-05.generic-function-type","export type Callback=((x:number)=>string)|((x:string)=>number);export type Generic=<T>(this:{a:T},...items:T[])=>T;","FunctionType UnionType"),
 f("type-computations","TYPE-06.keyof TYPE-06.indexed-access TYPE-06.conditional TYPE-06.infer TYPE-06.mapped","export type C<T> = T extends infer X ? X : never;export type M<T> = {[K in keyof T]?:T[K]};","ConditionalType InferType MappedType IndexedAccessType TypeOperator"),
 f("assertions","TYPE-07.as-assertion TYPE-07.angle-assertion TYPE-07.satisfies TYPE-07.non-null TYPE-07.const-assertion","export function f(x:unknown){const a=x as string;const b=<string>x;const c={n:1} satisfies {n:number};return [a!,b,c,{n:1} as const];}","AsExpression TypeAssertionExpression SatisfiesExpression NonNullExpression"),
 f("operators","EXPR-01.arithmetic EXPR-01.strict-equality EXPR-01.relational EXPR-01.logical EXPR-01.unary EXPR-01.conditional EXPR-01.template EXPR-01.loose-equality EXPR-05.bitwise EXPR-05.remainder-power","export function f(a:number,b:number){const n=-a+b*2;return [n===b,a>b,a>0&&b>0,a?b:0,\x60v=\x24{a}\x60,a==b,a|b,a%b,a**b];}","BinaryExpression PrefixUnaryExpression ConditionalExpression TemplateExpression"),
 f("chain","EXPR-02.member EXPR-02.call EXPR-02.index EXPR-02.optional-chain EXPR-02.computed-receiver EXPR-02.grouped-optional-call EXPR-02.optional-index-effects","export function f(o:any,i:number){return [(o[i]?.m)?.(),o?.[i++],o.m()];}","PropertyAccessExpression ElementAccessExpression CallExpression PostfixUnaryExpression"),
 f("generic-spread","EXPR-04.generic-call EXPR-04.generic-new EXPR-04.spread-args EXPR-04.spread-array EXPR-04.object-spread EXPR-04.computed-object-key EXPR-04.shorthand","function id<T>(v:T){return v;}class C<T>{constructor(v:T){}}export function f(values:number[],key:string){const value=id<number>(1);const c=new C<number>(value);return [Math.max(...values),[...values],{...c,[key]:value,value}];}","CallExpression NewExpression SpreadElement SpreadAssignment ComputedPropertyName ShorthandPropertyAssignment"),
 f("native-operators","EXPR-05.nullish EXPR-05.in EXPR-05.delete EXPR-05.update-expression EXPR-05.compound-assignment-expression","export function f(x:any){let n=1;n+=2;return [x??0,'a' in x,delete x.a,n++];}","BinaryExpression DeleteExpression PostfixUnaryExpression"),
 f("flow","STMT-01.return STMT-01.arbitrary-throw STMT-01.call-statement STMT-01.assign STMT-01.set STMT-01.update STMT-02.if-else STMT-02.while","export function f(x:any){let n=0;while(n<2){n++;}if(x){x.a=n;x.m();}else{throw 1;}n=2;return n;}","ReturnStatement ThrowStatement WhileStatement IfStatement"),
 f("opaque-fallback","STMT-03.do-while API-02.opaque-unverified","export function f(){do {} while(false);}","DoStatement",{opaque:true}),
 f("namespace","DECL-01.namespace TYPE-03.type-namespace-merge","export type T={x:number};export namespace T {export function value(){return 1;}}","TypeAliasDeclaration ModuleDeclaration"),
 f("hoisting","BIND-01.hoisting-tdz","export function f(){ const before=typeof late; let late=1;return g()+before; function g(){return 2;} }","TypeOfExpression FunctionDeclaration"),
 f("computed-binding","BIND-03.computed-binding-key","export function f(key:string,source:Record<string,number>){const {[key]:value}=source;return value;}","ObjectBindingPattern ComputedPropertyName"),
 f("overload","FUNC-01.overload","export function f(x:string):string;export function f(x:number):number;export function f(x:string|number){return x;}","FunctionDeclaration UnionType"),
 f("generator-abrupt","FUNC-06.generator-abrupt-completion","export function* f(){try{yield 1;return 2;}finally{throw 3;}}","YieldExpression TryStatement ThrowStatement ReturnStatement"),
 f("abstract-readonly","CLASS-01.visibility-readonly-abstract","export abstract class C {protected readonly value=1; abstract f():number;private helper(){return this.value;}}","ClassDeclaration PropertyDeclaration MethodDeclaration"),
 f("group-boundary","EXPR-02.group-boundary","export function f(x:any){return [(x?.a).b,(x?.m)()];}","ParenthesizedExpression PropertyAccessExpression CallExpression"),
 f("type-tests","EXPR-03.typeof-tdz-undeclared EXPR-03.instanceof-hasinstance","class C {static [Symbol.hasInstance](x:any){return x===1;}}export function f(x:any){const a=typeof missing;const b=typeof late;let late=0;return [a,b,x instanceof C];}","TypeOfExpression BinaryExpression ComputedPropertyName"),
 f("expression-statement","STMT-01.expression-statement","export function f(o:any){(o.x+1);o?.m?.();return o.x;}","ExpressionStatement CallExpression"),
 f("scoped-lexical","API-02.lexical-target API-02.lexical-capture","const inner=(x:number)=>(x:number)=>x;const outer=(x:number)=>(y:number)=>x+y;class A{method(){return this;}}class B{method(){return this;}}","ArrowFunction ClassDeclaration MethodDeclaration"),
 f("per-iteration","STMT-02.per-iteration-let","export function capture(){const fs:(()=>number)[]=[];for(let i=1;i<4;i++){fs.push(()=>i);}for(let i=7;i<8;i++){fs.push(()=>i);}const out:number[]=[];for(const f of fs){out.push(f());}return out;}","ForStatement ForOfStatement ArrowFunction"),
 f("stable-symbols","API-02.stable-symbols","export function outer(x:number){const value=x+1;return ()=>value;}","ArrowFunction FunctionDeclaration"),
 f("stable-symbols-edited","","function helper(){return 0;}export function outer(x:number){const pad=0;const value=x+1;return ()=>value;}","ArrowFunction FunctionDeclaration"),
 f("authentic-facts","API-02.authentic-facts",'declare function log(v: unknown):void;function show(name:string,n:number){log(name);log(n+1);log("literal");}function pass(g:(x:number)=>number,v:number){return g(v);}const relay=(y:number)=>Math.abs(y);class K{k:number=1;run(){log(this.k);}}',"CallExpression ClassDeclaration ArrowFunction"),
 f("callback-binders","TYPE-05.callback-default-rest-this","export type Fn=<T extends object,U=T>(this:T,x?:U,...rest:U[])=>T;","FunctionType TypeParameter Parameter"),


];
export const projects: MatrixProject[] = [
 {id:"resolved-named-type",cases:["MOD-01.named-import-alias","MOD-01.emitted-js-mjs","MOD-02.type-only-clause","MOD-02.type-only-item","MOD-03.local-export-alias","MOD-03.named-reexport","API-03.exact-native-declaration","API-03.type-value-lanes","MOD-02.type-value-lanes"],entry:"use.mts",sources:{
  "source.ts":"export function id(x:number){return x;} export interface T {x:number;} export {id as local};",
  "middle.ts":"export {id as run,type T} from './source.js';",
  "use.mts":"import {run as f,type T} from './middle.js'; import type {T as Other} from './source.js'; import {local} from './source.js'; export const value:T={x:f(local(1))};"
 },diagnostics:[],bindings:[
  {from:"use.mts",name:"f",state:"linked",status:"verified",file:"source.ts",text:"export function id",typeOnly:false},
  {from:"use.mts",name:"T",state:"linked",status:"verified",file:"source.ts",text:"export interface T",typeOnly:true},
  {from:"use.mts",name:"Other",state:"linked",status:"verified",file:"source.ts",text:"export interface T",typeOnly:true},
  {from:"use.mts",name:"local",state:"linked",status:"verified",file:"source.ts",text:"export function id",typeOnly:false},
 ]},
 {id:"namespace-target",cases:["MOD-01.namespace-import","MOD-03.namespace-reexport","API-03.namespace-module"],entry:"use.ts",sources:{
  "dep.ts":"export function f(){return 1;}",
  "barrel.ts":"export * as ns from './dep.js';",
  "use.ts":"import {ns} from './barrel.js';import * as other from './dep.js';export const x=ns.f()+other.f();"
 },diagnostics:[],bindings:[{from:"use.ts",name:"ns",state:"linked",status:"verified",module:"dep.ts"},{from:"use.ts",name:"other",state:"linked",status:"verified",module:"dep.ts"}]},
 {id:"missing",cases:["MOD-06.omitted-dependency","API-03.missing-decoy-case-ambiguity"],entry:"use.ts",sources:{"use.ts":"import {f} from './gone.js';","decoy.ts":"export function f(){return 1;}"},
 diagnostics:[2307],bindings:[{from:"use.ts",name:"f",state:"edge-unresolved",status:"missing"}]},
 {id:"ambiguous",cases:["MOD-03.star-reexport","MOD-03.ambiguity"],entry:"use.ts",sources:{
  "x.ts":"export function f(){return 1;}","y.ts":"export function f(){return 2;}","barrel.ts":"export * from './x.js';export * from './y.js';","use.ts":"import {f} from './barrel.js';"
 },diagnostics:[2308],bindings:[{from:"use.ts",name:"f",state:"ambiguous",status:"unverified"}]},
 {id:"cycle",cases:["MOD-03.cycles"],entry:"use.ts",sources:{"a.ts":"export * from './b.js';export function a(){return 1;}","b.ts":"export * from './a.js';export function b(){return 2;}","use.ts":"import {a,b} from './b.js';"},
 diagnostics:[],bindings:[{from:"use.ts",name:"a",state:"linked",status:"verified",file:"a.ts",text:"export function a"},{from:"use.ts",name:"b",state:"linked",status:"verified",file:"b.ts",text:"export function b"}]},
 {id:"package-declarations",cases:["MOD-06.package-type","MOD-06.package-exports","MOD-06.declaration-files"],entry:"app.mts",resolution:"NodeNext-declarations",metadata:{
  "node_modules/pkg/package.json":'{"name":"pkg","type":"module","exports":{"./sub":{"import":{"types":"./types/esm.d.mts"}}}}'
 },sources:{"app.mts":"import {id,type T} from 'pkg/sub';","node_modules/pkg/types/esm.d.mts":"export function id(n:number):number; export type T=number;","node_modules/pkg/sub.d.ts":"export function id(n:string):string;"},
 diagnostics:[],bindings:[
 {from:"app.mts",name:"id",state:"linked",status:"verified",file:"node_modules/pkg/types/esm.d.mts",text:"export function id",declarationOnly:true},
 {from:"app.mts",name:"T",state:"linked",status:"verified",file:"node_modules/pkg/types/esm.d.mts",text:"export type T",typeOnly:true,declarationOnly:true}
 ]},
 {id:"ambient-module",cases:["MOD-06.ambient-module","API-03.external-ambient"],entry:"app.mts",resolution:"NodeNext-declarations",sources:{"app.mts":"import {id} from 'pkg';","ambient.d.ts":'declare module "pkg" { export function id(n:number):number; }'},
 diagnostics:[],bindings:[{from:"app.mts",name:"id",state:"linked",status:"verified",file:"ambient.d.ts",text:"export function id",ambient:true,declarationOnly:true}]},
 {id:"contained-declaration",cases:["API-03.contains-native-declaration"],entry:"use.mts",sources:{"dep.ts":"export const answer=42;","use.mts":"import {answer} from './dep.js';"},
 diagnostics:[],bindings:[{from:"use.mts",name:"answer",state:"linked",status:"verified",file:"dep.ts",text:"answer",relation:"contains"}]},
 {id:"compiler-config",cases:["API-04.compiler-config-variants"],entry:"use.mts",metadata:{"package.json":'{"type":"commonjs"}'},compiler:{strict:false,verbatimModuleSyntax:true},sources:{"dep.ts":"export function f(){return 1;}","use.mts":"import {f} from './dep.js';"},
 diagnostics:[1287],bindings:[{from:"use.mts",name:"f",state:"linked",status:"verified",file:"dep.ts",text:"export function f"}]},
 {id:"extensionless-declarations",cases:["API-04.diagnostic-equivalence"],entry:"use.mts",resolution:"NodeNext-declarations",sources:{"dep.ts":"export function f(){return 1;}","use.mts":"import {f} from './dep';"},
 diagnostics:[2835],bindings:[{from:"use.mts",name:"f",state:"edge-unresolved",status:"missing"}]},
 {id:"extensionless",cases:["API-03.nodenext-extensionless","API-04.graph-native-separate"],entry:"use.mts",sources:{"dep.ts":"export function f(){return 1;}","use.mts":"import {f} from './dep';"},
 diagnostics:[2835],bindings:[{from:"use.mts",name:"f",state:"linked",status:"mismatch"}]},
];

// The source-derived opaque control is obtained through the legacy reader,
// then its input digest is also pinned so altered derivation cannot self-certify.
const oldEquality={version:1,ir:{module:{op:"module",name:"input",sourceKind:"script"},body:[
 {op:"define",kind:"function",name:"check",modifiers:{},params:[{name:"x",type:"Number"}],returns:null,
  body:[{op:"return",value:{kind:"binary",op:"==",left:{kind:"ref",name:"x"},right:{kind:"literal",type:"number",value:0}}}]}]}};
export const jsonCases: MatrixJsonCase[] = [
 {id:"malformed-json",cases:["API-01.malformed-json"],text:"{broken",refused:true},
 {id:"unknown-version",cases:["API-01.versioned-schema"],text:JSON.stringify({version:99,ir:oldEquality.ir}),code:"unsupported-ir-version",refused:true},
 {id:"legacy-equality",cases:["API-01.legacy-v1"],text:JSON.stringify(oldEquality),code:"legacy-equality",refused:true},
 {id:"opaque-downgrade",cases:["API-01.explicit-migration-refusal"],nativeSource:"export function f(){do {} while(false);}",version:1,code:"unsupported-ir-version",refused:true},
 {id:"previous-reader-opaque",cases:["API-01.previous-v2-reader"],nativeSource:"export function f(){do {} while(false);}",version:2,refused:false},
 {id:"previous-reader-tuple",cases:[],nativeSource:"export type Pair=[first:number,second?:string];",version:2,refused:false},
 {id:"previous-reader-new",cases:[],nativeSource:"export function f(){function nested(){return 1;}return nested();}",version:2,refused:false},

];
