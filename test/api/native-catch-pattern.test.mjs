// LIRA-318: finite checked native pattern catch, not a portable lowering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {convert} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,serializeIR,importJSON,emit,operations} from '../../tools/bidirectional/index.mjs';
import {nativeCatchPatternReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {emitPython,emitTypeScript} from '../../tools/emitters.mjs';
import {printDSL} from '../../tools/bidirectional/dsl.mjs';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';

const source='export function run(value:any){try{throw value;}catch({message}:any){return message;}}';
const strict={sourceTrivia:'preserve'},root='/body/0/body/0',p=root+'/catch/pattern',c=root+'/catch';
const target=p+'/elements/0/target',thrown=root+'/body/0/value',returned=c+'/body/0/value';
const digest=s=>createHash('sha256').update(s).digest('hex');
const stmt=ir=>ir.body[0].body[0];
function compilerNodes(s){
  const u=compileUnit(s),fn=u.file.statements[0],tr=fn.body.statements[0],d=tr.catchClause.variableDeclaration,e=d.name.elements[0],t=tr.tryBlock.statements[0],r=tr.catchClause.block.statements[0];
  const checker=u.checker,a=checker.getSymbolAtLocation(fn.parameters[0].name),b=checker.getSymbolAtLocation(e.name);
  assert.equal(a.valueDeclaration,fn.parameters[0]);assert.equal(b.valueDeclaration,e);
  assert.equal(checker.getSymbolAtLocation(t.expression),a);assert.equal(checker.getSymbolAtLocation(r.expression),b);
  assert.deepEqual(u.diagnostics,[]);
  return {file:u.file,nodes:{'/body/0':fn,'/body/0/params/0':fn.parameters[0],'/body/0/params/0/type':fn.parameters[0].type,[root]:tr,[root+'/body/0']:t,[thrown]:t.expression,[c]:d,[p]:d.name,[p+'/elements/0']:e,[target]:e.name,[c+'/type']:d.type,[c+'/body/0']:r,[returned]:r.expression}};
}
const range=(n,f)=>({start:n.getStart(f),end:n.end});

test('native shorthand catch binds a true compiler local and preserves strict AST, maps and runtime',()=>{
  for(const options of [{},strict]){
    const r=roundTrip(source,undefined,options);assert.ok(r.ok,JSON.stringify(r.errors));
    assert.deepEqual(stmt(r.before.ir),{op:'try',body:[{op:'ts.throw',value:{kind:'ref',name:'value'},text:'value'}],catch:{pattern:{kind:'ts.object_pattern',elements:[{kind:'ts.binding_element',target:{kind:'ts.binding_name',name:'message'}}]},type:{kind:'ts.any'},body:[{op:'return',value:{kind:'ref',name:'message'}}]},finally:null});
    const a=compilerNodes(source),b=compilerNodes(r.code);assert.deepEqual(triviaAstShape(a.file),triviaAstShape(b.file));
    const links=[{at:thrown,name:'value',binding:'/body/0/params/0',capture:false},{at:returned,name:'message',binding:target,capture:false}];
    assert.deepEqual(r.before.links,links);assert.deepEqual(r.after.links,links);
    assert.deepEqual(operations(r.before.ir).map(o=>[o.action,o.name,o.at]),[
      ['function','run','/body/0'],['try','catch',root],['read','value',thrown],['throw','value',root+'/body/0'],['bind','message',target],['read','message',returned],['return','message',c+'/body/0']]);
    assert.deepEqual(operations(r.after.ir),operations(r.before.ir));
    const out=convert({from:'ts',source,...options},{target:'ts',sourceMap:true}).files[0];
    assert.equal(out.code,r.code);
    for(const [path,n] of Object.entries(a.nodes)){
      const expected=range(n,a.file),generated=range(b.nodes[path],b.file);
      assert.deepEqual(r.before.spans[path],expected,path);assert.deepEqual(r.after.spans[path],generated,path);
      assert.deepEqual(out.map.find(m=>m.path===path),{path,...generated,source:{path,...expected}},path);
    }
    const json=serializeIR(r.before.ir).code,reopened=importJSON(json);
    assert.equal(JSON.parse(json).version,options.sourceTrivia?3:2);
    assert.deepEqual(reopened.ir,r.before.ir);assert.deepEqual(reopened.links,links);
    assert.deepEqual(reopened.spans,{});
    const generated=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];assert.equal(generated.code,r.code);
    assert.deepEqual(generated.map,out.map.map(({source,...m})=>m));
    for(const code of [source,r.code])for(const target of [ts.ScriptTarget.ES2015,ts.ScriptTarget.ES2022]){
      const res=ts.transpileModule(code,{compilerOptions:{target,module:ts.ModuleKind.CommonJS,strict:true},reportDiagnostics:true});
      assert.deepEqual(res.diagnostics,[]);const exports={};new Function('exports',res.outputText)(exports);
      let reads=0;assert.equal(exports.run({get message(){reads++;return 7}}),7);assert.equal(reads,1);
      assert.equal(exports.run({message:'text'}),'text');assert.equal(exports.run({}),undefined);
      assert.throws(()=>exports.run(null),TypeError);assert.throws(()=>exports.run(undefined),TypeError);
      const sentinel={};assert.throws(()=>exports.run({get message(){throw sentinel}}),x=>x===sentinel);
    }
    const portable=convert({from:'ts',source,...options},{target:['py','lira']});assert.deepEqual(portable.files,[]);
    assert.ok(portable.issues.some(x=>x.keyword==='ts.catch_pattern'&&x.path===p));
    assert.throws(()=>printDSL(r.before.ir),/catch pattern|source trivia/i);
    const bare=structuredClone(r.before.ir);delete bare.module.sourceKind;delete bare.module.tsTrivia;
    assert.throws(()=>emitPython(bare),/Native projection/);assert.throws(()=>emitTypeScript(bare),/catch pattern/);
  }
});

