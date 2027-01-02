// LIRA-286: bounded native const for-in, not a lowering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mts';
import {nativeForInReadMode,nativeMemberSwitchReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "base": "export function run(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\n",
  "record": "export function run(obj:Record<string,number>,hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\n",
  "keyOnly": "export function run(obj:object,hit:(key:string)=>void):number {for(const key in obj){hit(key);}return 42;}\n",
  "iter": "export function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\n",
  "sw": "export function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "shadow": "export function run(obj:{[key:string]:number},key:string,hit:(key:string,value:number)=>void):string {for(const key in obj){hit(key,obj[key]);}return key;}\n",
  "mixed": "export function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\nexport function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function run(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\n",
  "reverse": "export function run(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\nexport function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function iterate(items:string[],hit:(key:string)=>void):number {for(const key of items){hit(key);}return 42;}\n"
};
// Genuine previous reader documents, losslessly compressed only to avoid
// repeating JSON indentation and function bodies; original bytes checked below.
const archived=JSON.parse(gunzipSync(Buffer.from("H4sIAAAAAAACA+2dW3PaOBTHv4qHl4YZ2mmy+9LkrQ870+lj9y0wGWEU6o2xWVlmw2T47ivb3GwkMOQChl9fiiXZko7OTed/pNy3XrqR53VbE6mSII66rVvvplMUBSp7yuuzx1E8SEO5VpQVxuOsYFXZWVVFYiSLyiAap7pUl8Sp8uXPIBqUXy9azDqLPvvxYJq1uF+8uux6vfOBfAyi9c6zyqflxx/TyNf53EoNVuNTabXOjCd4DAxJStMt6uTzOFY6q9Aqlau6WekLY6HEKCmNvTL+6iji/j+lURT1ejqWG4OozlAnX7J2D2GgpRLhxmfyKclRfz6h+2qtt/l5Sxfmt3x+SIJhJHSqpKWXtalLMxLruDcn/iSnjm+tE8AwjVZBNFwwSfnfzDGW1dtRms3f9vasWtQrF5Tqyx1tWc7fgT50Oa0Mu4OxlpI1J1LHVumiQc/Sj5JmkaOkGNEkDgbV18pkWT30SnJQ+syi/1KLDRm3EnYh6/FY/JtKC2VDEQ1TMZQLdrU0SaaRFs9Fg79i9SP6pYWWIxlZV0o+6/lyxOrKj6NEe4ZTvSDyjKS2X8z6Xpnnjnm4N//32nezMoV2cMpiQgWBLAOYiDDdzSvbRH6T+S2Nlt38eVNzfRc/52X5s/k9a3UsxuSP4xmTtSY6+VsFk0BUyFnVofM2JfYcinEhbWW+9mMzSTmw1GRU/7XGaQtp/tzPFKhKPk+uV4wyw+Jh8bB4htaHGz3HStYhdz1i20i9s9O5Xn3TVcJMY6bfx0yz52uaBRyJsZVRcmV3u20nsMZMLvXDlgddii5ly8OWB4WPx4/Hj5XC48fjP37My7wtfX0W3jqq7s1UHRoOPxw//PLU8In70Gh4NPz7avjrS/Nh8/XQ8gQUqBnJKDlUcYVBoq38IsO5oLhVC87ux6pCo5cslNtuJuaM2g93U1fJRythNzitQouNHq2zchi61ex8EYYO5CCrktKJ6O+ehJUH68Waui2hhi628twpBnWGZFk+a37BZmGvWlRp08NCsQdpwh4EM8pm5Xw2K1hoLDQWGhykbgAuTk/C9Am7LahpTpT0YzWwMoyZSDg43JLkXbypKWnwBvYM0qeM45H8F2j/ty1WZzwlX8dqd/KFdOonQ0HtJqBwkX71/V38sjFqXyTyexj7T45h+6FIE3lw4nv2ebcEyERvzXKvo/nd4uRsupbBkmih9H5J8U7XY6u1ruWG1HRG9rP/NR2TbZOu4aTsmPy+67mHVXes7Vd3u5mrqmevsLbvvSrTpzkSoqQYTJGQM5SQ6zeUkM7BS700qQ99w2pPLsK/qwwaN1ikoXaKIQzdCIb+dgSVv7fDtUJpC7a/Kry6Lxmh2i+ZNfC63YVjYn7cZrDt1/ZdXvMp18af8rLr9l0uMXdz7s0Lv4HuEjtvTv4O4YPLCh+8b+A+utiEeeISxCVwUolLEJdAQohLEJeAoYlLEJcgY4CTk3bFw21hNT2xZtwWZs9K2z4bbqJ5RcjCMjjO+L/OUu1OjbQk7xEc9zjciqXEUjbdUnKFzykhEpj3czLvN5xs5khWE7Y6nJs6XHtwbqpuBJhzUx8aBe2QQUQGkccBJBJ9SPQh0YdEHxJ9SPRBQkj0IdGHRB8SfdjiggOCA/IXZfnzSvzhCo6FkvkCfnckrc6VikCDQINAg0CDQINcLmAZGJcLgDmCORKABnMEc0RCwBzBHGFoMEcwRzBHMEcwx8uOTl/Y8UCA0osDSrmnBguIBSTrBmOCMQHTA9NrgtrjuB/QG9AbcVigN6A3JAToDegNhgZ6A3o77S0uhx+4vOyDd5mcUOCEgsvkXPYJBc4Qcns2+B34HRksZLAAOgI6AjpeAujIQULQTNBM0EzQTNBM0EwkBDQTNBM0EzSTvTNoZgPQTK5yAygFKAUoPSZQ2vsfBfs6XA3SAAA=","base64")).toString("utf8"));
const historical=[
  [
    "base",
    "12b8a45deba2ba7666c4f77bf762b2e871780c6d47b1e6f2cdf81da69a6218dd",
    "345a3d06b502ba04c82dcf5117885510ec165cdb13b1589e7a170b2cb13aa4a8"
  ],
  [
    "base",
    "19f828edd332545b749dec3f1e117125ee4f6f3d2a217b8e3e3f37cfc76ce8b2",
    "491a29edcdf47549c6b69b0fdc67ed2733928c23fbce1f6de03b75b761117ad9"
  ],
  [
    "record",
    "5099995437deb23cdd233508369f6fa3ae57ebb44e6f22fd6fc3352d235bdd6c",
    "186a516d67edee774b5d5b98c422d671990f107b1612374d5fe29c703b08ad12"
  ],
  [
    "record",
    "d213b1d97ec2dc451067949042f8f923f7943135818c287411f8560f9cea0d02",
    "3e484f084d5a2e8e1f8491f3b8a8273b85cbaa66ac5f5601309df55a5ee14f0f"
  ],
  [
    "keyOnly",
    "37e1135859fe86eec7b0a6a39b970adb5ab59f29793532fe9fc413d2e3b73d69",
    "93fdf11c68f60e18e53105c85eb2a0f3bd9779c76c135a70c5701ed424b1feac"
  ],
  [
    "keyOnly",
    "abdd89dcd59c20b8d06a31a7f49437a33c44ace86c3d88ab935b48c7b12091a2",
    "71856528b7cf9493040d010a4d01a9c72f430883ebb034e03389d315787d8736"
  ],
  [
    "iter",
    "8bbd8df403265374444beb8d65407b1bd7cc5b1c944236fd576682daaffc01be",
    "12bae0e8270188f30a781c606a2875684c374910cb3a537a9178ccfd37a873c7"
  ],
  [
    "iter",
    "7806e5a487c99f4b5ff991ed3257e2c52d0896714e6e8478aa89733c1b1686d3",
    "41f1c7ce8154c37dd3d35fa0d3fb415fac4b0d76399023fb06151840054ec534"
  ],
  [
    "sw",
    "192973387fd0c1e53e448a3f651504cd765913cc539d52510c1a2dfcf7275d51",
    "2ee9bdcdca37a709b1f5054886d485434c7f34e73cf13646bcc1c9f080fa6239"
  ],
  [
    "sw",
    "3d9a79e2a22e88a1322dd0bf95314d554f9e95245df45b0dddbe869c07a26721",
    "668dae7795ba2f135c1881724a31ff5cc4f10ba77de37962f14bda5ad74c4e67"
  ],
  [
    "shadow",
    "2d41da629e2bd3c4d0e2955f8369e920c40c766e7ff1f9414c18f2372c7bb945",
    "9fcc219b639989e52632dc912409b95e5e0a78760887d51d9d68e1fcebf86452"
  ],
  [
    "shadow",
    "a39b24736dbc66dd3b1426cdc5d8f0e87dd2b984b9e957383ebde056e4413ecb",
    "cfce8646a6784c34d3cf293f486bb43f2269661003bb81d14610748122ed504f"
  ],
  [
    "mixed",
    "96bc4b915e8e4f187ebbdcac787c684ce4ec386952df0609040fd60e8383279c",
    "ed56cc688aaaa26a77feda978b474a90ab6f2a8ae944a34b3d8dc2957323558d"
  ],
  [
    "mixed",
    "239a123114d1a68fddf0964d07eca02524d0c2d70ff775a1fdd33280d8853368",
    "aca312c7d8c766a46502eca5e87978f281a6a1eed8f6e20f7e6ba25261815a2b"
  ],
  [
    "reverse",
    "7666858e41e5940614689e274f80c285f29d43781da9b1be721b1f094fb334d1",
    "ab7ff8ca7dae31e273d805fa5e3bedf61dab74950c7efc98c6d3462262b2a346"
  ],
  [
    "reverse",
    "4590dab635635e703ec3c788bec0d931c7c0d73f97d64c46f5a229766a12f983",
    "a93860b4fd06b766d8ff70f95fdc40d0abaea36d5994805d0b96082fa334d9df"
  ]
];

