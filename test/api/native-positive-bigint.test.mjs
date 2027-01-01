// LIRA-319: exact positive native bigint token (not a JSON number).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {convert} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mjs';
import {nativeBigintReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {emitPython,emitTypeScript} from '../../tools/emitters.mjs';
import {printDSL} from '../../tools/bidirectional/dsl.mjs';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';

const strict={sourceTrivia:'preserve'},path='/body/0/body/0/value';
const text=token=>'export function read(){return '+token+';}';
const source=text('9007199254740993n');
const digest=s=>createHash('sha256').update(s).digest('hex');
const val=ir=>ir.body[0].body[0].value;
const range=(n,f)=>({start:n.getStart(f),end:n.end});
function compiler(s,decimal){
  const u=compileUnit(s),fn=u.file.statements[0],ret=fn.body.statements[0],n=ts.isParenthesizedExpression(ret.expression)?ret.expression.expression:ret.expression;
  assert.ok(ts.isBigIntLiteral(n));assert.deepEqual(u.diagnostics,[]);
  assert.equal(u.checker.typeToString(u.checker.getTypeAtLocation(n)),decimal+'n');
  assert.equal(u.checker.typeToString(u.checker.getReturnTypeOfSignature(u.checker.getSignatureFromDeclaration(fn))),'bigint');
  return {file:u.file,nodes:{'/body/0':fn,'/body/0/body/0':ret,[path]:n}};
}
test('native positive bigint retains exact token, compiler precision, grouping and runtime',()=>{
  const literals=[['0n','0'],['9007199254740993n','9007199254740993'],['1_000n','1000'],['0xFFn','255'],['0Xffn','255'],['0b101n','5'],['0B1_01n','5'],['0o777n','511'],['0O7_7n','63']];
  for(const [token,decimal] of literals)for(const grouped of [false,true])for(const options of [{},strict]){
    const s=text(grouped?'('+token+')':token),r=roundTrip(s,undefined,options);
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(val(r.before.ir),{kind:'ts.bigint_literal',text:token,...(grouped?{grouped:true}:{})});
    const a=compiler(s,decimal),b=compiler(r.code,decimal);
    assert.deepEqual(triviaAstShape(a.file),triviaAstShape(b.file));
    assert.deepEqual(r.before.links,[]);assert.deepEqual(r.after.links,[]);
    const ops=operations(r.before.ir);assert.deepEqual(ops.map(o=>[o.action,o.at]),[['function','/body/0'],['return','/body/0/body/0']]);
    assert.deepEqual(operations(r.after.ir),ops);
    const out=convert({from:'ts',source:s,...options},{target:'ts',sourceMap:true}).files[0];
    assert.equal(out.code,r.code);
    for(const [p,n] of Object.entries(a.nodes)){
      const orig=range(n,a.file),generated=range(b.nodes[p],b.file);
      assert.deepEqual(r.before.spans[p],orig,p);assert.deepEqual(r.after.spans[p],generated,p);
      assert.deepEqual(out.map.find(m=>m.path===p),{path:p,...generated,source:{path:p,...orig}},p);
    }
    const json=serializeIR(r.before.ir).code;assert.equal(JSON.parse(json).version,options.sourceTrivia?3:2);
    assert.deepEqual(importJSON(json).ir,r.before.ir);
    const reopened=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];
    assert.equal(reopened.code,r.code);assert.deepEqual(reopened.map,out.map.map(({source,...m})=>m));
    for(const code of [s,r.code])for(const target of [ts.ScriptTarget.ES2020,ts.ScriptTarget.ES2022]){
      const res=ts.transpileModule(code,{compilerOptions:{target,module:ts.ModuleKind.CommonJS,strict:true},reportDiagnostics:true});
      assert.deepEqual(res.diagnostics,[]);const exports={};new Function('exports',res.outputText)(exports);
      const n=exports.read();assert.equal(typeof n,'bigint');assert.equal(n.toString(),decimal);
    }
  }
});
test('positive bigint preserves historical opaque replay and refuses hostile or unsupported forms',()=>{
  for(const options of [{},strict]){
    const mode={...options,[nativeBigintReadMode]:false};
    const old=importTypeScript(text('(9007199254740993n)'),undefined,mode);
    assert.equal(val(old.ir).kind,'opaque');
    const json=serializeIR(old.ir).code;
    assert.equal(digest(json),options.sourceTrivia?'e1c85a9b24c70e8f8a1299f24cde0f71df9708ea8e87aa31f5474a39a5937a48':'74e5143d8b4d8cc07f69e300569e9c22aff10971a96b2b4c77b673e67b3e508e');
    assert.deepEqual(importJSON(json).ir,old.ir);
    assert.equal(serializeIR(importTypeScript(source,undefined,mode).ir).code,json);
    if(options.sourceTrivia)assert.equal(roundTrip(source,undefined,mode).ok,false);
    const replay=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];
    assert.equal(digest(replay.code),'58f9cb689999d5f76467bef0c84bba7b6a400e6657b0cf972719eff05d7b6e00');
    assert.equal(replay.map.length,3);assert.equal(replay.map.filter(m=>m.source).length,options.sourceTrivia?0:3);
    const p=importTypeScript(source,undefined,options),doc=JSON.parse(serializeIR(p.ir).code);
    for(const mutate of [
      ir=>{val(ir).text='01n'},ir=>{val(ir).text='1n; throw 1'},ir=>{val(ir).text='1n\n'},ir=>{val(ir).text='-1n'},
      ir=>{val(ir).grouped=false},ir=>{val(ir).extra=true},ir=>{ir.body[0].params=[{name:'x',type:'number'}]},
      ir=>{ir.body[0].returns={kind:'ts.bigint'}},ir=>{delete ir.module.sourceKind}
    ]){const x=structuredClone(doc);mutate(x.ir);assert.equal(importJSON(JSON.stringify(x)).ir,null);}
    const v1=structuredClone(doc);v1.version=1;assert.equal(importJSON(JSON.stringify(v1)).ir,null);
    const combo=source+'\nexport function other(){return 2n;}';
    const mixed=importTypeScript(combo,undefined,options).ir;
    mixed.body[1]=importTypeScript(combo,undefined,mode).ir.body[1];assert.equal(serializeIR(mixed).code,null);
    const portable=convert({from:'ts',source,...options},{target:['py','lira']});assert.deepEqual(portable.files,[]);
    assert.ok(portable.issues.some(x=>x.keyword==='ts.bigint_literal'&&x.path===path));
    const bare=structuredClone(p.ir);delete bare.module.sourceKind;delete bare.module.tsTrivia;
    assert.throws(()=>emitPython(bare),/Native projection/);assert.throws(()=>emitTypeScript(bare),/Native projection/);assert.throws(()=>printDSL(bare),/bigint literal/);
    for(const s of ['01n','1.2n','1e2n','1__0n','1_n','0x_FFn','1N'].map(text))
      assert.equal(importTypeScript(s,undefined,options).ir,null,s);
    for(const s of [text('((1n))'),text('(/*doc*/1n)'),text('+1n'),'function f(x:number){return 1n;}','async function f(){return 1n;}','function f<T>(){return 1n;}','function f():bigint{return 1n;}','const x=1n;','function f(){const x=1;return 1n;}','export class C{read(){return 1n;}}']){
      const a=importTypeScript(s,undefined,options);assert.ok(!JSON.stringify(a.ir).includes('"kind":"ts.bigint_literal"'),s);
    }
    const signed=importTypeScript(text('-9007199254740993n'),undefined,options);assert.equal(val(signed.ir).kind,'ts.signed_bigint_literal');
  }
  const ordinary='export function unrelated(x:Missing){return x;}';
  const generator='export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}';
  const caught='export function run(value:any){try{throw value;}catch({message}:any){return message;}}';
  for(const rest of [ordinary,[generator,caught,ordinary].join('\n')]){
    const s=source+'\n'+rest,prior=importTypeScript(s,undefined,{[nativeBigintReadMode]:false}),cur=importTypeScript(s);
    const a=convert({from:'json',source:serializeIR(prior.ir).code},{target:'ts',sourceMap:true}).files[0];
    const b=convert({from:'json',source:serializeIR(cur.ir).code},{target:'ts',sourceMap:true}).files[0];
    const direct=convert({from:'ts',source:s},{target:'ts',sourceMap:true}).files[0];
    const siblings=f=>f.map.filter(m=>!/^\/body\/0(?:\/|$)/.test(m.path)).map(m=>[m.path,f.code.slice(m.start,m.end)]);
    assert.deepEqual(siblings(a),siblings(b));assert.deepEqual(siblings(direct),siblings(b));
    const last='/body/'+(cur.ir.body.length-1);
    assert.deepEqual(b.map.filter(m=>m.path===last||m.path.startsWith(last+'/')).map(m=>m.path),[last,last+'/body/0',last+'/body/0/value']);
  }
});