test('catch pattern retains old opaque exchange mode and rejects noneligible and hostile shapes',()=>{
  for(const options of [{},strict]){
    const old=importTypeScript(source,undefined,{...options,[nativeCatchPatternReadMode]:false});
    assert.equal(stmt(old.ir).op,'opaque');assert.deepEqual(old.links,[]);
    const json=serializeIR(old.ir).code;
    assert.equal(digest(json),options.sourceTrivia?'dba968d77372a25710935290923f7d86d8ec378b9a0166d427fd4567f47420d9':'bd8c069b862023c5977fa7296675ba877875fab6fa4d0ff59f9dfc4b9ddd9451');
    assert.deepEqual(importJSON(json).ir,old.ir);assert.equal(serializeIR(importJSON(json).ir).code,json);
    const replay=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];
    assert.equal(digest(replay.code),'af1220cb37dfd84e2867ae5e31e9937b194285e1580857cd774223f2a26b7ea1');
    assert.equal(replay.map.length,options.sourceTrivia?4:2);assert.equal(replay.map.filter(m=>m.source).length,options.sourceTrivia?0:2);
    const r=roundTrip(source,undefined,options),doc=JSON.parse(serializeIR(r.before.ir).code);
    for(const mutate of [
      ir=>{stmt(ir).catch.name='message'},ir=>{stmt(ir).catch.pattern.elements[0].key='other'},ir=>{stmt(ir).catch.pattern.elements[0].target.name='other'},
      ir=>{stmt(ir).body[0].text='message'},ir=>{ir.body[0].params[0].name='other'},ir=>{stmt(ir).catch.body[0].value.name='value'},
      ir=>{ir.body[0].params[0].type='number'},ir=>{delete ir.module.sourceKind}
    ]){const x=structuredClone(doc);mutate(x.ir);assert.equal(importJSON(JSON.stringify(x)).ir,null);}
    const v1=structuredClone(doc);v1.version=1;assert.equal(importJSON(JSON.stringify(v1)).ir,null);
    if(!options.sourceTrivia){
      // A retained async generator and a new catch must select the union of
      // their roots, never upgrade the previously ordinary sibling maps.
      const generator='export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}';
      const diagnosed='export function unrelated(x:Missing){return x;}';
      const combined=source+'\n'+generator+'\n'+diagnosed;
      const historical=importTypeScript(combined,undefined,{[nativeCatchPatternReadMode]:false});
      const current=importTypeScript(combined);
      assert.equal(current.ir.body[0].body[0].catch.pattern.kind,'ts.object_pattern');
      assert.ok(current.ir.body[1].nativeAsyncGeneratorText);
      const oldMap=convert({from:'json',source:serializeIR(historical.ir).code},{target:'ts',sourceMap:true}).files[0];
      const newMap=convert({from:'json',source:serializeIR(current.ir).code},{target:'ts',sourceMap:true}).files[0];
      const direct=convert({from:'ts',source:combined},{target:'ts',sourceMap:true}).files[0];
      const siblings=f=>f.map.filter(m=>/^\/body\/[23](?:\/|$)/.test(m.path))
        .map(m=>[m.path,f.code.slice(m.start,m.end)]);
      assert.deepEqual(siblings(newMap),siblings(oldMap));
      assert.deepEqual(siblings(direct),siblings(oldMap));
      assert.deepEqual(siblings(newMap).map(m=>m[0]),[
        '/body/2','/body/2/body/0','/body/2/body/0/value','/body/2/body/0/value/args/0',
        '/body/3','/body/3/body/0','/body/3/body/0/value'
      ]);
      for(const m of direct.map.filter(m=>/^\/body\/[23](?:\/|$)/.test(m.path))){
        assert.deepEqual(m.source,{path:m.path,...current.spans[m.path]});
      }
      assert.equal(newMap.map.some(m=>m.source),false);
    }
    // A checked historical unit can mix old opaque pattern catches with an
    // admitted identifier catch, but cannot mix old/new eligible patterns.
    const sibling=source.replace('run','second').replace('message','detail').replace('return message','return detail');
    const combo=source+'\n'+sibling;
    const historical=importTypeScript(combo,undefined,{...options,[nativeCatchPatternReadMode]:false});
    assert.deepEqual(importJSON(serializeIR(historical.ir).code).ir,historical.ir);
    const mixed=importTypeScript(combo,undefined,options).ir;mixed.body[1]=historical.ir.body[1];
    assert.equal(serializeIR(mixed).code,null);
    const withPlain=source+'\nexport function identifierCatch(value:any){try{throw value;}catch(e:any){return e;}}';
    const oldCombo=importTypeScript(withPlain,undefined,{...options,[nativeCatchPatternReadMode]:false});
    assert.equal(oldCombo.ir.body[1].body[0].catch.name,'e');assert.deepEqual(importJSON(serializeIR(oldCombo.ir).code).ir,oldCombo.ir);
    for(const text of [
      source.replace('{message}:any','{message}'),source.replace('{message}:any','{message}:unknown'),source.replace('{message}:any','{message}:number'),
      source.replace('{message}:any','{message:m}:any').replace('return message','return m'),
      source.replace('{message}:any','{message=1}:any'),source.replace('{message}:any','[message]:any'),
      source.replace('{message}:any','{...message}:any'),source.replace('{message}:any','{message,}:any'),
      source.replace('return message','return missing'),source.replace('return message','return value'),
      source.replace('throw value','throw 1'),source.replace('catch({message}','catch(/*doc*/{message}'),
      source.replace('value:any','value:any, x:any'),source.replace('function run','async function run'),
      source.replace('function run','function run<T>'),source.replace('catch({message}','catch({value}').replace('return message','return value'),
      'const message=1;'+source,'export class C{'+source.replace('export function run','run')+'}'
    ]){const a=importTypeScript(text,undefined,options);const json=JSON.stringify(a.ir);assert.ok(!json.includes('"pattern":{"kind":"ts.object_pattern"'),text);}
  }
});