const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const range=(start,end)=>({start,end});
const span=(u,n)=>range(n.getStart(u.file),n.end);
const oldOpts=i=>i%2?{sourceTrivia:'preserve'}:{};
const root='/body/0/body/0',binder=root+'/binding';
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source){
  const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const fn=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='run'),loop=fn.body.statements[0];
  assert.ok(ts.isForInStatement(loop));assert.equal(loop.parent,fn.body);assert.ok(ts.isBlock(loop.statement));
  const list=loop.initializer,d=list.declarations[0],obj=loop.expression,stmt=loop.statement.statements[0],call=stmt.expression;
  assert.ok(list.flags&ts.NodeFlags.Const);assert.equal(list.declarations.length,1);assert.equal(d.parent,list);assert.equal(d.type,undefined);assert.equal(d.initializer,undefined);
  assert.equal(u.checker.getTypeAtLocation(d.name).flags,ts.TypeFlags.String);
  assertDeclaration(u,obj,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));
  assertDeclaration(u,call.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[1]));
  assertDeclaration(u,call.arguments[0],ts.SyntaxKind.VariableDeclaration,span(u,d));
  const idx=call.arguments[1];
  if(idx){assert.ok(ts.isElementAccessExpression(idx));assertDeclaration(u,idx.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));assertDeclaration(u,idx.argumentExpression,ts.SyntaxKind.VariableDeclaration,span(u,d));assert.equal(u.checker.getIndexTypeOfType(u.checker.getTypeAtLocation(obj),ts.IndexKind.String).flags,ts.TypeFlags.Number);}
  return {u,fn,loop,list,d,obj,stmt,call,idx};
}
function runtime(source,mode,keyOnly){
  const {run}=executeAuthored(source,mode);
  const proto={inherited:4,hiddenByOwn:5};
  Object.defineProperty(proto,'hiddenProto',{value:6,enumerable:false});
  const obj=Object.create(proto);obj['10']=10;obj['2']=2;obj.z=7;obj.a=8;
  Object.defineProperty(obj,'hiddenByOwn',{value:99,enumerable:false});Object.defineProperty(obj,'hiddenOwn',{value:100,enumerable:false});obj[Symbol('ignored')]=101;
  const trace=[],hit=(...args)=>trace.push(keyOnly?args[0]:args);
  assert.equal(run(obj,hit),42);
  return trace;
}
function mapPaths(c){
  const {u,loop,d,obj,stmt,call,idx}=c;
  const paths=[[root,loop],[binder,d],[root+'/object',obj],[root+'/body/0',stmt],[root+'/body/0/callee',call.expression],[root+'/body/0/args/0',call.arguments[0]]];
  if(idx)paths.push([root+'/body/0/args/1',idx],[root+'/body/0/args/1/target',idx.expression],[root+'/body/0/args/1/index',idx.argumentExpression]);
  return paths.map(([path,n])=>[path,span(u,n)]);
}
test('native const for-in preserves local key ownership and inherited enumeration through checked retained replay',()=>{
  for(const kind of ['base','record','keyOnly']){
    const source=sources[kind],o=compiler(source),keyOnly=kind==='keyOnly';
    if(kind==='base'){
      assert.deepEqual(span(o.u,o.loop),range(91,132));assert.deepEqual(span(o.u,o.list),range(95,104));assert.deepEqual(span(o.u,o.d),range(101,104));assert.deepEqual(span(o.u,o.obj),range(108,111));assert.deepEqual(span(o.u,o.fn.parameters[0]),range(20,45));assert.deepEqual(span(o.u,o.loop.statement),range(112,132));assert.deepEqual(span(o.u,o.stmt),range(113,131));assert.deepEqual(span(o.u,o.idx),range(121,129));assert.deepEqual(span(o.u,o.call.arguments[0]),range(117,120));assert.deepEqual(span(o.u,o.idx.argumentExpression),range(125,128));
    }
    const pairs=[['2',2],['10',10],['z',7],['a',8],['inherited',4]],trace=keyOnly?pairs.map(x=>x[0]):pairs;
    for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
      const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
      assert.equal(trip.ok,true);const ir=parsed.ir.body[0].body[0];
      const ref=name=>({kind:'ref',name});
      assert.deepEqual(ir,{op:'ts.for_in',mode:'const',binding:{name:'key'},object:ref('obj'),body:[{op:'call',callee:ref('hit'),args:keyOnly?[ref('key')]:[ref('key'),{kind:'index',target:ref('obj'),index:ref('key')}]}],text:o.loop.getText(o.u.file)});
      assert.deepEqual(parsed.links,[
        {at:root+'/object',name:'obj',binding:'/body/0/params/0',capture:false},
        {at:root+'/body/0/callee',name:'hit',binding:'/body/0/params/1',capture:false},
        {at:root+'/body/0/args/0',name:'key',binding:binder,capture:false},
        ...keyOnly?[]:[{at:root+'/body/0/args/1/target',name:'obj',binding:'/body/0/params/0',capture:false},{at:root+'/body/0/args/1/index',name:'key',binding:binder,capture:false}]
      ]);
      assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.links,parsed.links);assert.deepEqual(parsed.diagnostics,[]);
      const old=historical.find(([k],i)=>k===kind&&i%2===index);
      assert.equal(sha(trip.code),old[2]);const g=compiler(trip.code);
      assert.deepEqual(rawAst(o.loop,o.u.file),rawAst(g.loop,g.u.file));
      if(index===1)assertRawAstEqual(o.u,g.u);else assert.notDeepEqual(rawAst(o.u.file,o.u.file),rawAst(g.u.file,g.u.file));
      assertDiagnosticIdentity(o.u,g.u);
      for(const mode of RUNTIME_MODES){assert.deepEqual(runtime(source,mode,keyOnly),trace);assert.deepEqual(runtime(trip.code,mode,keyOnly),trace);}
      const targets={target:['json','ts','facts','description'],sourceMap:true},request={from:'ts',source,...options};
      const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),trip.code);
      const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);
      assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,parsed.links);
      const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);
      const actual=out.files.find(f=>f.target==='ts').map,generated=mapPaths(g);
      for(const [path,r] of mapPaths(o)){
        const gen=generated.find(([p])=>p===path)[1];
        assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
        for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){
          assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;
          assert.deepEqual(m.find(v=>v.path===path),{path,...gen});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));
        }
      }
      const events=JSON.parse(codeOf(out,'facts')).operations;
      assert.deepEqual(events.filter(e=>e.at===root+'/object').map(e=>[e.action,e.name,e.scope]),[['read','obj','/body/0']]);
      assert.deepEqual(events.filter(e=>e.at===binder),[{action:'bind',name:'key',at:binder,scope:root,syntactic:true,conditional:true}]);
      assert.ok(events.filter(e=>e.at.startsWith(root+'/body/')).every(e=>e.scope===root&&e.syntactic&&e.conditional));
      assert.ok(!events.some(e=>e.action==='forward'&&e.at.startsWith(root+'/body/')));
      assert.ok(codeOf(out,'description').includes('native for-in enumeration with a local const key'));
      const portable=convert(request,{target:['lira','py','ts']});
      assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.for_in'&&i.path===root));
      if(kind!=='base')continue;
      const saved=JSON.parse(doc),downgraded=structuredClone(saved);downgraded.version=1;
      const deniedVersion=checked(JSON.stringify(downgraded));assert.equal(deniedVersion.ok,false);assert.deepEqual(deniedVersion.files,[]);assert.equal(importJSON(JSON.stringify(downgraded)).ir,null);
      const bad=[
        s=>s.text=s.text.replaceAll('key','k'),s=>s.binding.name='k',
        s=>s.mode='let',s=>s.binding.sourceSpan=range(101,104),s=>s.object.name='hit',
        s=>s.binding.target='/body/0/params/0',s=>s.body[0].args[1].target.name='hit',s=>s.body[0].args[1].index.name='obj',
        s=>s.body[0].args[0].name='obj',s=>s.body[0].args.push({kind:'ref',name:'key'}),s=>s.body.push(s.body[0]),s=>s.scope='fake',
      ].map(fn=>d=>fn(d.ir.body[0].body[0]));
      if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
      for(const alter of bad){const forged=structuredClone(saved);alter(forged);refused(forged);}
      const edit=structuredClone(saved),loop=edit.ir.body[0].body[0];loop.text=loop.text.replaceAll('key','k');loop.binding.name='k';loop.body[0].args[0].name='k';loop.body[0].args[1].index.name='k';
      const written=checked(JSON.stringify(edit));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('const k in obj'));assert.deepEqual(importJSON(codeOf(written,'json')).ir,edit.ir);
      assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);if(index===1)assert.equal(emit(edit.ir,'ts',{source}).code,null);
      const both=source+source.replace('function run','function again'),hybrid=JSON.parse(codeOf(convert({from:'ts',source:both,...options},{target:'json'}),'json'));
      hybrid.ir.body[1].body[0]=importTypeScript(both,undefined,{...options,[nativeForInReadMode]:false}).ir.body[1].body[0];
      assert.equal(checked(JSON.stringify(hybrid)).ok,false);
    }
  }
  for(const [i,[kind,hash,textHash]] of historical.entries()){
    const doc=archived[i],text=sources[kind],options=oldOpts(i);
    assert.equal(sha(doc),hash);const old=importJSON(doc),prior=importTypeScript(text,undefined,{...options,[nativeForInReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(sha(codeOf(back,'ts')),textHash);
    const fresh=roundTrip(text,undefined,options);assert.equal(fresh.ok,true);
    const newDoc=codeOf(convert({from:'ts',source:text,...options},{target:'json'}),'json'),r=checked(newDoc);
    assert.equal(r.ok,true);assert.equal(codeOf(r,'json'),newDoc);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const all=fresh.before.ir.body.filter(v=>v.kind==='function');
    for(const [mode,which] of [[nativeForInReadMode,'ts.for_in'],[nativeMemberSwitchReadMode,'ts.switch']]){
      const only=importTypeScript(text,undefined,{...options,[mode]:false}).ir.body.filter(v=>v.kind==='function');
      for(const [j,fn] of all.entries()){const op=fn.body[0].op;assert.equal(only[j].body[0].op,op===which?'opaque':op);}
    }
    if(kind==='shadow'){assert.equal(fresh.before.ir.body[0].body[0].op,'opaque');assert.deepEqual(fresh.before.links,[{at:'/body/0/body/1/value',name:'key',binding:'/body/0/params/1',capture:false}]);}
  }
  const {base,keyOnly}=sources;
  for(const [source,expected] of [
    [base.replace('{[key:string]:number}','{[key:string]:number}|null'),[]],
    [base.replace('{[key:string]:number}','any'),[]],
    [base.replace('function run','function run<T>').replace('{[key:string]:number}','{[key:string]:T}').replace('value:number','value:T'),[]],
    [base.replace('{[key:string]:number}','{[key:string]:string|number}').replace('value:number','value:string|number'),[]],
    [base.replace('{[key:string]:number}','unknown'),[[2407,94,97,'obj'],[18046,107,110,'obj']]],
    [base.replace('{[key:string]:number}','number'),[[2407,93,96,'obj'],[7053,106,114,'obj[key]']]],
    ...['let','var'].map(t=>[base.replace('const key',t+' key'),[]]),
    [base.replace('for(const key','let key:string;for(key'),[]],
    [base.replace('{hit(key,obj[key]);}','hit(key,obj[key]);'),[]],
    [base.replace('const key','const k\\u0065y'),[]],
    [base.replace('const key','const {key}'),[[2491,101,106,'{key}'],[2339,102,105,'key']]],
    [base.replace('const key','const obj'),[[7022,101,104,'obj'],[2448,108,111,'obj'],[2304,117,120,'key'],[2304,125,128,'key']]],
    [base.replace('return 42','return key'),[[2304,139,142,'key']]],
    ...['any','unknown'].map(t=>[keyOnly.replace('obj:object','obj:'+t).replace('for(const','if(typeof obj!=="object"||obj===null)return 42;for(const'),[]]),
    [keyOnly.replace('obj:object','obj:object|null').replace('for(const','if(obj===null)return 42;for(const'),[]],
    [base.replace('const key','const /*comment*/key'),[]],
    [base.replace('for(const','outer:for(const'),[]],
    [base.replace('hit(key,obj[key]);','{hit(key,obj[key]);}'),[]],
    [base.replace('hit(key,obj[key]);','hit(key,obj[key]);hit(key,obj[key]);'),[]],
  ]){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(({code,start,end,text})=>[code,start,end,text]),expected);
    if(source.includes('function run<T>')||source.includes('value:string|number')){
      const fn=u.file.statements.find(ts.isFunctionDeclaration),loop=fn.body.statements.find(ts.isForInStatement);
      const ix=u.checker.getIndexTypeOfType(u.checker.getTypeAtLocation(loop.expression),ts.IndexKind.String);
      assert.equal(ix.flags,source.includes('function run<T>')?ts.TypeFlags.TypeParameter:ts.TypeFlags.Union);
    }
    if(source.includes('if(typeof obj!==')||source.includes('if(obj===null)')){
      const fn=u.file.statements.find(ts.isFunctionDeclaration),loop=fn.body.statements.find(ts.isForInStatement);
      const flow=u.checker.getTypeAtLocation(loop.expression),decl=u.checker.getTypeAtLocation(fn.parameters[0]);
      if(source.includes('obj:any'))assert.equal(flow.flags,ts.TypeFlags.Any);
      else assert.ok(flow.flags&(ts.TypeFlags.Object|ts.TypeFlags.NonPrimitive));
      assert.ok(!(decl.flags&(ts.TypeFlags.Object|ts.TypeFlags.NonPrimitive)));
    }
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(source,undefined,options),prior=roundTrip(source,undefined,{...options,[nativeForInReadMode]:false});
      assert.deepEqual(fresh,prior);assert.ok(fresh.before.ir.body[0].body.some(x=>x.op==='opaque'));
      if(source.includes('if(typeof obj!==')&&options.sourceTrivia){assert.equal(fresh.ok,false);assert.ok(fresh.errors.some(e=>e.code==='unsupported-output'));}
      else{assert.equal(fresh.ok,true);assertDiagnosticIdentity(u,compileAuthored(fresh.code,CHECK_MODE));}
    }
  }
});
