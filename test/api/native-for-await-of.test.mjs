// LIRA-288: finite retained standard typed async iteration, not sync lowering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mts';
import {nativeForAwaitReadMode,nativeForInReadMode,nativeDoWhileReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "base": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "awaited": "type Sink=(n:number)=>Promise<void>;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<void> {for await(const n of items){await hit(n);}}\n",
  "o": "export function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\n",
  "f": "export function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\n",
  "d": "export function repeat(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\n",
  "mixed": "export function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\nexport function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\nexport function repeat(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\ntype Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "reverse": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\nexport function repeat(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\nexport function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\nexport function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\n",
  "string": "type Sink=(n:string)=>void;\nexport async function run(items:AsyncIterable<string>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "boolean": "type Sink=(n:boolean)=>void;\nexport async function run(items:AsyncIterable<boolean>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "alias": "type Source=AsyncIterable<number>;\ntype Sink=(n:number)=>void;\nexport async function run(items:Source,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n"
};
// Actual pre-change docs, losslessly compressed; original SHA256s verified.
const archived=JSON.parse(gunzipSync(Buffer.from("H4sIAAAAAAAAA+1dTW/jNhD9K4JPCeANsNuemlMvBYoeWiB7i42AtmiHsU16KcqJEfi/F/oWqZGsOE5iSU+nSByRM8PRvOEM6dyPXifS8yajHdeBUHIy+sP7MU4eCR3dxe3R7Ub54ZqXHkUP1TZ6UDSOiybJNjxpFHIbGqstUKGe83+E9O3XE4rDOBtzpvx9RHGfvZoPXR7cBDdmv+UPbC1YUBrH5uJOyJXTuFG+WAiug1iqg9UW9WgJmzxe5Tyb4GYRyrmJtTa2qbZMs01gcV7hv8qh24/NyGQkw82M60xL2XUo304dRjQ3oZZB8v5OCb/8dv5mITmpX58vhOSO7gpFkFooy6VDt81WvM0yf9kqbaIGo0PuyMOCvZxnbSVJrN5rtO/o3rJQwzdBRfs1RuDKb4KbJZdcizk5f8Uof0bM/224ZrM1J2mZXlJWk3ZETr/nTRvs4TBuqYFHYRrkz74eq+viZmqp37K5jGmLovJZk8xl5qe27FdY1ddktGZyGbIlz6aBIAn20rCXhOAvpf9d3Blm+IZLUlr+YlKTVtpjz0yYq7mSgfGkpxZebCTXr4/CXMnr24OjjWZFZ7IkuiHG3rF1eNzU1iKynnVLP0EQ5cP8/qPJakpTm/uI5I/4/jCRh9GYgI7fvg46SiQm+KnFTjBHnc43a1IayzKXbJt8gLZJz9WOa+4nLY5GgFbldqBVqRFoBbTKCYBW9Fx9HVphodNL6KiYcyvnV+bvP602IqA+4lqXV8Urz3V2Jf6BZcCyj8ayxB77g2Txc68Gz06FACxYgDpAnbQvoA5QB6jzCajzvWsLj/d6hHghaNwO2nuFC/ny1yKoWlLM7Tq1sogqMFrIZSOOnOkzbWS2Bj0bFZc10yK4+OfVff5NkrfyImfIwyxUNadQ1uyK74l2kXvrI9rVfHHE+6eW5uiiMiIpFSGZLd2cram8ipc2cVqAdkK4gsQ2WCVyRfGOIRopUnuWiOmjyA7Vh1P3kUNjx0tIjQ1lXVRZkNyV4ofMfX6bCelzHXzbfS8M7sSVFGC0ezBavw5t1B3JUpUxCoVc9urhmPB2QGggdJ0oHhC6PwjdueLVe8GPy3BzKfCnZk/vwJM4m9pkXxseWdUbQcUaIopZXh4CsZTMhJpKPpVE54brWm/UFq/aIhbtluivqg3efXF4cI5VNumma7N/3QH4KHRS+kFQTnij/FT5cc6NoIji7lg95Aw04kwVw9Xsic/NGWKG+MtHxNAoUnuW2kYM5MstRo7dYJPDYnrJabN4qyBHzaRZGK/g9uzM1OqVjMVOC9Ca0+tpYn3F956Qnpo9JRuTVnw/VrOn+xXfT7FHCYmYziRiEIvSfJFDIBZFqqpG1UcHTb3rWWcJATQC6AoBAmhyZATQCKC7HUAPLk+q+ZYzcwGB6bPSq1NDmbZxzBnAvG1gxpaMBOLPlWem1JozeTHxia8enh8Fsb2xCyCeWOibUfztvnyupC9M6pEaDaVG/CPCtxGdsOWKHMS4dVJXg7YCsHz1Gqn26vr2EBvHVTze1fX1LRAKKZ5upHh6AaNvyAh0BUnPKRLAFGAKME0J+gGmg1vuYU9oNzd9uG0dSktj4+ZAs8jVh9i4aSFU3huqzvUThKpzr6rO2AGJAi6g91SW2kIvCrjvYQYFXFc3Q4iXepHC7Vv+Fslbr7Y/u08kb5G8TTvsvavHb4zlF34UGT/pdRIs40eR8aPI1A12o3id342CKh+O09hXl8+1oIA40Cxm9SEKiCggEvpFAXE4BcQLx1ni3aOD4tgqqp7lC/FCE1OoeqLqWRoBQR6qnji40igSap9nxETUPo/Jjdonap/U5NgcovZZRVPUPouOUPu0CVD7pOcKhwfxr/kAHYCOUkeADpsA0EHPFfI1ORV2qWOXekaFTI1Dbz9ApgaZGldA7L+onyDsv+jV/gsc4MZWhg4GA9jKkHzi2MpAqbv6EFsZOhcv4dRDN6OBDgM+jiYMFJ9PAIxhufrkDxwe/PzDg6jy5ReqfKjyfUBEhCofqnyo8rXxBH0r9GFXti3SxSwfUOs7JjdqfZfs8FHro/kih0CtD2etcdbaOw3mUaC0rouJYDqWAEWB8j3MoEDp6mYIQR4KlAhh7KvLsQRqnwOF/hOwaFgokvyBw4O5SF0qK7bALZQV+1tWrN2U9PFxDMqKKCu2gY5BbJtxNAK0KrcDrUqNQCugVU4AtKLnCgsdQIdjEm32nwA7+osdNfMP8AB4XAx4YKkDvAJeFY3AK+BVQQC8oucKi51zg0c85pnhg3YabR1GrbOgt+6VfERbtz8UXMU5uq+C1eLDAmQVJICsmmGwxLrwJRZQEihZehkoWat7oCRQ8mJRcvo/Ls8h3efiAAA=","base64")).toString("utf8"));
const historical=[
  [
    "base",
    "48defded0813415e4bf53029fcc2a46e53fc492628fea85fc959d9127e364e62",
    "11f26fb1483232a583f529911750d9a37a77c81f0bd7dad9bc0ade9bf2d0277b"
  ],
  [
    "base",
    "f00d742e3f5c6b9da1da6bf00f11574a21a1370cca108551d9787739d2671a9a",
    "11f26fb1483232a583f529911750d9a37a77c81f0bd7dad9bc0ade9bf2d0277b"
  ],
  [
    "awaited",
    "2719e6e8fbcf6507a1e263616b94ce46fd2bc80a7188b43226b6b3391a49dba2",
    "0696fa1bbc2e36da8a43b0fb23cc2db1631ad49e24a471642f13f7178f4c103f"
  ],
  [
    "awaited",
    "194d33b931b45fef5f7d00e0427e40f84ddf0779444c0fc97498e17198e13f63",
    "0696fa1bbc2e36da8a43b0fb23cc2db1631ad49e24a471642f13f7178f4c103f"
  ],
  [
    "o",
    "8bbd8df403265374444beb8d65407b1bd7cc5b1c944236fd576682daaffc01be",
    "12bae0e8270188f30a781c606a2875684c374910cb3a537a9178ccfd37a873c7"
  ],
  [
    "o",
    "7806e5a487c99f4b5ff991ed3257e2c52d0896714e6e8478aa89733c1b1686d3",
    "41f1c7ce8154c37dd3d35fa0d3fb415fac4b0d76399023fb06151840054ec534"
  ],
  [
    "f",
    "55fd5174f7f9c7507df953405786a6950fe2f93f3876ce1fb9c123388966c4b0",
    "b93c3bcc8f65a6bb7f08c381e7b1fb7a75dedee34dc32ac31306069301bfd0e1"
  ],
  [
    "f",
    "d9d28dec14983ffb3f527544dd45b305e3a9f65d69b999eb7bff88dc07a24a50",
    "cd6208693daf24a1a533bcba7f8458264c42ff3710287c66224445fc1a7fe859"
  ],
  [
    "d",
    "d8f3ee37d6db7d3e5e6f982f7d70b71a5b62588f2ca7e0186687f6843a6154cd",
    "c7ef6aa7588222c99979ba5be1ce7c40bf7258e91b09cf1697a11f2f43f99eee"
  ],
  [
    "d",
    "ee365b159b1f0e194df69ccbe3b7f1e99c369a45937da16fce6dace048c4811e",
    "46f8ed9703c61221a22ada7dd04a9cd86e989e905dfbdebcca2437c944b02032"
  ],
  [
    "mixed",
    "acf28b3f9e4e3babfd34e3d6a00e513f25d220317d92cc70ac87786eaaaf6f6a",
    "5f214a4049550af0cd01b167c1b9c67b1e59149d14484b915057cc9cc782dea8"
  ],
  [
    "mixed",
    "1a5b203c0260114a22a705a3398d1515a324abda6680035a223046025a3e3f3b",
    "42c72aac4266752df828118137a19e2d97e6c345d58745a6fe277c2dedeeeb88"
  ],
  [
    "reverse",
    "42147fdae7ac7fdf6d35b2c70c1a4af02dc815aecfca3fd2fe4df616655cc2e5",
    "ddbceea602e5ec537ccddae20fcab28ae6f73da57e50a9991cb11150f45b1bcd"
  ],
  [
    "reverse",
    "94914aec39c9d873c2d8b9b10b1696cb9e6f56612df5e2feec2ee7b115ede440",
    "f4b415295b2d63a041f8b41df8013cc2b8a41e6e183083ef6a40535dee583dd7"
  ],
  [
    "string",
    "aa738f057c5323d5e0a95c38abdeb385715f3ba214c6301b8f14572f8ae0fc06",
    "f00d00bcfd0aac82ddaa0c213a3c0b681a94d625b926430afaaf597a5e0a65c1"
  ],
  [
    "string",
    "9dda48216d4ddf19102462563b617e212137458e6d2d0952acb992f9b6347fb3",
    "f00d00bcfd0aac82ddaa0c213a3c0b681a94d625b926430afaaf597a5e0a65c1"
  ],
  [
    "boolean",
    "2bb05cec202a3187d06917139f52979ad9781073d18abcd830eeae1253538723",
    "c3760e9dc85cf997c58074d72e022b8b037384b3acfae21cc1e8aa38ca45274a"
  ],
  [
    "boolean",
    "3d8c2fe165d3e7599ea295ec4a81da7313a78c05147dcb718d2c410a0be2d340",
    "c3760e9dc85cf997c58074d72e022b8b037384b3acfae21cc1e8aa38ca45274a"
  ],
  [
    "alias",
    "6fd84132be45d1a7c00c488f8954d7e1513e75a9fe270489f460b195279e2ac7",
    "8ba8a433e959f044853288dbb39d3a51091f91444fdba07b202344ef8db208ca"
  ],
  [
    "alias",
    "50559d761477d9b64daf3e2c52a97dac2218020ed90b2b26a7b1f68c792c5848",
    "8ba8a433e959f044853288dbb39d3a51091f91444fdba07b202344ef8db208ca"
  ]
];
const controls={
  "record": "type Sink=(n:{id:number})=>void;\nexport async function run(items:AsyncIterable<{id:number}>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "union": "type Sink=(n:number|string)=>void;\nexport async function run(items:AsyncIterable<number|string>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "any": "type Sink=(n:any)=>void;\nexport async function run(items:AsyncIterable<any>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "unknown": "type Sink=(n:unknown)=>void;\nexport async function run(items:AsyncIterable<unknown>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "never": "type Sink=(n:never)=>void;\nexport async function run(items:AsyncIterable<never>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "promise": "type Sink=(n:Promise<number>)=>void;\nexport async function run(items:AsyncIterable<Promise<number>>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "sync": "type Sink=(n:number)=>void;\nexport async function run(items:Iterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "array": "type Sink=(n:number)=>void;\nexport async function run(items:number[],hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "promises": "type Sink=(n:number)=>void;\nexport async function run(items:Promise<number>[],hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "generator": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncGenerator<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "structural": "type Sink=(n:number)=>void;\nexport async function run(items:{[Symbol.asyncIterator]():AsyncIterator<number>},hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "fake": "interface AsyncIterable<T>{[Symbol.asyncIterator]():AsyncIterator<T>;}\ntype Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "let": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(let n of items){hit(n);}return 42;}\n",
  "var": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(var n of items){hit(n);}return 42;}\n",
  "destructure": "type Sink=(n:{id:number})=>void;\nexport async function run(items:AsyncIterable<{id:number}>,hit:Sink):Promise<number> {for await(const {id:n} of items){hit({id:n});}return 42;}\n",
  "unbraced": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items)hit(n);return 42;}\n",
  "shadow": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink,n:number):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "escaped": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const \\u006e of items){hit(n);}return 42;}\n",
  "comment": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for/*x*/ await(const n of items){hit(n);}return 42;}\n",
  "label": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {outer:for await(const n of items){hit(n);}return 42;}\n",
  "nested": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {if(true){for await(const n of items){hit(n);}}return 42;}\n",
  "extra": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);hit(n);}return 42;}\n",
  "optional": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit?.(n);}return 42;}\n",
  "badCallback": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(\"x\");}return 42;}\n",
  "badElem": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<string>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "badSource": "type Sink=(n:number)=>void;\nexport async function run(items:unknown,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "badLocal": "interface AsyncIterable<T>{x?: any;}\ntype Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "syncOwner": "type Sink=(n:number)=>void;\nexport function run(items:AsyncIterable<number>,hit:Sink):number {for await(const n of items){hit(n);}return 42;}\n",
  "outBinder": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return n;}\n",
  "guard": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>|undefined,hit:Sink):Promise<number> {if(!items)return 42;for await(const n of items){hit(n);}return 42;}\n",
  "unsupportedCallback": "type Sink=(n:number)=>number;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}\n",
  "awaitedCallback": "type Sink=(n:number)=>void;\nexport async function run(items:AsyncIterable<number>,hit:Sink):Promise<void> {for await(const n of items){await hit(n);}}\n",
  "inline": "export async function run(items:AsyncIterable<number>,hit:(n:number)=>void):Promise<number> {for await(const n of items){hit(n);}return 42;}\n"
};
const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const range=(start,end)=>({start,end});
const span=(u,n)=>range(n.getStart(u.file),n.end);
const oldOpts=i=>i%2?{sourceTrivia:'preserve'}:{};
const ref=name=>({kind:'ref',name});
const has=n=>!!n&&typeof n==='object'&&(n.op==='ts.for_await_of'||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source,kind){
  const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const fn=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='run'),loop=fn.body.statements[0];
  const d=loop.initializer.declarations[0],stmt=loop.statement.statements[0],awaited=kind==='awaited',call=awaited?stmt.expression.expression:stmt.expression;
  assert.ok(ts.isForOfStatement(loop));assert.ok(loop.awaitModifier);assert.equal(loop.parent,fn.body);assert.ok(ts.isBlock(loop.statement));
  assertDeclaration(u,loop.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));
  assertDeclaration(u,call.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[1]));
  assertDeclaration(u,call.arguments[0],ts.SyntaxKind.VariableDeclaration,span(u,d));
  const payload=u.checker.getTypeAtLocation(d.name),target=u.checker.resolveName('AsyncIterable',loop,ts.SymbolFlags.Type,false);
  assert.equal(payload,kind==='boolean'?u.checker.getBooleanType():kind==='string'?u.checker.getStringType():u.checker.getNumberType());
  assert.deepEqual(target.declarations.map(d=>[d.getSourceFile().fileName,d.kind,d.getStart(),d.end]),[['lib.es2018.asynciterable.d.ts',ts.SyntaxKind.InterfaceDeclaration,1551,1673]]);
  for(const t of [u.checker.getTypeAtLocation(fn.parameters[0]),u.checker.getTypeAtLocation(loop.expression)]){
    assert.equal(t.target.symbol,target);assert.equal(t.target,u.checker.getDeclaredTypeOfSymbol(target));assert.equal(u.checker.getTypeArguments(t)[0],payload);
  }
  const sig=u.checker.getResolvedSignature(call);
  assert.equal(u.checker.getTypeOfSymbolAtLocation(sig.parameters[0],call),payload);
  const ret=u.checker.getReturnTypeOfSignature(sig);
  if(awaited){assert.equal(ret.target.symbol,u.checker.resolveName('Promise',loop,ts.SymbolFlags.Type,false));assert.equal(u.checker.getAwaitedType(ret).flags,ts.TypeFlags.Void);}
  else assert.equal(ret.flags,ts.TypeFlags.Void);
  return {u,fn,loop,d,stmt,awaited,call};
}
function mapPaths(c,root){
  const {u,loop,d,stmt,awaited,call}=c,p=root+'/body/0'+(awaited?'/value':'');
  const nodes=[[root,loop],[root+'/binding',d],[root+'/iterable',loop.expression],[root+'/body/0',stmt],[p+'/callee',call.expression],[p+'/args/0',call.arguments[0]]];
  if(awaited)nodes.push([p,call]);
  return nodes.map(([path,n])=>[path,span(u,n)]);
}
async function runtime(source,mode,kind,values,fail){
  const {run}=executeAuthored(source,mode),trace=[],sentinel={};let i=0;
  const items={[Symbol.asyncIterator](){trace.push('open');return {
    next(){const j=i++;trace.push('next'+j);return Promise.resolve().then(()=>{if(fail==='next'&&j===1){trace.push('reject-next');throw sentinel;}trace.push('next-resolve'+j);return j<values.length?{value:values[j],done:false}:{done:true};});},
    return(){trace.push('return:start');return Promise.resolve().then(()=>{trace.push('return:end');return {done:true};});}
  };}};
  function direct(n){trace.push('hit'+n);if(fail==='body')throw sentinel;}
  async function awaited(n){trace.push('hit:start:'+n);await Promise.resolve();if(fail==='body'){trace.push('hit:reject:'+n);throw sentinel;}trace.push('hit:end:'+n);}
  const promise=run(items,kind==='awaited'?awaited:direct);trace.push('after-call');
  if(fail){await assert.rejects(promise,e=>e===sentinel);trace.push('settled');return trace;}
  const result=await promise;trace.push('settled');assert.equal(result,kind==='awaited'?undefined:42);return trace;
}
function expectedTrace(kind,values,fail){
  const trace=['open','next0','after-call','next-resolve0'];
  for(const [i,n] of values.entries()){
    if(kind==='awaited')trace.push('hit:start:'+n,fail==='body'?'hit:reject:'+n:'hit:end:'+n);else trace.push('hit'+n);
    if(fail==='body'){trace.push('return:start','return:end','settled');return trace;}
    trace.push('next'+(i+1));if(fail==='next'){trace.push('reject-next','settled');return trace;}trace.push('next-resolve'+(i+1));
  }trace.push('settled');return trace;
}
test('native for-await-of preserves typed binder and sequential async iteration through checked retained replay',async()=>{
  for(const kind of ['base','awaited','string','boolean','alias']){
    const source=sources[kind],o=compiler(source,kind),indexOfFn=o.u.file.statements.indexOf(o.fn),fnPath='/body/'+indexOfFn,root=fnPath+'/body/0';
    if(kind==='base'){
      assert.deepEqual(span(o.u,o.loop),range(109,145));assert.deepEqual(span(o.u,o.loop.awaitModifier),range(113,118));assert.deepEqual(span(o.u,o.d),range(125,126));assert.deepEqual(span(o.u,o.loop.expression),range(130,135));assert.deepEqual(span(o.u,o.stmt),range(137,144));
    }else if(kind==='awaited'){
      assert.deepEqual(span(o.u,o.loop),range(116,158));assert.deepEqual(span(o.u,o.loop.awaitModifier),range(120,125));assert.deepEqual(span(o.u,o.d),range(132,133));assert.deepEqual(span(o.u,o.loop.expression),range(137,142));assert.deepEqual(span(o.u,o.stmt),range(144,157));
    }
    const values=kind==='string'?['start','ready']:kind==='boolean'?[false,true]:[7,9];
    for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
      const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
      assert.equal(trip.ok,true);const node=parsed.ir.body[indexOfFn].body[0];
      const exp=o.awaited?{op:'await',value:{kind:'call',callee:ref('hit'),args:[ref('n')]}}:{op:'call',callee:ref('hit'),args:[ref('n')]};
      assert.deepEqual(node,{op:'ts.for_await_of',mode:'const',binding:{name:'n'},iterable:ref('items'),body:[exp],text:o.loop.getText(o.u.file)});
      const p=root+'/body/0'+(o.awaited?'/value':'');
      const link=(at,name,binding)=>({at,name,binding,capture:false});
      assert.deepEqual(parsed.links,[link(root+'/iterable','items',fnPath+'/params/0'),link(p+'/callee','hit',fnPath+'/params/1'),link(p+'/args/0','n',root+'/binding')]);
      assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.links,parsed.links);assert.deepEqual(parsed.diagnostics,[]);
      const old=historical.find(([k],i)=>k===kind&&i%2===index);assert.equal(sha(trip.code),old[2]);const g=compiler(trip.code,kind);
      assert.deepEqual(rawAst(o.loop,o.u.file),rawAst(g.loop,g.u.file));assertRawAstEqual(o.u,g.u);assertDiagnosticIdentity(o.u,g.u);
      for(const mode of RUNTIME_MODES)for(const [v,fail] of [[[],null],[values,null],[values,'body'],[values,'next']]){
        const trace=expectedTrace(kind,v,fail);assert.deepEqual(await runtime(source,mode,kind,v,fail),trace);assert.deepEqual(await runtime(trip.code,mode,kind,v,fail),trace);
      }
      const targets={target:['json','ts','facts','description'],sourceMap:true},request={from:'ts',source,...options};
      const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),trip.code);
      const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);
      assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,parsed.links);
      const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);
      const actual=out.files.find(f=>f.target==='ts').map,generated=mapPaths(g,root);
      for(const [path,r] of mapPaths(o,root)){
        const gen=generated.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
        for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){
          assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;
          assert.deepEqual(m.find(v=>v.path===path),{path,...gen});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));
        }
      }
      const events=JSON.parse(codeOf(out,'facts')).operations,inside=events.filter(e=>e.at.startsWith(root+'/body/')||e.at===root+'/binding');
      const reads=events.filter(e=>e.action==='read'&&e.at===root+'/iterable');
      assert.equal(reads.length,1);assert.equal(reads[0].scope,fnPath);assert.ok(reads[0].syntactic);
      const loop=events.find(e=>e.action==='for-await-of');assert.ok(events.indexOf(reads[0])<events.indexOf(loop));assert.ok(events.indexOf(loop)<events.indexOf(inside[0]));
      assert.ok(inside.length>0&&inside.every(e=>e.scope===root&&e.syntactic&&e.conditional));assert.equal(inside.filter(e=>e.action==='bind').length,1);
      assert.equal(inside.filter(e=>e.action==='call').length,1);assert.equal(inside.filter(e=>e.action==='await').length,o.awaited?1:0);
      assert.ok(!inside.some(e=>e.action==='forward'||e.name==='next'||e.name==='return'));assert.ok(codeOf(out,'description').includes('native for-await-of sequential async iteration'));
      const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.for_await_of'&&i.path===root));
      if(kind!=='base'&&kind!=='awaited')continue;
      const saved=JSON.parse(doc),downgraded=structuredClone(saved);downgraded.version=1;assert.equal(checked(JSON.stringify(downgraded)).ok,false);
      const bad=[s=>s.text=s.text.replace('hit(n)','hit(items)'),s=>s.binding.name='m',s=>s.iterable.name='hit',s=>s.body.push(s.body[0]),s=>s.scope='fake',
        s=>(o.awaited?s.body[0].value:s.body[0]).args[0].name='items',s=>(o.awaited?s.body[0].value:s.body[0]).callee.sourceSpan=range(137,140),
        s=>s.binding.target=fnPath+'/params/0'].map(fn=>d=>fn(d.ir.body[indexOfFn].body[0]));
      if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
      for(const alter of bad){const forged=structuredClone(saved);alter(forged);refused(forged);}
      const edit=structuredClone(saved),edited=edit.ir.body[indexOfFn].body[0];edited.binding.name='k';edited.text=edited.text.replace('const n','const k').replace('hit(n)','hit(k)');(o.awaited?edited.body[0].value:edited.body[0]).args[0].name='k';
      const written=checked(JSON.stringify(edit));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('const k of items'));assert.deepEqual(importJSON(codeOf(written,'json')).ir,edit.ir);assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);if(index===1)assert.equal(emit(edit.ir,'ts',{source}).code,null);
    }
  }
  for(const [i,[kind,hash,textHash]] of historical.entries()){
    const doc=archived[i],text=sources[kind],options=oldOpts(i);
    assert.equal(sha(doc),hash);const old=importJSON(doc),prior=importTypeScript(text,undefined,{...options,[nativeForAwaitReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(sha(codeOf(back,'ts')),textHash);
    const fresh=roundTrip(text,undefined,options);assert.equal(fresh.ok,true);
    const newDoc=codeOf(convert({from:'ts',source:text,...options},{target:'json'}),'json'),r=checked(newDoc);
    assert.equal(r.ok,true);assert.equal(codeOf(r,'json'),newDoc);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const all=fresh.before.ir.body.filter(v=>v.kind==='function');
    for(const [mode,which] of [[nativeForAwaitReadMode,'ts.for_await_of'],[nativeForInReadMode,'ts.for_in'],[nativeDoWhileReadMode,'ts.do_while']]){
      const only=importTypeScript(text,undefined,{...options,[mode]:false}).ir.body.filter(v=>v.kind==='function');
      for(const [j,fn] of all.entries()){const op=fn.body[0].op;assert.equal(only[j].body[0].op,op===which?'opaque':op);}
    }
    if(['mixed','reverse'].includes(kind)){
      const a=compiler(text,'base'),b=compiler(fresh.code,'base');assert.deepEqual(rawAst(a.loop,a.u.file),rawAst(b.loop,b.u.file));
      const mixed=JSON.parse(newDoc),fn=mixed.ir.body.find(v=>v.name==='run');fn.body[0]=prior.ir.body.find(v=>v.name==='run').body[0];
      const duplicate=structuredClone(fresh.before.ir.body.find(v=>v.name==='run'));duplicate.name='other';mixed.ir.body.push(duplicate);assert.equal(checked(JSON.stringify(mixed)).ok,false);
    }
  }
  const diagnostics={promise:[[2345,159,160,'n']],badCallback:[[2345,141,144,'"x"']],badElem:[[2345,141,142,'n']],badSource:[[18046,116,121,'items']],badLocal:[[2504,167,172,'items']],syncOwner:[[1103,98,103,'await']],outBinder:[[2304,152,153,'n']]};
  for(const [kind,source] of Object.entries(controls)){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(({code,start,end,text})=>[code,start,end,text]),diagnostics[kind]??[]);
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(source,undefined,options),prior=roundTrip(source,undefined,{...options,[nativeForAwaitReadMode]:false});
      if(kind==='inline'&&!options.sourceTrivia){assert.equal(fresh.ok,true);assert.ok(has(fresh.before.ir));continue;}
      if(kind==='inline'&&options.sourceTrivia){assert.equal(fresh.ok,false);assert.equal(prior.ok,false);continue;}
      assert.deepEqual(fresh,prior);assert.equal(has(fresh.before.ir),false);
      if(kind==='guard'&&options.sourceTrivia)assert.equal(fresh.ok,false);
      else{assert.equal(fresh.ok,true);assertDiagnosticIdentity(u,compileAuthored(fresh.code,CHECK_MODE));}
    }
  }
});
