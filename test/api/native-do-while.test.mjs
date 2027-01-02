// LIRA-287: bounded retained native do-while, not a pretest lowering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mts';
import {nativeDoWhileReadMode,nativeForInReadMode,nativeMemberSwitchReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "callback": "export function run(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\n",
  "bool": "export function run(flag:boolean,work:()=>void):number {do{work();}while(flag);return 42;}\n",
  "counter": "export function run(n:number,hit:(n:number)=>void):number {do{hit(n);n-=1;}while(n>0);return n;}\n",
  "nosemi": "export function run(work:()=>void,again:()=>boolean):number {do{work();}while(again())\nreturn 42;}\n",
  "w": "export function before(work:()=>void,again:()=>boolean):number {while(again()){work();}return 42;}\n",
  "f": "export function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\n",
  "s": "export function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "mixed": "export function before(work:()=>void,again:()=>boolean):number {while(again()){work();}return 42;}\nexport function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\nexport function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function run(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\n",
  "reverse": "export function run(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\nexport function route(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function enumerate(obj:{[key:string]:number},hit:(key:string,value:number)=>void):number {for(const key in obj){hit(key,obj[key]);}return 42;}\nexport function before(work:()=>void,again:()=>boolean):number {while(again()){work();}return 42;}\n"
};
// Genuine previous reader documents, losslessly compressed only to avoid
// repeating JSON indentation and function bodies; original bytes checked below.
const archived=JSON.parse(gunzipSync(Buffer.from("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","base64")).toString("utf8"));
const historical=[
  [
    "callback",
    "0191bb23f5175b960caba502d5eb0061fa14a23671a4d3c67d5346d9162a93a2",
    "d70d298949f753c76b2d6f7b2b869eee6ce423ec2886fdf3021da1fbf2a4e85a"
  ],
  [
    "callback",
    "f04e7f613c65ff1a68a29cd59984ad91cd5dc895cfc6479d78a435e8d086f440",
    "ce47518ff0fd7a3c24f1bf7af0d2500da572a50413455b682c8e4218a1e206da"
  ],
  [
    "bool",
    "9fa5b84d48255bffcce5bf86eb56c16ee3f53e6ddb85912612179e93e52ccd7a",
    "bf23ae3c361fcba0449fe1efd8346dcbe3ce30bccc8d67a2397aaf671c56d08a"
  ],
  [
    "bool",
    "737cffd408afadcf42fa66bb6830d4495c0326997362181d9ad4ef6b93e85dd4",
    "9056401c87fbee731fdf1d7a6d935e03fa59d90e2bbec4216390459d716fb3b6"
  ],
  [
    "counter",
    "b896bcdb6a490c8098aae4559d1ac89aa4b2db16ac8bad49d6f355ba58cfe7d9",
    "27ce02fb14da096b8e4c83594e5910d2ffff704547f1a8e82cb39149a946bd52"
  ],
  [
    "counter",
    "3d0049542dd562664d0a1c7fbc68b316f24eec97647f6cd044502f797bf2185f",
    "d2a2f286fe96e02127d8d761285e97e271130bbd3d4cc12d96afdf6bae275bc5"
  ],
  [
    "nosemi",
    "18f95ff852c8c20a0aba8274097253cad9ed83aec8b80d769deb89ebdbf5d2e1",
    "328de5a77870240c671b81be647658a08c504207bb37fdd35f7f0c90332be11d"
  ],
  [
    "nosemi",
    "58f1cb5fada442ebfa1f050c27c5abbf149462fbe31ac03aac641fa6a79d4265",
    "5ae7da03d2a7d1b584edc40e4cda54d5f27f451a1b4624c799476d49df968dc7"
  ],
  [
    "w",
    "56002d246b6ea6848a5e28341054ebc322f858203ffccd60888fb1130d98bc8e",
    "b7c3a6452e81194d7ac6ca137895d042a867ff4ceaf634126811b494ad582cbb"
  ],
  [
    "w",
    "1532805bf8b28744f9aa93d16cd32412f6955a889c4b302a8f2611567bf8f9f3",
    "dc4bf3dd3bbecdcc5dd78b72d5999cce730fdaf2c754ebd18696dda6c9cfcd44"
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
    "s",
    "192973387fd0c1e53e448a3f651504cd765913cc539d52510c1a2dfcf7275d51",
    "2ee9bdcdca37a709b1f5054886d485434c7f34e73cf13646bcc1c9f080fa6239"
  ],
  [
    "s",
    "3d9a79e2a22e88a1322dd0bf95314d554f9e95245df45b0dddbe869c07a26721",
    "668dae7795ba2f135c1881724a31ff5cc4f10ba77de37962f14bda5ad74c4e67"
  ],
  [
    "mixed",
    "d08987f9edcd7d73011d2432421aea6ede9fa6e66a00b61a155eb45e5580fa89",
    "7ac79aca112b6ed5cbe041318052402f47296ad44351789e9bf1d7f34ed805cb"
  ],
  [
    "mixed",
    "d5f19be05ec7e9458abee810aaf8caef2306a31fcdbe672646f3a2579cc9542e",
    "c3505e93e3c2d8dc7bb541a08201ee08a0aad801774509c455f8871cf96e77e7"
  ],
  [
    "reverse",
    "933531c500bad3c41583f4a51f7851857a0286763a2c785388c0ed7b45780f89",
    "0447147e205c6fb8903e7d53dc2c5625bde468161e0acf0187044140f3e0a87c"
  ],
  [
    "reverse",
    "da8e54ffe9d23bd8c5e01beae57529b2d3d55d98a4117db83821045292b7f21c",
    "cbc9bdeaf4d9f116c9181c22651b0f113341ad5cb2ee2eab4766a47890795bd9"
  ]
];

const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const range=(start,end)=>({start,end});
const span=(u,n)=>range(n.getStart(u.file),n.end);
const oldOpts=i=>i%2?{sourceTrivia:'preserve'}:{};
const root='/body/0/body/0';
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
  assert.ok(ts.isDoStatement(loop));assert.equal(loop.parent,fn.body);assert.ok(ts.isBlock(loop.statement));
  const body=loop.statement,cond=loop.expression,first=body.statements[0],work=first.expression;
  assertDeclaration(u,work.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[kind==='callback'||kind==='nosemi'?0:1]));
  const update=body.statements[1]?.expression;
  if(kind==='counter'){
    assert.ok(ts.isBinaryExpression(update));assert.equal(update.operatorToken.kind,ts.SyntaxKind.MinusEqualsToken);assert.ok(ts.isBinaryExpression(cond));assert.equal(cond.operatorToken.kind,ts.SyntaxKind.GreaterThanToken);
    for(const id of [work.arguments[0],update.left,cond.left,fn.body.statements[1].expression])assertDeclaration(u,id,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));
    assert.equal(u.checker.getTypeAtLocation(fn.parameters[0]).flags,ts.TypeFlags.Number);
  }else if(kind==='bool'){
    assertDeclaration(u,cond,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));
    assert.equal(u.checker.typeToString(u.checker.getTypeAtLocation(cond)),'boolean');
  }else{
    assert.ok(ts.isCallExpression(cond));assert.equal(cond.arguments.length,0);
    assertDeclaration(u,cond.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[1]));
    assert.equal(u.checker.typeToString(u.checker.getTypeAtLocation(cond)),'boolean');
    assert.equal(u.checker.typeToString(u.checker.getReturnTypeOfSignature(u.checker.getResolvedSignature(cond))),'boolean');
  }
  return {u,fn,loop,body,cond,first,work,update};
}
function runtime(source,mode,kind){
  const {run}=executeAuthored(source,mode);
  if(kind==='counter')return [0,1,4].map(n=>{const trace=[];return [run(n,k=>trace.push(k)),trace];});
  if(kind==='bool'){const trace=[];return [run(false,()=>trace.push('body')),trace];}
  return [0,1,3].map(count=>{const trace=[];let i=0;return [run(()=>trace.push('body'),()=>{const v=i++<count;trace.push('cond:'+v);return v;}),trace];});
}
function abrupt(source,mode){
  const {run}=executeAuthored(source,mode),sentinel={},trace=[];
  assert.throws(()=>run(()=>{trace.push('body');throw sentinel;},()=>{trace.push('cond');return false;}),e=>e===sentinel);assert.deepEqual(trace,['body']);
  trace.length=0;assert.throws(()=>run(()=>trace.push('body'),()=>{trace.push('cond');throw sentinel;}),e=>e===sentinel);assert.deepEqual(trace,['body','cond']);
}
function mapPaths(c){
  const {u,loop,body,cond,first,work,update}=c;
  const paths=[[root,loop],[root+'/body/0',first],[root+'/body/0/callee',work.expression],[root+'/condition',cond]];
  if(update)paths.push([root+'/body/0/args/0',work.arguments[0]],[root+'/body/1',body.statements[1]],[root+'/body/1/target',update.left],[root+'/body/1/value',update.right],[root+'/condition/left',cond.left],[root+'/condition/right',cond.right]);
  else if(ts.isCallExpression(cond))paths.push([root+'/condition/callee',cond.expression]);
  return paths.map(([path,n])=>[path,span(u,n)]);
}
test('native do-while preserves mandatory body-first execution and finite checked retained replay',()=>{
  for(const kind of ['callback','bool','counter','nosemi']){
    const source=sources[kind],o=compiler(source,kind);
    if(kind==='callback'){
      assert.deepEqual(span(o.u,o.loop),range(61,87));assert.deepEqual(span(o.u,o.body),range(63,72));assert.deepEqual(span(o.u,o.first),range(64,71));assert.deepEqual(span(o.u,o.cond),range(78,85));assert.deepEqual(span(o.u,o.fn.parameters[0]),range(20,33));assert.deepEqual(span(o.u,o.fn.parameters[1]),range(34,51));
    }
    if(kind==='counter'){
      assert.deepEqual(span(o.u,o.loop),range(59,86));assert.deepEqual(span(o.u,o.body),range(61,75));assert.deepEqual(span(o.u,o.first),range(62,69));assert.deepEqual(span(o.u,o.body.statements[1]),range(69,74));assert.deepEqual(span(o.u,o.cond),range(81,84));assert.deepEqual(span(o.u,o.update.left),range(69,70));assert.deepEqual(span(o.u,o.update.right),range(72,73));
    }
    const trace=kind==='counter'?[[-1,[0]],[0,[1]],[0,[4,3,2,1]]]:kind==='bool'?[42,['body']]:[[42,['body','cond:false']],[42,['body','cond:true','body','cond:false']],[42,['body','cond:true','body','cond:true','body','cond:true','body','cond:false']]];
    for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
      const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
      assert.equal(trip.ok,true);const ir=parsed.ir.body[0].body[0];
      const ref=name=>({kind:'ref',name}),num=value=>({kind:'literal',type:'number',value});
      const expBody=kind==='counter'?[{op:'call',callee:ref('hit'),args:[ref('n')]},{op:'update',target:ref('n'),operator:'-',value:num(1)}]:[{op:'call',callee:ref('work'),args:[]}];
      const condition=kind==='counter'?{kind:'binary',op:'>',left:ref('n'),right:num(0)}:kind==='bool'?ref('flag'):{kind:'call',callee:ref('again'),args:[]};
      assert.deepEqual(ir,{op:'ts.do_while',body:expBody,condition,text:o.loop.getText(o.u.file)});
      const link=(at,name,param)=>({at,name,binding:'/body/0/params/'+param,capture:false});
      assert.deepEqual(parsed.links,kind==='counter'?[link(root+'/body/0/callee','hit',1),link(root+'/body/0/args/0','n',0),link(root+'/body/1/target','n',0),link(root+'/condition/left','n',0),link('/body/0/body/1/value','n',0)]:kind==='bool'?[link(root+'/body/0/callee','work',1),link(root+'/condition','flag',0)]:[link(root+'/body/0/callee','work',0),link(root+'/condition/callee','again',1)]);
      assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.links,parsed.links);assert.deepEqual(parsed.diagnostics,[]);
      const old=historical.find(([k],i)=>k===kind&&i%2===index);
      assert.equal(sha(trip.code),old[2]);const g=compiler(trip.code,kind);
      assert.deepEqual(rawAst(o.loop,o.u.file),rawAst(g.loop,g.u.file));
      if(index===1)assertRawAstEqual(o.u,g.u);else assert.notDeepEqual(rawAst(o.u.file,o.u.file),rawAst(g.u.file,g.u.file));
      assertDiagnosticIdentity(o.u,g.u);
      for(const mode of RUNTIME_MODES){assert.deepEqual(runtime(source,mode,kind),trace);assert.deepEqual(runtime(trip.code,mode,kind),trace);if(kind==='callback'||kind==='nosemi'){abrupt(source,mode);abrupt(trip.code,mode);}}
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
      const bodyEvents=events.filter(e=>e.at.startsWith(root+'/body/')),conditionEvents=events.filter(e=>e.at.startsWith(root+'/condition'));
      assert.ok(bodyEvents.length&&conditionEvents.length);assert.ok(bodyEvents.every(e=>e.scope===root&&e.syntactic));assert.ok(conditionEvents.every(e=>e.scope==='/body/0'&&e.syntactic&&e.conditional));
      assert.ok(events.indexOf(bodyEvents.at(-1))<events.indexOf(conditionEvents[0]));
      assert.ok(!events.some(e=>e.action==='forward'&&e.at.startsWith(root+'/body/')));
      assert.equal(events.filter(e=>e.action==='do-while').length,1);assert.ok(codeOf(out,'description').includes('native do-while body before its condition'));
      const portable=convert(request,{target:['lira','py','ts']});
      assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.do_while'&&i.path===root));
      if(kind!=='callback')continue;
      const saved=JSON.parse(doc),downgraded=structuredClone(saved);downgraded.version=1;
      const deniedVersion=checked(JSON.stringify(downgraded));assert.equal(deniedVersion.ok,false);assert.deepEqual(deniedVersion.files,[]);assert.equal(importJSON(JSON.stringify(downgraded)).ir,null);
      const bad=[
        s=>s.text=s.text.replace('work()','again()'),s=>s.body[0].callee.name='again',s=>s.condition.callee.name='work',
        s=>s.condition.target='/body/0/params/0',s=>s.condition.sourceSpan=range(78,85),
        s=>s.body[0].args.push({kind:'ref',name:'again'}),s=>s.body.push(s.body[0]),s=>s.scope='fake',
      ].map(fn=>d=>fn(d.ir.body[0].body[0]));
      if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
      for(const alter of bad){const forged=structuredClone(saved);alter(forged);refused(forged);}
      const edit=structuredClone(saved),loop=edit.ir.body[0].body[0];edit.ir.body[0].params[0].name='task';loop.text=loop.text.replace('work()','task()');loop.body[0].callee.name='task';
      const written=checked(JSON.stringify(edit));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('do{task();}'));assert.deepEqual(importJSON(codeOf(written,'json')).ir,edit.ir);
      assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);if(index===1)assert.equal(emit(edit.ir,'ts',{source}).code,null);
      const both=source+source.replace('function run','function other'),hybrid=JSON.parse(codeOf(convert({from:'ts',source:both,...options},{target:'json'}),'json'));
      hybrid.ir.body[1].body[0]=importTypeScript(both,undefined,{...options,[nativeDoWhileReadMode]:false}).ir.body[1].body[0];
      assert.equal(checked(JSON.stringify(hybrid)).ok,false);
    }
  }
  for(const [i,[kind,hash,textHash]] of historical.entries()){
    const doc=archived[i],text=sources[kind],options=oldOpts(i);
    assert.equal(sha(doc),hash);const old=importJSON(doc),prior=importTypeScript(text,undefined,{...options,[nativeDoWhileReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(sha(codeOf(back,'ts')),textHash);
    const fresh=roundTrip(text,undefined,options);assert.equal(fresh.ok,true);
    const newDoc=codeOf(convert({from:'ts',source:text,...options},{target:'json'}),'json'),r=checked(newDoc);
    assert.equal(r.ok,true);assert.equal(codeOf(r,'json'),newDoc);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const all=fresh.before.ir.body.filter(v=>v.kind==='function');
    for(const [mode,which] of [[nativeDoWhileReadMode,'ts.do_while'],[nativeForInReadMode,'ts.for_in'],[nativeMemberSwitchReadMode,'ts.switch']]){
      const only=importTypeScript(text,undefined,{...options,[mode]:false}).ir.body.filter(v=>v.kind==='function');
      for(const [j,fn] of all.entries()){const op=fn.body[0].op;assert.equal(only[j].body[0].op,op===which?'opaque':op);}
    }
  }
  // The mandatory body updates n, so subsequent direct hit(n) is not
  // a forward of the original formal value. An unrelated input remains
  // a genuine syntactic forward. The lexical binding itself is unchanged.
  for(const [source,unmutated] of [
    [sources.counter.replace('return n;','hit(n);return n;'),false],
    [sources.counter.replace('hit:(n:number)=>void)','hit:(n:number)=>void,other:number)').replace('return n;','hit(n);hit(other);return n;'),true],
  ]){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const request={from:'ts',source,...options},out=convert(request,{target:['ts','facts','json']});
      assert.equal(out.ok,true);assert.equal(out.ir.body[0].body[0].op,'ts.do_while');
      const events=JSON.parse(codeOf(out,'facts')).operations;
      assert.ok(events.some(e=>e.action==='read'&&e.name==='n'&&e.at==='/body/0/body/1/args/0'));
      assert.ok(events.some(e=>e.action==='call'&&e.name==='hit'&&e.at==='/body/0/body/1'));
      assert.deepEqual(events.filter(e=>e.action==='forward').map(e=>[e.name,e.at]),unmutated?[['other','/body/0/body/2/args/0']]:[]);
      assert.ok(out.links.some(l=>l.at==='/body/0/body/1/args/0'&&l.name==='n'&&l.binding==='/body/0/params/0'));
      const generated=codeOf(out,'ts');assertDiagnosticIdentity(u,compileAuthored(generated,CHECK_MODE));
      for(const mode of RUNTIME_MODES)for(const text of [source,generated]){
        const trace=[],{run}=executeAuthored(text,mode);
        assert.equal(run(2,n=>trace.push(n),7),0);assert.deepEqual(trace,unmutated?[2,1,0,7]:[2,1,0]);
      }
    }
  }
  const {callback,bool,counter}=sources;
  for(const [source,expected] of [
    [callback.replace('again:()=>boolean','again:()=>number'),[]],[bool.replace('flag:boolean','flag:number'),[]],
    [callback.replace('again:()=>boolean','again:()=>unknown'),[]],[callback.replace('again:()=>boolean','again:()=>any'),[]],
    [callback.replace('again()','again(1)'),[[2554,84,85,'1']]],
    [callback.replace('do{work();}','do work();'),[]],[callback.replace('do{','outer:do{'),[]],
    [callback.replace('do{work();}','do{while(again()){work();}}'),[]],[callback.replace('do{work();}','do{return 42;}'),[]],
    [callback.replace('do{work();}','do{work();break;}'),[]],[callback.replace('do{work();}','do{work();continue;}'),[]],
    [callback.replace('do{work();}','do{const x=1;work();}'),[]],
    ...['unknown','any','boolean|number'].map(t=>[bool.replace('flag:boolean','flag:'+t).replace('do{','if(typeof flag!=="boolean")return 42;do{'),[]]),
    [counter.replace('n:number,hit','n:unknown,hit').replace('do{','if(typeof n!=="number")return 0;do{'),[]],
    [counter.replace('n-=1','n=n-1'),[]],[counter.replace('n-=1','n-=2'),[]],
    [counter.replace('n-=1',"n='x'"),[[2322,69,70,'n']]],
    [callback.replace('do{work();}while(again())','do{work();let x;}while(x)'),[[2304,84,85,'x']]],
    [callback.replace('do{','do/*x*/{'),[]],
  ]){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(({code,start,end,text})=>[code,start,end,text]),expected);
    if(source.includes('if(typeof ')){
      const fn=u.file.statements.find(ts.isFunctionDeclaration),loop=fn.body.statements.find(ts.isDoStatement),id=source.includes('typeof n')?loop.expression.left:loop.expression;
      const flags=source.includes('typeof n')?ts.TypeFlags.Number|ts.TypeFlags.NumberLiteral:ts.TypeFlags.Boolean|ts.TypeFlags.BooleanLiteral;
      const flow=u.checker.getTypeAtLocation(id),decl=u.checker.getTypeAtLocation(fn.parameters[0]),matches=t=>(t.isUnion()?t.types:[t]).every(x=>!!(x.flags&flags));
      assert.ok(matches(flow));assert.equal(matches(decl),false);
    }
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(source,undefined,options),prior=roundTrip(source,undefined,{...options,[nativeDoWhileReadMode]:false});
      assert.deepEqual(fresh,prior);assert.ok(fresh.before.ir.body[0].body.some(x=>x.op==='opaque'));
      if(source.includes('if(typeof ')&&options.sourceTrivia){assert.equal(fresh.ok,false);assert.ok(fresh.errors.some(e=>e.code==='unsupported-output'));}
      else{assert.equal(fresh.ok,true);assertDiagnosticIdentity(u,compileAuthored(fresh.code,CHECK_MODE));}
    }
  }
});
