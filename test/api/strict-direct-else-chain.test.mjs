// STMT-02.if-else packet 2: one shared structural assertion. The earlier
// one-edge, genuine Block, bare-arm and condition fixtures stay immutable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {roundTrip,emit,importTypeScript,importJSON,serializeIR,operations} from '../../tools/bidirectional/index.mjs';
import {strictDirectElseChainReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';
import {triviaAstShape} from '../../tools/bidirectional/ts-trivia-preserve.mjs';
import {ts} from '../../tools/bidirectional/platform.mjs';

const strict={sourceTrivia:'preserve'},old={...strict,[strictDirectElseChainReadMode]:false},registered=createLira({plugins:[typescript]});
const chainProfile='direct-else-chain-v1',childProfile='direct-else-child-v1';
const header='export function pick(a:()=>boolean,b:()=>boolean,c:()=>boolean,x:()=>number,y:()=>number,z:()=>number,last:()=>number){';
const body='if(a()){return x();}else if(b()){return y();}else if(c()){return z();}';
const final='else{return last();}';
const source=(tail='')=>header+body+tail+'}';
const raw=s=>triviaAstShape(compileUnit(s).file);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const site=ir=>ir.body[0].body[0];
function strip(ir){
  const copy=structuredClone(ir);delete copy.module.tsTrivia.elseChainSyntax;delete copy.module.tsTrivia.elseChildSyntax;
  for(let n=site(copy);n?.op==='if';n=n.else?.[0])delete n.directElseChild;
  return copy;
}
function execute(s,values,fail,wanted,answer){
  const exp={};new Function('exports',ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exp);
  const trace=[],boom={},cb=(label,v)=>()=>{trace.push(label);if(fail===label)throw boom;return v;};
  let got,thrown;
  try{got=exp.pick(...['a','b','c'].map((k,i)=>cb(k,values[i])),...['x','y','z','last'].map((k,i)=>cb(k,i+1)));}catch(e){thrown=e;}
  assert.deepEqual(trace,wanted);
  if(fail){assert.equal(thrown,boom);assert.equal(got,undefined);}else{assert.equal(thrown,undefined);assert.equal(got,answer);}
}
test('STMT-02.if-else: maximal consecutive direct compiler children preserve each edge, branch scope and lazy abrupt identity',()=>{
  const q='/body/0/body/0',names=['a','b','c'],calls=['x','y','z'];
  for(const tail of ['',final]){
    const s=source(tail),r=roundTrip(s,undefined,strict),before=r.before;
    assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(s),raw(r.code));assert.deepEqual(before.ir,r.after.ir);assert.deepEqual(before.links,r.after.links);assert.deepEqual(fingerprint(before.diagnostics),fingerprint(r.after.diagnostics));assert.equal(before.diagnostics.length,0);
    assert.equal(before.ir.module.tsTrivia.elseChildSyntax,childProfile);assert.equal(before.ir.module.tsTrivia.elseChainSyntax,chainProfile);
    assert.equal(site(before.ir).directElseChild,true);assert.equal(site(before.ir).else[0].directElseChild,true);assert.equal(site(before.ir).else[0].else[0].directElseChild,undefined);
    const prior=importTypeScript(s,undefined,old);assert.deepEqual(strip(before.ir),prior.ir);assert.deepEqual(before.links,prior.links);
    const req={from:'ts',source:s,...strict},out=convert(req,{target:['ts','json'],sourceMap:true});
    assert.ok(out.ok,JSON.stringify(out.issues));assert.deepEqual(out,registered.convert(req,{target:['ts','json'],sourceMap:true}));assert.deepEqual(importJSON(out.files[1].code).ir,before.ir);
    assert.deepEqual(importJSON(serializeIR(before.ir).code).ir,before.ir);
    const sourceFree=compile(before.ir,{target:'ts',sourceMap:true});assert.ok(sourceFree.ok);assert.deepEqual(raw(sourceFree.files[0].code),raw(s));assert.ok(sourceFree.files[0].map.every(m=>!m.source&&m.start===r.after.spans[m.path].start&&m.end===r.after.spans[m.path].end));
    function nodes(unit){
      const f=unit.file,fn=f.statements[0],mapped={};
      let n=fn.body.statements[0],p=q;
      for(let j=0;j<3;j++){
        assert.ok(ts.isIfStatement(n));assert.ok(ts.isBlock(n.thenStatement));
        assert.equal(unit.checker.getSymbolAtLocation(n.expression.expression).declarations[0],fn.parameters[j]);
        const ret=n.thenStatement.statements[0];
        assert.equal(unit.checker.getSymbolAtLocation(ret.expression.expression).declarations[0],fn.parameters[j+3]);
        Object.assign(mapped,{[p]:n,[p+'/condition']:n.expression,[p+'/condition/callee']:n.expression.expression,[p+'/then/0']:ret,[p+'/then/0/value/callee']:ret.expression.expression});
        if(j<2){
          const keyword=n.getChildren(f)[5];assert.equal(keyword.kind,ts.SyntaxKind.ElseKeyword);assert.equal(keyword.getText(f),'else');
          assert.equal(n.elseStatement.parent,n);n=n.elseStatement;p+='/else/0';
        }else if(tail){assert.ok(ts.isBlock(n.elseStatement));assert.equal(n.elseStatement.parent,n);mapped[p+'/else/0']=n.elseStatement.statements[0];}else assert.equal(n.elseStatement,undefined);
      }
      return mapped;
    }
    const a=compileUnit(s),g=compileUnit(r.code),original=nodes(a),generated=nodes(g);
    for(const [p,n] of Object.entries(original)){
      assert.deepEqual(before.spans[p],span(n,a.file),p);assert.deepEqual(r.after.spans[p],span(generated[p],g.file),p);
      const m=out.files[0].map.find(x=>x.path===p);assert.deepEqual(m.source,{path:p,...span(n,a.file)},p);assert.deepEqual({start:m.start,end:m.end},span(generated[p],g.file),p);
    }
    assert.deepEqual(before.links.map(l=>[l.name,l.binding]),names.flatMap((n,i)=>[[n,'/body/0/params/'+i],[calls[i],'/body/0/params/'+(i+3)]]).concat(tail?[['last','/body/0/params/6']]:[]));
    const paths=names.map((_,i)=>q+'/else/0'.repeat(i));
    assert.deepEqual(operations(before.ir).filter(x=>['branch','return'].includes(x.action)).map(x=>[x.action,x.name,x.at]),names.flatMap((n,i)=>[['branch',n+'()',paths[i]],['return',calls[i]+'()',paths[i]+'/then/0']]).concat(tail?[['return','last()',paths[2]+'/else/0']]:[]));
    for(const text of [s,r.code]){
      execute(text,[true,true,true],null,['a','x'],1);
      execute(text,[false,true,true],null,['a','b','y'],2);
      execute(text,[false,false,true],null,['a','b','c','z'],3);
      execute(text,[false,false,false],null,tail?['a','b','c','last']:['a','b','c'],tail?4:undefined);
      execute(text,[false,false,true],'c',['a','b','c'],undefined);
      execute(text,[false,true,true],'y',['a','b','y'],undefined);
    }
  }
  // Same generic structure with four conditions and distinct lexical Block
  // declarations, not another native syntax or depth-specific marker.
  const longer='export function pick(a:boolean,b:boolean,c:boolean,d:boolean){if(a){let x=1;return x;}else if(b){let x=2;return x;}else if(c){let x=3;return x;}else if(d){let x=4;return x;}}';
  const l=roundTrip(longer,undefined,strict);assert.ok(l.ok,JSON.stringify(l.errors));assert.deepEqual(raw(longer),raw(l.code));assert.deepEqual(l.before.links,l.after.links);assert.equal(l.before.ir.module.tsTrivia.elseChainSyntax,chainProfile);
  let edge=site(l.before.ir);for(let i=0;i<3;i++){assert.equal(edge.directElseChild,true);edge=edge.else[0];}assert.equal(edge.directElseChild,undefined);
  assert.equal(new Set(l.before.links.filter(x=>x.name==='x').map(x=>x.binding)).size,4);
  // Real Block boundaries and all old one-edge routes are not changed.
  for(const text of [header+body.replace('else if(b())','else {if(b())')+final+'}}',header+body.replace('else if(c())','else {if(c())')+final+'}}']){
    const r=roundTrip(text,undefined,strict);assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(raw(text),raw(r.code));assert.deepEqual(r.before,importTypeScript(text,undefined,old));assert.equal(r.before.ir.module.tsTrivia.elseChainSyntax,undefined);
  }
  // A missing/unproved edge must not yield a newly marked partial chain.
  for(const text of [
    source(final).replace('else if(b())','else /*boundary*/ if(b())'),
    source(final).replace('else if(c()){return z();}','else if(c())return z();'),
    source(final).replace('if(c())','if(missing())'),
    source(final).replace('if(c())','if((c()))'),
    source(final).replace('return y();','if(c())return y();'),
    source(final).replace('b:()=>boolean','a:()=>boolean'),
    source(final).replace('return y();','switch(1){case 1:return y();}'),
  ]){
    const x=importTypeScript(text,undefined,strict),y=importTypeScript(text,undefined,old);assert.deepEqual(x,y,text);assert.equal(x.ir?.module.tsTrivia?.elseChainSyntax,undefined,text);
    for(const target of ['json',['ts','json']]){const req={from:'ts',source:text,...strict};assert.deepEqual(convert(req,{target,sourceMap:true}),registered.convert(req,{target,sourceMap:true}),text);}
  }
  const doc=JSON.parse(serializeIR(importTypeScript(source(final),undefined,strict).ir).code);
  for(const change of [
    ir=>delete ir.module.tsTrivia.elseChainSyntax,ir=>ir.module.tsTrivia.elseChainSyntax='wrong',
    ir=>delete site(ir).directElseChild,ir=>delete site(ir).else[0].directElseChild,
    ir=>site(ir).else[0].directElseChild=false,ir=>site(ir).else[0].directElseChild=1,
    ir=>site(ir).else[0].else[0].directElseChild=true,
    ir=>site(ir).else[0].then[0].directElseChild=true,
    ir=>site(ir).else[0].else.push(structuredClone(site(ir).else[0].else[0])),
  ]){
    const ir=structuredClone(doc.ir);change(ir);assert.equal(emit(ir,'ts').code,null);assert.equal(serializeIR(ir).code,null);assert.equal(importJSON(JSON.stringify({version:3,ir})).ir,null);
  }
});
