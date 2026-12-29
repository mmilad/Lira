// LIRA-285: only the bounded retained own-formal member switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mjs';
import {nativeSwitchReadMode,nativeStringSwitchReadMode,nativeMemberSwitchReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "member": "export function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "middle": "export function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);default:hit(9);case 'ready':hit(1);break;}return 42;}\n",
  "direct": "export function direct(x:string,hit:(n:number)=>void):string {switch(x){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return x;}\n",
  "numeric": "export function numeric(x:number,hit:(n:number)=>void):number {switch(x){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return x;}\n",
  "numericMember": "export function run(action:{kind:number},hit:(n:number)=>void):number {switch(action.kind){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return 42;}\n",
  "union": "type Action={kind:\"start\";payload:number}|{kind:\"ready\";flag:boolean};\nexport function run(action:Action,hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "iface": "interface Action {kind:string;}\nexport function run(action:Action,hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "alias": "type Action={kind:string};\nexport function run(action:Action,hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "unicode": "export function run(action:{gr\u00f6\u00dfe:string},hit:(n:number)=>void):number {switch(action.gr\u00f6\u00dfe){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "keyword": "export function run(action:{default:string},hit:(n:number)=>void):number {switch(action.default){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "directMember": "export function direct(x:string,hit:(n:number)=>void):string {switch(x){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return x;}\nexport function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "memberDirect": "export function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function direct(x:string,hit:(n:number)=>void):string {switch(x){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return x;}\n",
  "numericDirectMember": "export function numeric(x:number,hit:(n:number)=>void):number {switch(x){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return x;}\nexport function direct(x:string,hit:(n:number)=>void):string {switch(x){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return x;}\nexport function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\n",
  "memberDirectNumeric": "export function run(action:{kind:string},hit:(n:number)=>void):number {switch(action.kind){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return 42;}\nexport function direct(x:string,hit:(n:number)=>void):string {switch(x){case \"start\":hit(0);case 'ready':hit(1);break;default:hit(9);}return x;}\nexport function numeric(x:number,hit:(n:number)=>void):number {switch(x){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return x;}\n",
  "numericMemberMix": "export function numeric(x:number,hit:(n:number)=>void):number {switch(x){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return x;}\nexport function run(action:{kind:number},hit:(n:number)=>void):number {switch(action.kind){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return 42;}\n",
  "memberNumericMix": "export function run(action:{kind:number},hit:(n:number)=>void):number {switch(action.kind){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return 42;}\nexport function numeric(x:number,hit:(n:number)=>void):number {switch(x){case 0:hit(0);case 1:hit(1);break;default:hit(9);}return x;}\n"
};
// Genuine previous reader documents, losslessly compressed only to avoid repeating
// identical JSON indentation and function bodies. Their original bytes are checked below.
const archived=JSON.parse(gunzipSync(Buffer.from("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","base64")).toString("utf8"));
const historical=[
  [
    "member",
    "6aa682bbb531d0381575dddbea7c3f44a33f19e1489b99eaaa3c3664e62b04af",
    "08e7912aebb9d89ea4b207e2abeee4d1f26855803a45dced33f3593fc62feaf7"
  ],
  [
    "member",
    "5c38963b70bdaef4531f209adbd84b8a373e3c1fba63dc15c863549e27dc1dc2",
    "dc069e83c839f34fa680f916bf4fa4b4e8e4443903e82dc52e9cb94de2382ff5"
  ],
  [
    "middle",
    "470cc632681dc685bc6f957ad838ea204d5c7ebf3fd8c629d94751f1cfc8b615",
    "4617592dfd9c6daf4ed0580ab0c6d558fec5622bfb2ca1e421454cc3a96250cb"
  ],
  [
    "middle",
    "3e7e0f00d9e77d2e2126ec6ffa3b9897b1c4c3c512565e6e7e80b7680ed182bb",
    "b61837ac543c5a368e04fd819a382cc84c43ff31e3db007e61067e555b83d4f9"
  ],
  [
    "direct",
    "1ab9394b01a4548946295537de0009081b4e7d003020db7aac187e5b5cc06ccf",
    "361d56f6dc55629f59458b5ffbd27bddca7c78f790846e731ec3b29eeb92927d"
  ],
  [
    "direct",
    "55c8cb100e215628a179d863854a5541912c766be27db097e2e16717e8d097e5",
    "ac893bfa9718984f0ede35749a6cfac05e10c204fc45eb8c6aa4596d4781933f"
  ],
  [
    "numeric",
    "13aa85688f1a0ec3f843693a053401b5ff0bd59683a7a8f5843f1f4568468865",
    "d4c91c50b19f117a1a8217a9ec05dbb1cf533ebc5f6e2ec3bc3be729bb93165b"
  ],
  [
    "numeric",
    "bf19a2bb781cb133ba84e1a81b376dd8e76469c994101ef2112392be18b8f1d1",
    "3382d3e363db7616762470fbb6cc138f849c1fe33acfb0e98475703b68c68bfb"
  ],
  [
    "numericMember",
    "5f74d4583a48e347217ca8fd32ef85e1408f3ec2a0e20626bd43e0626e6e0c0d",
    "d9bddb24fbfbd41c4efbffaadfcbdf28b555d416e6044058ca06fe51086b8aeb"
  ],
  [
    "numericMember",
    "32ef623e3074e8c8402574edf0757409d455097675109dad1c00e28afbc22aad",
    "e30566c1fcc761af7adc8cd750d2aed169ea3b671d61f41af8838e4125d05694"
  ],
  [
    "union",
    "7114b17f957bd8d13eebb9a04803dedde72f7f6ab085a509aa45ec6426d8386e",
    "eeed2bd6f12bbea2fce8758682a0ad9682d58fab08a6ec324528fa446a6c6961"
  ],
  [
    "union",
    "d9853ff24f76595a035955f93c9d2ef1dcee920d145910486afe5ad71baeec6a",
    "d4a32c3c4b3a3e8027859eb51275fcc7c6c6052f0524436fe0e870a0194b8c7e"
  ],
  [
    "iface",
    "0741bdf91979f406a4e71b4d95856d0f1b8073fa7ebcba8064a3508c0ea67ae7",
    "a91bb90896fc5c5a361eeed87ef31ec696c2d37b9f38870e596a0e3a0c8bf78b"
  ],
  [
    "iface",
    "24eebdcb6f8b839a77db67595ed6a1faff841ce9b9229aafd7caaf09fb91da64",
    "ec0d0747fa7d177b361560deeeb48ff08c15b8fc5ea6bc28919a1110065b54b8"
  ],
  [
    "alias",
    "6af4c15f4ad00ea732b235ea99fd11faef527a75a0a9079e00d6e9874f4fcd74",
    "f0c2de95df97880d74a1baf9719684765dc242c3a40a35ca89dab428fb51aed5"
  ],
  [
    "alias",
    "b8f965c5f2684a7108925c4b266b859959541fffbf3733764ed73bdd4cdae837",
    "73c9505344d2bb49daf58aa0c348fdd9ec05c62122b2147c106035e38cf77ae9"
  ],
  [
    "unicode",
    "fc9ffa1ce87b1ea7da359620259fb30e06cd4373ed87bffe84b783cc6ba3ffd8",
    "cf673f1e8f90a7890e09ebdf7190c16eab6c46f465f1ca75666b8659ea973a70"
  ],
  [
    "unicode",
    "79e2b24683bc7df2f8bbda3bca3e3ef5c545da74571bfaa6ddb9134634b8e994",
    "18ff68bc067be024e6c98e203f62b04515f00013cba41391fd9bdfa1a2203e57"
  ],
  [
    "keyword",
    "36d6923c1677b366e4b33de45ad0e1c8fb3eddadcf50c2e18883f264edce8125",
    "5008f5a3d1880a862227d148fb04f216a22089473c5508cf3eec933d6380dcf4"
  ],
  [
    "keyword",
    "738994ee8fdc6076868d0e79ee47ff0659412f72b6506ece4ef35ec54f8ced88",
    "20e03c28c78374f60964ddb99158dddf5045ee04b8f3caf30587ff1a613848ca"
  ],
  [
    "directMember",
    "827cab3f08def9217c4f686c1ebbdb9f0a8c0b1e28602cd5a55642c08f3bd94e",
    "2bc53c18673b974e96443464f06920dfeab091bc4105e6c1b509849fe813fe25"
  ],
  [
    "directMember",
    "bc530440e201dee70d972f9b7d994a52542a7f53da56ea267fe5b78060777fc1",
    "668e5aed0d57d6c363e0b5fdddc2c410e9e6082612a2d75bffffa7ce0f06cf6b"
  ],
  [
    "memberDirect",
    "6f670658190397f0854270401f264c504276f5a2ae5a5c16e0b3d426b2bf14ab",
    "b1012a2b97da295529be5abc56abac678e8e86c8db9472d699aea4124aad896e"
  ],
  [
    "memberDirect",
    "8774209f4c90f7959f054b7b87809b6f93ad1d06f6e4e9b92db13c19211802c0",
    "1d06ff6ad4e3104d8b3e850cc87c0d2636a33040ecf10a6a407491d4a5279087"
  ],
  [
    "numericDirectMember",
    "0ebcd7414bbac6262e86bb36c275b2fa96f09d8bd7e3a62b90b92301d7fd66b3",
    "cd5c0da0d5c8d3c41a8c1a22fe52a7eba95e2aaadeada7efc216dde0e7db4ae0"
  ],
  [
    "numericDirectMember",
    "f37fb6d9534cd150ba9e7f0c7dc4894d50e778bd95805b8ae04c441a833840a8",
    "e7719a19f42280aa76729447134aea1652cfbc03d378e70f7f69fb9edf4791f8"
  ],
  [
    "memberDirectNumeric",
    "59932bd2890d2b6d3f0d7c37dd169f96aa4664ee92de572f7f926c23c0030c18",
    "5e839fcc6286778fbca8b09cfa748a60b44720bddaa191862bd4da4836843e95"
  ],
  [
    "memberDirectNumeric",
    "7a6631534956a9f561441a78c5ef17fb20449050c0b4f914cef120ac0a9b3424",
    "1d049fefd079053cac3b018eb689312f923e39141722155a6dff67208541e22f"
  ],
  [
    "numericMemberMix",
    "6d4ee42da386ec939c078cf5f9a5c35293e42e79e341818baffb2dca587adf4c",
    "0588f9c22a9ffd1286e68dc2daf8c1140ee1d4d29a1e03516cf07df99b766da9"
  ],
  [
    "numericMemberMix",
    "28d2d58ab127c7e1fc908a9ec89927db55aacb1bf0f36f3f4859d16bc4a77abc",
    "e9777a7f9a71d72e5055a149a9bc66bd2618d4e3c2860d2d41fd6569474e8c9a"
  ],
  [
    "memberNumericMix",
    "bc9442983af13a5bad79898ca5a6c072fc11eb0466329dad9c5057b3bdc76ac3",
    "f1dc5f6e458edb293a8bce97eba5cba5393d94124c6e10c975a349038b67d66c"
  ],
  [
    "memberNumericMix",
    "09800eba532c8b7d5c33a6762af715e1cd70ab38f6e98a61555ff9f3ea5e28f0",
    "7c6f13ef3d4dcc5954e5dd0d4ed3dc4d530cc74d06bf3f038c43eea97ca280b7"
  ]
];

const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const range=(start,end)=>({start,end});
const span=(u,n)=>range(n.getStart(u.file),n.end);
const oldOpts=i=>i%2?{sourceTrivia:'preserve'}:{};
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
  const fn=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='run'),sw=fn.body.statements[0],sel=sw.expression,cb=sw.caseBlock;
  assert.ok(ts.isSwitchStatement(sw));assert.ok(ts.isPropertyAccessExpression(sel));assert.equal(sel.questionDotToken,undefined);
  assertDeclaration(u,sel.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[0]));
  const sym=u.checker.getSymbolAtLocation(sel.name),ds=sym.declarations;
  assert.ok(ds.length>=1&&ds.every(d=>ts.isPropertySignature(d)&&d.getSourceFile()===u.file));
  const b=cb.clauses.flatMap(c=>c.statements).find(ts.isBreakStatement);
  assert.equal(ts.findAncestor(b.parent,a=>ts.isSwitchStatement(a)||ts.isIterationStatement(a,false)),sw);assert.equal(b.label,undefined);
  for(const c of cb.clauses){assert.equal(c.parent,cb);assertDeclaration(u,c.statements[0].expression.expression,ts.SyntaxKind.Parameter,span(u,fn.parameters[1]));}
  return {u,fn,sw,sel,cb,ds,b,sym};
}
function runtime(source,mode,name,values){
  const {run}=executeAuthored(source,mode);
  return values.map(x=>{const trace=[],value=run({get [name](){trace.push('get');return x;}},n=>trace.push(n));return [value,trace];});
}
function mapPaths(c,root){
  const {u,sw,sel,cb}=c;
  const nodes=[[root,sw],[root+'/selector',sel],[root+'/caseBlock',cb]];
  cb.clauses.forEach((v,i)=>{const path=root+'/caseBlock/clauses/'+i;nodes.push([path,v]);if(ts.isCaseClause(v))nodes.push([path+'/test',v.expression]);v.statements.forEach((s,j)=>nodes.push([path+'/body/'+j,s]));});
  return nodes.map(([path,n])=>[path,span(u,n)]);
}
test('native own formal member switch preserves compiler-selected property and independent retained replay modes',()=>{
  const keys=['member','middle','numericMember','union','iface','alias','unicode','keyword'];
  for(const kind of keys){
    const source=sources[kind],o=compiler(source),field=o.sel.name.text,idx=o.u.file.statements.indexOf(o.fn),root='/body/'+idx+'/body/0',block=root+'/caseBlock';
    if(kind==='member'){
      assert.deepEqual(span(o.u,o.sw),range(71,153));assert.deepEqual(span(o.u,o.sel),range(78,89));assert.deepEqual(span(o.u,o.sel.expression),range(78,84));assert.deepEqual(span(o.u,o.sel.name),range(85,89));assert.deepEqual(span(o.u,o.ds[0]),range(28,39));assert.deepEqual(span(o.u,o.fn.parameters[0]),range(20,40));assert.deepEqual(span(o.u,o.cb),range(90,153));
    }
    if(kind==='union'){assert.equal(o.ds.length,2);assert.equal(o.sym.valueDeclaration,undefined);assert.deepEqual(span(o.u,o.sel),range(142,153));assert.deepEqual(span(o.u,o.fn.parameters[0]),range(91,104));}
    const vals=kind==='numericMember'?[0,1,7]:['start','ready',kind==='union'?'ready':'other'];
    const traces=kind==='middle'?[[42,['get',0,9,1]],[42,['get',1]],[42,['get',9,1]]]:[[42,['get',0,1]],[42,['get',1]],[42,['get',kind==='union'?1:9]]];
    for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
      const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
      assert.equal(trip.ok,true);const ir=parsed.ir.body[idx].body[0];
      assert.equal(ir.op,'ts.switch');assert.deepEqual(ir.selector,{kind:'member',parts:['action',field]});assert.equal(ir.text,o.sw.getText(o.u.file));
      assert.deepEqual(ir.caseBlock.clauses.map(c=>c.kind==='case'?c.test.value:null),kind==='middle'?['start',null,'ready']:kind==='numericMember'?[0,1,null]:['start','ready',null]);
      const br=ir.caseBlock.clauses.flatMap(c=>c.body).filter(v=>v.op==='ts.switch_break');assert.deepEqual(br,[{op:'ts.switch_break'}]);
      const local=parsed.links.filter(l=>l.at.startsWith(root+'/'));
      assert.deepEqual(local,[{at:root+'/selector',name:'action',binding:'/body/'+idx+'/params/0',capture:false},
        ...ir.caseBlock.clauses.map((_,i)=>({at:block+'/clauses/'+i+'/body/0/callee',name:'hit',binding:'/body/'+idx+'/params/1',capture:false}))]);
      assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.links,parsed.links);assert.deepEqual(parsed.diagnostics,[]);
      const old=historical.find(([k],i)=>k===kind&&i%2===index);
      assert.equal(sha(trip.code),old[2]);const g=compiler(trip.code);
      if(kind==='union'){assert.equal(g.ds.length,2);assert.equal(g.sym.valueDeclaration,undefined);}
      assert.deepEqual(rawAst(o.sw,o.u.file),rawAst(g.sw,g.u.file));
      if(index===1)assertRawAstEqual(o.u,g.u);else assert.notDeepEqual(rawAst(o.u.file,o.u.file),rawAst(g.u.file,g.u.file));
      assertDiagnosticIdentity(o.u,g.u);
      for(const mode of RUNTIME_MODES){assert.deepEqual(runtime(source,mode,field,vals),traces);assert.deepEqual(runtime(trip.code,mode,field,vals),traces);}
      const targets={target:['json','ts','facts','description'],sourceMap:true},request={from:'ts',source,...options};
      const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),trip.code);
      const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);
      assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,parsed.links);
      const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);
      const actual=out.files.find(f=>f.target==='ts').map,generated=mapPaths(g,root);
      for(const [path,r] of mapPaths(o,root)){
        const gen=generated.find(([p])=>p===path)[1];
        assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
        for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){
          assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;
          assert.deepEqual(m.find(v=>v.path===path),{path,...gen});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));
          assert.ok(!m.some(v=>v.path.startsWith(root+'/selector/parts')));
        }
      }
      assert.ok(!actual.some(m=>m.path.startsWith(root+'/selector/parts')));
      const events=JSON.parse(codeOf(out,'facts')).operations;
      assert.ok(events.filter(e=>e.at.startsWith(block+'/')).every(e=>e.scope===block&&e.syntactic&&e.conditional));
      assert.equal(events.filter(e=>e.action==='switch-break').length,1);assert.ok(!events.some(e=>e.action==='break'));
      assert.ok(events.filter(e=>e.at.startsWith(root+'/selector')).every(e=>e.scope==='/body/'+idx));
      assert.ok(codeOf(out,'description').includes('Leaves the owning switch'));
      const portable=convert(request,{target:['lira','py','ts']});
      assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.switch'&&i.path===root));
      if(kind!=='member')continue;
      const saved=JSON.parse(doc),downgraded=structuredClone(saved);downgraded.version=1;
      const deniedVersion=checked(JSON.stringify(downgraded));assert.equal(deniedVersion.ok,false);assert.deepEqual(deniedVersion.files,[]);assert.equal(importJSON(JSON.stringify(downgraded)).ir,null);
      const bad=[
        s=>s.text=s.text.replace('case "start":','case "open":'),
        s=>s.caseBlock.clauses[0].test.value='open',
        s=>s.selector.parts[1]='missing',s=>s.selector.parts.push('extra'),s=>s.selector.parts[0]='hit',
        s=>s.selector.target='/body/0/params/0',s=>s.selector.sourceSpan=range(78,89),s=>s.selector.parts[1]='k\\u0069nd',
        s=>s.caseBlock.clauses.reverse(),s=>s.caseBlock.extra=true,s=>s.caseBlock.clauses[0].scope='fake',
        s=>s.caseBlock.clauses[1].body[1].target=root,s=>s.caseBlock.clauses[1].body[1].op='break',
      ].map(fn=>d=>fn(d.ir.body[0].body[0]));
      if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
      for(const alter of bad){const forged=structuredClone(saved);alter(forged);refused(forged);}
      const edit=structuredClone(saved),sw=edit.ir.body[0].body[0];sw.text=sw.text.replace('case "start":','case "open":');sw.caseBlock.clauses[0].test.value='open';
      const written=checked(JSON.stringify(edit));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('case "open":'));assert.deepEqual(importJSON(codeOf(written,'json')).ir,edit.ir);
      assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);if(index===1)assert.equal(emit(edit.ir,'ts',{source}).code,null);
      const both=source+source.replace('function run','function again'),hybrid=JSON.parse(codeOf(convert({from:'ts',source:both,...options},{target:'json'}),'json'));
      hybrid.ir.body[1].body[0]=importTypeScript(both,undefined,{...options,[nativeMemberSwitchReadMode]:false}).ir.body[1].body[0];
      assert.equal(checked(JSON.stringify(hybrid)).ok,false);
    }
  }
  for(const [i,[kind,hash,textHash]] of historical.entries()){
    const doc=archived[i],text=sources[kind],options=oldOpts(i);
    assert.equal(sha(doc),hash);const old=importJSON(doc),prior=importTypeScript(text,undefined,{...options,[nativeMemberSwitchReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(sha(codeOf(back,'ts')),textHash);
    const fresh=roundTrip(text,undefined,options);assert.equal(fresh.ok,true);
    const newDoc=codeOf(convert({from:'ts',source:text,...options},{target:'json'}),'json'),r=checked(newDoc);
    assert.equal(r.ok,true);assert.equal(codeOf(r,'json'),newDoc);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    // Each lane disabled should affect only its own root. Both old lanes
    // remain independent of eligible member, even when both are activated.
    const all=fresh.before.ir.body.filter(v=>v.kind==='function');
    for(const [mode,which] of [[nativeSwitchReadMode,'numeric'],[nativeStringSwitchReadMode,'string'],[nativeMemberSwitchReadMode,'member']]){
      const only=importTypeScript(text,undefined,{...options,[mode]:false}).ir.body.filter(v=>v.kind==='function');
      for(const [j,fn] of all.entries()){
        const sw=fn.body[0],lane=sw.selector.kind==='member'?'member':sw.caseBlock.clauses[0].test.type==='number'?'numeric':'string';
        assert.equal(only[j].body[0].op,lane===which?'opaque':'ts.switch');
      }
    }
  }
  const m=sources.member;
  for(const [source,expected] of [
    [m.replace('kind:string','kind?:string'),[]],[m.replace('action.kind','action?.kind'),[]],
    [m.replace('action.kind','action["kind"]'),[]],[m.replace('{kind:string}','{nested:{kind:string}}').replace('action.kind','action.nested.kind'),[]],
    [m.replace('switch(action.kind)','const local=action;switch(local.kind)'),[]],
    ['class Action {kind:string="start";}\n'+m.replace('{kind:string}','Action'),[]],
    ['interface Action {get kind():string;}\n'+m.replace('{kind:string}','Action'),[]],
    [m.replace('{kind:string}','{[s:string]:string}'),[]],
    ...['any','unknown','string|null','string|undefined'].map(t=>[m.replace('kind:string','kind:'+t),[]]),
    ...['any','unknown','string|null','string|undefined','string|number'].map(t=>[
      m.replace('kind:string','kind:'+t).replace('switch(action.kind)','if(typeof action.kind!=="string")return 42;switch(action.kind)'),[]]),
    [m.replace('action.kind','action.k\\u0069nd'),[]],
    [m.replace('kind:string','kind:number'),[[2678,96,103,'"start"'],[2678,116,123,"'ready'"]]],
    [m.replace('action.kind','action.nope'),[[2339,85,89,'nope']]],
    [m.replace('case "start":hit(0);case \'ready\':hit(1);break;',''),[]],
    [m.replace('kind:string','kind:string|number').replace("'ready'",'1'),[]],
    ['type Action={kind:string;payload:number}|{kind:string;flag:boolean};\n'+m.replace('{kind:string}','Action'),[]],
    ['interface Base {kind:string;}\ninterface Action extends Base {}\n'+m.replace('{kind:string}','Action'),[]],
    [m.replace('case "start"','case /* comment */ "start"'),[]],
    [m.replace('hit(0);','let y=1;hit(y);'),[]],
    [m.replace('switch(action.kind)','outer:switch(action.kind)').replace('break;','break outer;'),[]],
    [m.replace('hit(0);','for(let i=0;i<1;i++){hit(i);break;}'),[]],
  ]){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(({code,start,end,text})=>[code,start,end,text]),expected);
    if(source.includes('if(typeof action.kind!==')){
      const fn=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='run'),sw=fn.body.statements.find(ts.isSwitchStatement);
      assert.equal(u.checker.getTypeAtLocation(sw.expression).flags,ts.TypeFlags.String);
      const ds=u.checker.getSymbolAtLocation(sw.expression.name).declarations;
      assert.equal(ds.length,1);const declared=u.checker.getTypeAtLocation(ds[0]),types=declared.isUnion()?declared.types:[declared];
      assert.ok(types.some(t=>!(t.flags&(ts.TypeFlags.String|ts.TypeFlags.StringLiteral))));
    }
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(source,undefined,options),prior=roundTrip(source,undefined,{...options,[nativeMemberSwitchReadMode]:false});
      assert.deepEqual(fresh,prior);assert.ok(fresh.before.ir.body.find(x=>x.name==='run').body.some(x=>x.op==='opaque'));
      if(source.includes('if(typeof action.kind!==')&&options.sourceTrivia){
        // The pre-existing strict unbraced guard refuses its own output;
        // the member lane must not repair or change that unrelated failure.
        assert.equal(fresh.ok,false);assert.ok(fresh.errors.some(e=>e.code==='unsupported-output'));
      }else{assert.equal(fresh.ok,true);assertDiagnosticIdentity(u,compileAuthored(fresh.code,CHECK_MODE));}
    }
  }
});
