// LIRA-289: finite named default function, exact local/module identity.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,resolveProject,compareNativeImports,typescript,symbolsOf} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mjs';
import {nativeDefaultFunctionReadMode,runtimeDefaultImportReadMode,nativeDoWhileReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "D": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\n",
  "E": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nexport { run };\n",
  "ID": "import helper from \"./dep.mjs\";\nfunction normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\n",
  "DI": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nimport helper from \"./dep.mjs\";\n",
  "WD": "export function repeat(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\nfunction normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\n",
  "DW": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nexport function repeat(work:()=>void,again:()=>boolean):number {do{work();}while(again());return 42;}\n",
  "SIMPLE": "export default function sum(x:number):number{return x+1;}\n",
  "INFERRED": "export default function sum(x:number){return x+1;}\n",
  "IDENTITY": "export default function identity(x:number):number{return x;}\n",
  "CONSTANT": "export default function constant(x:number):number{return 7;}\n",
  "SPACED": "export default function sum(x: number): number { return x + 1; }\n"
};
// Actual historical documents, losslessly compressed; original hashes checked.
const archived=JSON.parse(gunzipSync(Buffer.from("H4sIAAAAAAAAA+1aXY/aOBT9KxZPoFJW0660Uud1tS993L6V0cpDDOPWsVPHobAj/nsVjEnsGCYdPpqSwwsk17Gv79e5J+bz4HkqCZkOlkznXMnp4AN5N7a3uC6vtvLyMlVJIVjtVnlTZeWNSjiuRJKmzAq5zArjyXJV6Bn7yGXiP25HbMZuzUeVrMsRn92j+6XriydszmV98VL4dT/5vJAzs92bN6DSTyqdUsH/D6dIVcLnnOl8u+mNJ8uopmnu6RboF66y8ma3UrPOnA5F+si0s4D9bKqLB29xzUyhZe4/6Y1oGC6qnDOgnS+i35KKwnd5zMCazRvPNvbuizeH9ul+VtaOulxl9FsR+ktQuSjoYremyQNxvpaGrqzwn11M/M1mgmoaCQ/DVsaOZatMaUMSNqeFMMSFE9GFHK4+WPOPdt/k2dqS7GNquBrdb6rtv7CvU0NZqBkVR8O4bni3t1JgdMEqGYLdl1UumFEhotFeClj8+Tbp4ttPFzJMGd8p7hGqF03HRC3QXpEXcpeE+UvqiRuRR/Pb/theb6ZyMxhHkOj9r0Oi2hCTf9J8yWng2rolTT4xuzFeZC5oZr3jh/RMLZlmiZUEFgH4NYOmy/UA4Afw602wA/zI1cAPNIyQSAojOX0ZkAhI1MNgBxKRsyDR8Txwcen5mRv2c1G4tWLDz1Rwup1GFkKcBTFBFwHSXa9bAGmAdG+CHSBNANK/O63lacS8dgk7YPJHwrJJ+qVRQ81asH2pKuvhqT6KTRP4aTp4YiI7VjCuVF3RKKBRQKOARgGNQkwVHKp2miUD82MOAeYfUg6YD8wH5rsBwPyoKjhLbg/AQCIgEZAISAQk8j7dRqLjeXCznKoNAIN0A/O7XgaB+cD83gQ7MJ8A88lFMb93pFuzjNHQUb+ibH1X+uuRynW0MER3GVHlISL2atxS8eQ4Xo5bbocuKI9Vuuvu51EpwWijnh0sERet/iafJOq/709csIhhonNF5vPnPAAJL4LCa6qxjdBIQY4uv0eHh1AaFPDQiWWDLhNudhWpA4i4i+WfwsQQlJqJsG/yEvVcmnY4ut9sg2O4XW84Gt0HRf147p2pyRDcME3jVm22UZFB+2X+fHdeYAbXAtcC1wLXAtfyPt3mWtMWpKMXLxr9qrPO2L+1OuUS/u0jlwnT+dvlXa2W2B9gRv6AVkzC5JNbI0fn3BL4EfjR6SgGfuR0Bj86YPw+tIzgR+BHvQl28COCf0ICiXaPdSw5gURAot4EO5CIXOFfEXibhHP2w/vBeyS8Rzq9xuI9ktP5wu+Rpi1IBw5lungoA2YEZgRmBGYEZhRTBcyoGoVzdpyz+xqBHwXj/RvgR+BH3r0bO5TpQh+aF2mjD3Vt6OrNndd9tnFCL0hqYBH4Hcl3uhOQdT3LOqTbla3PEyYNN+vDhQ+Jd6OJdwHXIwVf4YeZkrmh0hz0w19IwRtNwQu4Hin46h6EOB8Qd/ZAXCUkb8jdPUEa3mYansH9Dz8AsvcvHvB/AAA=","base64")).toString("utf8"));
const historical=[
  [
    "D",
    "34b0de3747b42266d37a5eab6ee0d46d54d377d52ffde37798c5a7af0a5401d8",
    "274507e17e1d6ef22259276f0b1994183f2e2b6f67898f87e9be3234e31e55fb"
  ],
  [
    "D",
    "56c0127f6610e7f202d8425966479c76e722347d9f016d6388406de4f4161b52",
    "274507e17e1d6ef22259276f0b1994183f2e2b6f67898f87e9be3234e31e55fb"
  ],
  [
    "E",
    "de9b347a9e5aa7c5ab38cf2ef7a683e53b871ee13aaff042e0d5692ed0c660e8",
    "5d589bcf2899b73ebf64ac8ae3a4f5695f1f6c0c8e000bb0060f23189c1f5862"
  ],
  [
    "E",
    "1bb605afecf4981d84c37449b9bf0d6af47111f24b38f7064023e40f0e77b9cc",
    "5d589bcf2899b73ebf64ac8ae3a4f5695f1f6c0c8e000bb0060f23189c1f5862"
  ],
  [
    "ID",
    "2f6e8af7d2fc83c1616ef023994cd982c64a0844ddfbec2d49f508bce9dbb846",
    "473c95c3ab061b8f2e010d568c77134b5de1feb7f250ab530f7648fbf2625f21"
  ],
  [
    "ID",
    "896ddf730cc5dc85ee0d9ffb3c9e8e38de337b82964283e7b587ff20ca87c6f2",
    "473c95c3ab061b8f2e010d568c77134b5de1feb7f250ab530f7648fbf2625f21"
  ],
  [
    "DI",
    "c9c1a1c224544cece39c291e305bedde8d131822db6280c6e655b548a0149386",
    "1c9e2d7ca7381532c52649450f0fa98d3820d9b7a8079d9c6a5387abec5f92c7"
  ],
  [
    "DI",
    "0582861d727b8ef400d83c9cc09c0a3832720edc9b56e54b08c08c7e90f616c7",
    "1c9e2d7ca7381532c52649450f0fa98d3820d9b7a8079d9c6a5387abec5f92c7"
  ],
  [
    "WD",
    "77aa400f7733c971adaf817901915a6c507ce1cf9195589841a1196a7c5bc000",
    "9884fe33a7801ef4a18cc9ad2ec9f01154f64a2ad6523ff1a6089753db0516d5"
  ],
  [
    "WD",
    "0b2eb27de0e54c5c43b0a4334c214976f4cdd848b9464905d29544d20703de47",
    "0aac30fc3c8130e064197a12c7012b1c7c60cd0ea0814b5763e7107e56ee8c5d"
  ],
  [
    "DW",
    "89415640cbff159b7118b692f931f4dce1f2bb1103366d78e0d6d6ad6d2d30ff",
    "8a51fd0df74d90632d0a4efcba18dfbc16fba55636b0ce41a01609f91313b5fc"
  ],
  [
    "DW",
    "9fd33e04d8ea70e7566e6cd7da1e794c6356f48adad29c9c3811916e393166ae",
    "bf63a48801f8a22be6913676ae4aa9cc0f8c4b0c5cc79e2988bd10de3dd24ca1"
  ],
  [
    "SIMPLE",
    "469f8d40ed05db58d5ec24949655d2e61e3fcc4f9f7439e049f559f33ce0930f",
    "9749e23991a868e865598caf8030a1acc81d215c7a7d6fc56618441948fd8596"
  ],
  [
    "SIMPLE",
    "8a386b714062425b713e22110c092310a44fc9dc0c08f7f2b1d56813f6b6e62d",
    "9749e23991a868e865598caf8030a1acc81d215c7a7d6fc56618441948fd8596"
  ],
  [
    "INFERRED",
    "762658bdcb5a1c1241f759af47fc3c92c2feef0f4bed31973eedcbc8b9646c45",
    "d38d34b239dda7ef79e5bb0bb02d1ff63050d9d9330787369d8dd98ac147e652"
  ],
  [
    "INFERRED",
    "7c10ebda7cb32f45ee5ca353a15f53c9934da3f4d978889069e289a7225a279e",
    "d38d34b239dda7ef79e5bb0bb02d1ff63050d9d9330787369d8dd98ac147e652"
  ],
  [
    "IDENTITY",
    "d676244adab71050bfcfb467f73ccaca2fcf692cc73567ab683574cf3f61047b",
    "6c8ab619577b9273b03277ddfdcb20339e3e7981ca742f78abafa0e2ea965bf9"
  ],
  [
    "IDENTITY",
    "d60d621d204046cba2631f8d93fd2d38a700c3c5a665995f151c8fe7fa3b1478",
    "6c8ab619577b9273b03277ddfdcb20339e3e7981ca742f78abafa0e2ea965bf9"
  ],
  [
    "CONSTANT",
    "d926c377d3caa489e7319f4281aca6b3fb4059a773838c2981dec304d9dd85e5",
    "6ff179ef67eeb708145696f595bbcd10ab28d776399dd56755a89ceec07acf61"
  ],
  [
    "CONSTANT",
    "e449ec6041fa094c6268c8bff876252ea3fa8b17ad67494a76e205c418508e57",
    "6ff179ef67eeb708145696f595bbcd10ab28d776399dd56755a89ceec07acf61"
  ],
  [
    "SPACED",
    "a38ee78a5fb3f9d730073b4cf7d74f171942373958767b302db3a7df2cfe3b03",
    "77225f0f7b5daded9edc1a984d1cf4bad5638240667528aff0a8a56e84a51108"
  ],
  [
    "SPACED",
    "4a5841d7c6d5020f5b502f47315c98bca1b229bae262f7df349a17c8296e104d",
    "77225f0f7b5daded9edc1a984d1cf4bad5638240667528aff0a8a56e84a51108"
  ]
];
const controls={
  "duplicateDefault": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nexport default function second(x:number):number{return x;}\n",
  "duplicateLocal": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nfunction run(x:number):number{return x;}\n",
  "wrong": "function normalize(x:number):number{return x;}\nexport default function run(x:number):number {return normalize(\"x\");}\nexport function local(x:number):number{return run(x);}\n",
  "anonymous": "export default function(x:number):number{return x+1;}\n",
  "async": "export default async function sum(x:number):Promise<number>{return x+1;}\n",
  "generic": "export default function sum<T>(x:number):number{return x+1;}\n",
  "overload": "export default function sum(x:number):number;\nexport default function sum(x:number):number{return x+1;}\n",
  "assignment": "function sum(x:number):number{return x+1;}\nexport default sum;\n",
  "klass": "export default class Sum {}\n",
  "comment": "export default /*x*/ function sum(x:number):number{return x+1;}\n",
  "zero": "export default function sum():number{return 1;}\n",
  "two": "export default function sum(x:number,y:number):number{return x+1;}\n",
  "string": "export default function sum(x:string):string{return x+1;}\n",
  "otherOp": "export default function sum(x:number):number{return x*1;}\n",
  "otherBody": "export default function sum(x:number):number{const y=x;return y;}\n",
  "forward": "export default function run(x:number):number {return normalize(x);}\nexport function local(x:number):number{return run(x);}\nfunction normalize(x:number):number{return x;}\n",
  "localShadow": "export default function sum(sum:number):number{return sum;}\n",
  "duplicateAssignment": "export default function sum(x:number):number{return x+1;}\nexport default 1;\n",
  "duplicateAlias": "export default function sum(x:number):number{return x+1;}\nexport { sum as default };\n",
  "unknownFormal": "export default function sum(x:any):number{return x+1;}\n",
  "inferredString": "export default function sum(x:string){return x+1;}\n"
};
const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const range=(start,end)=>({start,end});
const span=(u,n)=>range(n.getStart(u.file),n.end);
const oldOpts=i=>i%2?{sourceTrivia:'preserve'}:{};
const ref=name=>({kind:'ref',name});
const has=n=>!!n&&typeof n==='object'&&(Object.hasOwn(n,'nativeDefaultFunctionText')||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source,kind,mixed=false){
  const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);
  if(mixed&&['ID','DI'].includes(kind))assert.deepEqual(u.semantic.map(d=>d.code),[2792]);else assert.deepEqual(u.semantic,[]);
  const fn=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.modifiers?.some(t=>t.kind===ts.SyntaxKind.DefaultKeyword));
  const symbol=u.checker.getSymbolAtLocation(fn.name),module=u.checker.getSymbolAtLocation(u.file),exports=u.checker.getExportsOfModule(module),d=exports.find(s=>s.name==='default');
  assert.equal(d,symbol);assert.equal(symbol.flags,ts.SymbolFlags.Function);assert.deepEqual(symbol.declarations,[fn]);assert.equal(symbol.valueDeclaration,fn);
  assert.equal(u.checker.resolveName(fn.name.text,fn.body,ts.SymbolFlags.Value,false),symbol);
  const p=fn.parameters[0],stmt=fn.body.statements[0],expr=stmt.expression;
  assert.equal(u.checker.getTypeAtLocation(p),u.checker.getNumberType());assert.equal(u.checker.getReturnTypeOfSignature(u.checker.getSignatureFromDeclaration(fn)),u.checker.getNumberType());
  if(ts.isCallExpression(expr)){
    const helper=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='normalize');
    assertDeclaration(u,expr.expression,ts.SyntaxKind.FunctionDeclaration,span(u,helper));assertDeclaration(u,expr.arguments[0],ts.SyntaxKind.Parameter,span(u,p));
    const local=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='local');
    assert.equal(u.checker.getSymbolAtLocation(local.body.statements[0].expression.expression),symbol);
    const alias=exports.find(s=>s.name==='run');
    if(kind==='E')assert.equal(u.checker.getAliasedSymbol(alias),symbol);else assert.equal(alias,undefined);
  }else if(ts.isBinaryExpression(expr))assertDeclaration(u,expr.left,ts.SyntaxKind.Parameter,span(u,p));
  else if(ts.isIdentifier(expr))assertDeclaration(u,expr,ts.SyntaxKind.Parameter,span(u,p));
  return {u,fn,p,stmt,expr};
}
function paths(c,root){
  const {u,fn,p,stmt,expr}=c,at=root+'/body/0/value';
  const pairs=[[root,fn],[root+'/params/0',p],[root+'/body/0',stmt],[at,expr]];
  if(ts.isCallExpression(expr))pairs.push([at+'/callee',expr.expression],[at+'/args/0',expr.arguments[0]]);
  if(ts.isBinaryExpression(expr))pairs.push([at+'/left',expr.left],[at+'/right',expr.right]);
  return pairs.map(([path,n])=>[path,span(u,n)]);
}
function runtime(source,mode,kind,name){
  const e=executeAuthored(source,mode);
  assert.deepEqual(Object.keys(e).sort(),kind==='D'?['default','local']:kind==='E'?['default','local','run']:['default']);
  assert.equal(e.default.name,name);assert.equal(e.default(7),['SIMPLE','INFERRED','SPACED'].includes(kind)?8:7);
  if(kind==='D'||kind==='E')assert.equal(e.local(8),8);if(kind==='E')assert.equal(e.run,e.default);else assert.equal(Object.hasOwn(e,name),false);
}
test('native named default function preserves local identity and exact default export through retained checked replay',()=>{
  for(const kind of ['D','E','SIMPLE','INFERRED','IDENTITY','CONSTANT','SPACED']){
    const source=sources[kind],o=compiler(source,kind),i=o.u.file.statements.indexOf(o.fn),root='/body/'+i,at=root+'/body/0/value',name=o.fn.name.text;
    if(kind==='D'){assert.deepEqual(span(o.u,o.fn),range(47,114));assert.deepEqual(span(o.u,o.fn.name),range(71,74));assert.deepEqual(span(o.u,o.p),range(75,83));assert.deepEqual(span(o.u,o.stmt),range(93,113));assert.deepEqual(span(o.u,o.expr),range(100,112));assert.deepEqual(span(o.u,o.expr.expression),range(100,109));assert.deepEqual(span(o.u,o.expr.arguments[0]),range(110,111));}
    for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
      const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options);
      assert.equal(trip.ok,true);const node=parsed.ir.body[i],expr=ts.isCallExpression(o.expr)?{kind:'call',callee:ref('normalize'),args:[ref('x')]}:ts.isBinaryExpression(o.expr)?(index?{kind:'ts.grouped_binary',operator:'+',left:ref('x'),right:{kind:'literal',type:'number',value:1},text:o.expr.getText(o.u.file)}:{kind:'binary',op:'+',left:ref('x'),right:{kind:'literal',type:'number',value:1}}):ts.isIdentifier(o.expr)?ref('x'):{kind:'literal',type:'number',value:7};
      assert.deepEqual(node,{op:'define',kind:'function',name,modifiers:{export:true},params:[{name:'x',type:'number'}],returns:kind==='INFERRED'?null:'number',body:[{op:'return',value:expr}],nativeDefaultFunctionText:o.fn.getText(o.u.file)});
      const link=(at,name,binding)=>({at,name,binding,capture:false});
      const links=ts.isCallExpression(o.expr)?[link('/body/0/body/0/value','x','/body/0/params/0'),link(at+'/callee','normalize','/body/0'),link(at+'/args/0','x',root+'/params/0'),link('/body/2/body/0/value/callee','run',root),link('/body/2/body/0/value/args/0','x','/body/2/params/0')]:ts.isBinaryExpression(o.expr)?[link(at+'/left','x',root+'/params/0')]:ts.isIdentifier(o.expr)?[link(at,'x',root+'/params/0')]:[];
      assert.deepEqual(parsed.links,links);assert.deepEqual(trip.after.links,links);assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(parsed.diagnostics,[]);
      const symbols=symbolsOf(parsed.ir);assert.ok(symbols.some(s=>s.path===root&&s.kind==='function'&&s.name===name));assert.ok(!symbols.some(s=>s.name==='default'));
      const old=historical.find(([k],j)=>k===kind&&j%2===index);assert.equal(sha(trip.code),old[2]);const g=compiler(trip.code,kind);assertRawAstEqual(o.u,g.u);assertDiagnosticIdentity(o.u,g.u);
      for(const mode of RUNTIME_MODES){runtime(source,mode,kind,name);runtime(trip.code,mode,kind,name);}
      const targets={target:['json','ts','facts','description'],sourceMap:true},request={from:'ts',source,...options};
      const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));assert.equal(codeOf(out,'ts'),trip.code);
      assert.ok(codeOf(out,'description').includes('local name distinct from the default export'));
      const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);
      assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,parsed.links);
      const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);
      const actual=out.files.find(f=>f.target==='ts').map,generated=paths(g,root);
      for(const [path,r] of paths(o,root)){
        const gen=generated.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gen,source:{path,...r}});
        for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){
          assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;assert.deepEqual(m.find(v=>v.path===path),{path,...gen});assert.ok(m.every(v=>!Object.hasOwn(v,'source')));
        }
      }
      const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.export.default'&&i.path===root));
      if(!['D','SIMPLE'].includes(kind))continue;
      const saved=JSON.parse(doc),downgraded=structuredClone(saved);downgraded.version=1;assert.equal(checked(JSON.stringify(downgraded)).ok,false);
      const bad=[s=>s.nativeDefaultFunctionText=s.nativeDefaultFunctionText.replace('return ','return 7+'),s=>s.nativeDefaultFunctionText=null,s=>s.name='changed',s=>s.params[0].name='changed',s=>s.modifiers.export=false,s=>s.modifiers.default=true,s=>s.body[0].value={kind:'literal',type:'number',value:7},s=>s.extra=true,s=>s.params[0].sourceSpan=range(75,83),s=>s.params[0].binding='/body/0'].map(fn=>d=>fn(d.ir.body[i]));
      if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
      for(const alter of bad){const forged=structuredClone(saved);alter(forged);refused(forged);}
      const edit=structuredClone(saved),edited=edit.ir.body[i];edited.params[0].name='y';edited.nativeDefaultFunctionText=edited.nativeDefaultFunctionText.replace('x:number','y:number').replace(kind==='D'?'normalize(x)':'x+1',kind==='D'?'normalize(y)':'y+1');(kind==='D'?edited.body[0].value.args[0]:edited.body[0].value.left).name='y';if(index&&kind==='SIMPLE')edited.body[0].value.text='y+1';
      const written=checked(JSON.stringify(edit));assert.equal(written.ok,true);assert.ok(codeOf(written,'ts').includes('y:number'));assert.deepEqual(importJSON(codeOf(written,'json')).ir,edit.ir);assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);if(index===1)assert.equal(emit(edit.ir,'ts',{source}).code,null);
    }
  }
  for(const [i,[kind,hash,textHash]] of historical.entries()){
    const doc=archived[i],text=sources[kind],options=oldOpts(i);
    assert.equal(sha(doc),hash);const old=importJSON(doc),prior=importTypeScript(text,undefined,{...options,[nativeDefaultFunctionReadMode]:false});
    assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const back=checked(doc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),doc);assert.equal(sha(codeOf(back,'ts')),textHash);
    const fresh=roundTrip(text,undefined,options);assert.equal(fresh.ok,true);assert.equal(sha(fresh.code),textHash);
    const newDoc=codeOf(convert({from:'ts',source:text,...options},{target:'json'}),'json'),r=checked(newDoc);
    assert.equal(r.ok,true);assert.equal(codeOf(r,'json'),newDoc);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    for(const [mode,key] of [[nativeDefaultFunctionReadMode,'nativeDefaultFunctionText'],[runtimeDefaultImportReadMode,'runtimeImport'],[nativeDoWhileReadMode,'doWhile']]){
      const only=importTypeScript(text,undefined,{...options,[mode]:false}).ir.body;for(const [j,n] of fresh.before.ir.body.entries()){
        const matches=key==='nativeDefaultFunctionText'?Object.hasOwn(n,key):key==='runtimeImport'?n.op==='import'&&n.style==='default':n.body?.[0]?.op==='ts.do_while';
        if(!matches)assert.equal(only[j].op,n.op);
        else if(key==='doWhile')assert.equal(only[j].body[0].op,'opaque');else assert.equal(only[j].op,'opaque');
      }
    }
    if(['ID','DI','WD','DW'].includes(kind)){
      const a=compiler(text,kind,true),b=compiler(fresh.code,kind,true);assert.deepEqual(rawAst(a.fn,a.u.file),rawAst(b.fn,b.u.file));assertDiagnosticIdentity(a.u,b.u);
    }
  }
  const app='import run from "./dep.mjs";\nexport function f(x:number):number{return run(x);}\n',type='import type run from "./dep.mjs";\nexport type R=typeof run;\n',named=app.replace('import run','import { run }');
  const nativeCompiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true};
  for(const [kind,a,d] of [['runtime',app,sources.D],['type',type,sources.D],['named',named,sources.D],['alias',named,sources.E]]){
    const original={'app.mts':a,'dep.mts':d};
    for(const [i,map] of [[0,original],...[{}, {sourceTrivia:'preserve'}].map(opts=>[1,Object.fromEntries(Object.entries(original).map(([k,v])=>[k,roundTrip(v,undefined,opts).code]))])]){
      const p=resolveProject({files:map,entry:'app.mts'}),r=compareNativeImports({files:map,compiler:nativeCompiler});
      assert.equal(r.status,'measured');assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);assert.equal(r.bindings.length,1);assert.equal(r.edges.length,1);assert.equal(r.edges[0].status,'verified');assert.deepEqual(p.reachable,kind==='type'?['app.mts']:['app.mts','dep.mts']);
      const [b]=r.bindings,offset=kind==='runtime'?7:kind==='type'?12:9,decl={file:'dep.mts',start:i?72:47,end:i?139:114};
      assert.deepEqual(b.at,range(offset+i*16,offset+i*16+3));assert.equal(b.typeOnly,kind==='type');assert.equal(b.imported,['type','runtime'].includes(kind)?'default':'run');
      if(kind==='named'){assert.equal(b.native.state,'export-missing');assert.equal(b.virtual.state,'not-exported');assert.equal(b.status,'missing');assert.deepEqual(p.links,[]);assert.deepEqual(r.diagnostics.map(({code,start,end,text})=>[code,start,end,text]),[[2614,offset+i*16,offset+i*16+3,'run']]);}
      else{assert.deepEqual(r.diagnostics,[]);assert.deepEqual(b.native.declarations,[decl]);assert.deepEqual(b.virtual.declaration,{...decl,path:'/body/1'});assert.deepEqual([b.status,b.relation,b.matched],['verified','exact',decl]);assert.deepEqual(p.issues,[]);assert.deepEqual(p.links,[{from:'app.mts',at:'/body/0/items/0',name:'run',to:'dep.mts',binding:'export',imported:kind==='alias'?'run':'default',declaration:'/body/1',...(kind==='type'?{lane:'type',meaning:'value'}:{})}]);}
    }
  }
  const forged=JSON.parse(codeOf(convert({from:'ts',source:sources.D},{target:'json'}),'json'));forged.ir.body.push(structuredClone(forged.ir.body[1]));refused(forged);
  const dx={duplicateDefault:[[2323,71,74,'run'],[2393,71,74,'run'],[2323,194,200,'second'],[2393,194,200,'second']],duplicateLocal:[[2393,71,74,'run'],[2393,179,182,'run']],wrong:[[2345,110,113,'"x"']],duplicateAssignment:[[2528,24,27,'sum'],[2528,58,75,'export default 1;']],duplicateAlias:[[2323,24,27,'sum'],[2323,67,81,'sum as default'],[2484,67,81,'sum as default']]};
  for(const [kind,source] of Object.entries(controls)){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(({code,start,end,text})=>[code,start,end,text]),dx[kind]??[]);
    for(const options of [{},{sourceTrivia:'preserve'}]){const fresh=roundTrip(source,undefined,options),prior=roundTrip(source,undefined,{...options,[nativeDefaultFunctionReadMode]:false});assert.deepEqual(fresh,prior);assert.equal(has(fresh.before.ir),false);assert.equal(fresh.ok,true);assertDiagnosticIdentity(u,compileAuthored(fresh.code,CHECK_MODE));}
  }
});
