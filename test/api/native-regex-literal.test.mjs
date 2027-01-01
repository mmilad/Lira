// LIRA-209: native exact RegexLiteral tokens in two bounded owners.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {convert} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,serializeIR,importJSON,operations} from '../../tools/bidirectional/index.mjs';
import {nativeRegexReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {emitPython,emitTypeScript} from '../../tools/emitters.mts';
import {printDSL} from '../../tools/bidirectional/dsl.mts';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';
const strict={sourceTrivia:'preserve'},fn=(t)=>'export function read(){return '+t+';}',cn=t=>'export const r='+t+';';
const digest=s=>createHash('sha256').update(s).digest('hex');
const val=(ir,c)=>c?ir.body[0].init:ir.body[0].body[0].value;
const path=c=>c?'/body/0/init':'/body/0/body/0/value';
const range=(n,f)=>({start:n.getStart(f),end:n.end});
function compiler(s,c){
  const u=compileUnit(s),st=u.file.statements[0],d=c?st.declarationList.declarations[0]:st.body.statements[0],outer=c?d.initializer:d.expression,n=ts.isParenthesizedExpression(outer)?outer.expression:outer;
  assert.ok(ts.isRegularExpressionLiteral(n));assert.deepEqual(u.diagnostics,[]);
  assert.equal(u.checker.typeToString(u.checker.getTypeAtLocation(n)),'RegExp');
  const ty=c?u.checker.getTypeAtLocation(d.name):u.checker.getReturnTypeOfSignature(u.checker.getSignatureFromDeclaration(st));
  assert.equal(u.checker.typeToString(ty),'RegExp');
  return {file:u.file,nodes:{'/body/0':st,...(c?{}:{'/body/0/body/0':d}),[path(c)]:n}};
}
test('native regex const and return retain exact token, pattern, flags and fresh state',()=>{
  const literals=[['/a/','a','','a'],['/a/gi','a','gi','A'],['/a\\/b/u','a\\/b','u','a/b'],['/[a-z]+/im','[a-z]+','im','A'],['/\\d{2}/g','\\d{2}','g','42'],['/a/dsy','a','dsy','a'],['/a/dgimsuy','a','dgimsuy','A'],['/a/ygmidus','a','ygmidus','A']];
  for(const [token,pattern,flags,match] of literals)for(const c of [false,true])for(const grouped of [false,true])for(const options of [{},strict]){
    const s=(c?cn:fn)(grouped?'('+token+')':token),r=roundTrip(s,undefined,options);
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(val(r.before.ir,c),{kind:'ts.regex_literal',pattern,flags,text:token,...(grouped?{grouped:true}:{})});
    const a=compiler(s,c),b=compiler(r.code,c);assert.deepEqual(triviaAstShape(a.file),triviaAstShape(b.file));
    assert.deepEqual(r.before.links,[]);assert.deepEqual(r.after.links,[]);
    const ops=operations(r.before.ir);assert.ok(!ops.some(o=>o.action==='opaque'));assert.deepEqual(operations(r.after.ir),ops);
    const out=convert({from:'ts',source:s,...options},{target:'ts',sourceMap:true}).files[0];assert.equal(out.code,r.code);
    for(const [p,n] of Object.entries(a.nodes)){
      const orig=range(n,a.file),generated=range(b.nodes[p],b.file);
      assert.deepEqual(r.before.spans[p],orig,p);assert.deepEqual(r.after.spans[p],generated,p);
      assert.deepEqual(out.map.find(m=>m.path===p),{path:p,...generated,source:{path:p,...orig}},p);
    }
    const json=serializeIR(r.before.ir).code;assert.equal(JSON.parse(json).version,options.sourceTrivia?3:2);assert.deepEqual(importJSON(json).ir,r.before.ir);
    const reopened=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];
    assert.equal(reopened.code,r.code);assert.deepEqual(reopened.map,out.map.map(({source,...m})=>m));
    for(const code of [s,r.code]){
      // Only fixed authored patterns are executed; never execute upstream/input patterns.
      const res=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,strict:true},reportDiagnostics:true});
      assert.deepEqual(res.diagnostics,[]);const exports={};new Function('exports',res.outputText)(exports);
      const get=()=>c?exports.r:exports.read(),x=get(),y=get();
      assert.ok(x instanceof RegExp);assert.equal(x.source,pattern);assert.equal(x.flags,[...flags].sort((a,b)=>'dgimsuvy'.indexOf(a)-'dgimsuvy'.indexOf(b)).join(''));
      assert.equal(x===y,c);assert.equal(x.lastIndex,0);assert.equal(y.lastIndex,0);assert.equal(x.test(match),true);
      assert.equal(x.lastIndex,flags.includes('g')||flags.includes('y')?match.length:0);
      assert.equal(y.lastIndex,c?x.lastIndex:0);x.lastIndex=0;assert.equal(x.test('!'),false);
      if(!c)assert.equal(get().lastIndex,0);
    }
  }
});
test('native regex preserves historical opaque replay, division, mixed maps and hostile refusals',()=>{
  const controls=[
    {c:true,source:cn('/a/'),v2:'a29d5f443068639eaec95e578d50a1b8e0b9b187078e64c52c2ca70271cfbac7',v3:'1c777e485c669f6fa10b68949ae809e779ec90e29ec2933e9f73a31ed5cec9d3',ts:'e671c8cbc106364509c1bbde8a69e499acd78fc185a33dfb4af4482e1bdddabc',map:2},
    {c:false,source:fn('/a\\/b/gi'),v2:'0566e6ae01e10ef91e0edb9d5839ef85ba1ed8c9d984541d4a745214ebf5d9af',v3:'85ac91910a033077e449c35ec9b5c24fe77ef0d60c239e24c0e67214c195fee1',ts:'1bcf5c4c87bc8433632c32426cbdc6c2f31deece6220014a9106495cf6b58a5c',map:3}
  ];
  for(const {c,source,v2,v3,ts:emitted,map} of controls)for(const options of [{},strict]){
    const old=importTypeScript(source,undefined,{...options,[nativeRegexReadMode]:false}),json=serializeIR(old.ir).code;
    assert.equal(val(old.ir,c).kind,'opaque');assert.equal(digest(json),options.sourceTrivia?v3:v2);assert.deepEqual(importJSON(json).ir,old.ir);
    if(options.sourceTrivia)assert.equal(roundTrip(source,undefined,{...options,[nativeRegexReadMode]:false}).ok,false);
    const replay=convert({from:'json',source:json},{target:'ts',sourceMap:true}).files[0];assert.equal(digest(replay.code),emitted);assert.equal(replay.map.length,map);assert.equal(replay.map.filter(m=>m.source).length,options.sourceTrivia?0:map);
    const current=importTypeScript(source,undefined,options),doc=JSON.parse(serializeIR(current.ir).code);
    for(const mutate of [
      ir=>{val(ir,c).text='/a/;evil();/b/'},ir=>{val(ir,c).text='/a/gg'},ir=>{val(ir,c).pattern='fake'},ir=>{val(ir,c).flags='v'},
      ir=>{Object.assign(val(ir,c),{text:'/(a/',pattern:'(a',flags:''})},ir=>{val(ir,c).grouped=false},ir=>{val(ir,c).extra=true},
      ir=>{delete ir.module.sourceKind},ir=>{if(c)ir.body[0].modifiers={};else ir.body[0].params=[{name:'a',type:'number'}]},
    ]){const x=structuredClone(doc);mutate(x.ir);assert.equal(importJSON(JSON.stringify(x)).ir,null);}
    const v1=structuredClone(doc);v1.version=1;assert.equal(importJSON(JSON.stringify(v1)).ir,null);
    const combo=source+'\nexport const other=/b/;',mode={...options,[nativeRegexReadMode]:false};
    const mixed=importTypeScript(combo,undefined,options).ir;mixed.body[1]=importTypeScript(combo,undefined,mode).ir.body[1];assert.equal(serializeIR(mixed).code,null);
    const portable=convert({from:'ts',source,...options},{target:['py','lira']});assert.deepEqual(portable.files,[]);assert.ok(portable.issues.some(x=>x.keyword==='ts.regex_literal'&&x.path===path(c)));
    const bare=structuredClone(current.ir);delete bare.module.sourceKind;delete bare.module.tsTrivia;
    assert.throws(()=>emitPython(bare),/Native projection/);assert.throws(()=>emitTypeScript(bare),/Native projection/);assert.throws(()=>printDSL(bare),/regex literal/);
    for(const token of ['/a/v','/a/gg','/a/z','/a/uv','/(a/','/[z-a]/','((/a/))','(/*doc*//a/)','/[a/']){
      const x=importTypeScript((c?cn:fn)(token),undefined,options);assert.ok(!JSON.stringify(x.ir).includes('"kind":"ts.regex_literal"'),token);
    }
  }
  for(const source of ['const r=/a/;','export const r:RegExp=/a/;','export let r=/a/;','export const r=/a/,s=/b/;','function read(x:number){return /a/;}','async function read(){return /a/;}','function read<T>(){return /a/;}','function read():RegExp{return /a/;}','export class C{read(){return /a/;}}']){
    assert.ok(!JSON.stringify(importTypeScript(source).ir).includes('"kind":"ts.regex_literal"'),source);
  }
  for(const options of [{},strict])for(const q of ['const q=12/3;','const q=(12/3);']){
    const source=q+cn('/a/'),r=roundTrip(source,undefined,options);assert.ok(r.ok);assert.equal(r.before.ir.body[0].init.op??r.before.ir.body[0].init.operator,'/');assert.equal(r.before.ir.body[1].init.kind,'ts.regex_literal');
    const before=compileUnit(source),after=compileUnit(r.code);
    if(options.sourceTrivia)assert.deepEqual(triviaAstShape(before.file),triviaAstShape(after.file));
    else {
      const old=roundTrip(source,undefined,{[nativeRegexReadMode]:false});assert.ok(old.ok);
      assert.deepEqual(triviaAstShape(compileUnit(old.code).file.statements[0]),triviaAstShape(after.file.statements[0]));
      assert.deepEqual(triviaAstShape(before.file.statements[1]),triviaAstShape(after.file.statements[1]));
    }
    assert.deepEqual(before.diagnostics,after.diagnostics);
  }
  const ordinary='export function unrelated(x:Missing){return x;}';
  const generator='export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}';
  const caught='export function run(value:any){try{throw value;}catch({message}:any){return message;}}',big='export function big(){return 1_000n;}';
  for(const c of [false,true]){
    const source=(c?cn:fn)('/a/gi')+'\n'+[big,generator,caught,ordinary].join('\n'),prior=importTypeScript(source,undefined,{[nativeRegexReadMode]:false}),cur=importTypeScript(source);
    const a=convert({from:'json',source:serializeIR(prior.ir).code},{target:'ts',sourceMap:true}).files[0],b=convert({from:'json',source:serializeIR(cur.ir).code},{target:'ts',sourceMap:true}).files[0],direct=convert({from:'ts',source},{target:'ts',sourceMap:true}).files[0];
    const siblings=f=>f.map.filter(m=>!/^\/body\/0(?:\/|$)/.test(m.path)).map(m=>[m.path,f.code.slice(m.start,m.end)]);
    assert.deepEqual(siblings(a),siblings(b));assert.deepEqual(siblings(direct),siblings(b));
  }
});
