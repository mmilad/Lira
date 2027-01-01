// LIRA-328 authored metadata controls only: compiler-owned UTF-16 ranges,
// stable symbol identity, and opaque declaration boundaries. Neither executes.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {symbolsOf} from '@mmilad/lira';
import {convert} from '@mmilad/lira/typescript';
import {compileUnit,fingerprint} from '../../tools/bidirectional/compiler.mjs';

const options={target:['ts','json','facts'],sourceMap:true};
const header='// 🚀\r\n';
const only=a=>{assert.equal(a.length,1);return a[0];};
const output=(r,target)=>only(r.files.filter(f=>f.target===target));
const facts=r=>JSON.parse(output(r,'facts').code);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const slice=(s,r)=>s.slice(r.start,r.end);
const sym=(id,kind,name,path,container=null)=>({id:'input:'+id,kind,name,path,container:container===null?null:'input:'+container});
const op=(action,name,at,scope='')=>({action,name,at,scope});
const link=(at,name,binding)=>({at,name,binding,capture:false});
function nodes(root,predicate){
  const found=[];function visit(n){if(predicate(n))found.push(n);ts.forEachChild(n,visit);}visit(root);return found;
}
function checked(source){
  const r=convert({from:'ts',source,sourceTrivia:'preserve'},options);
  assert.equal(r.ok,true,JSON.stringify(r.issues));return r;
}
function oracle(source){
  const n=compileUnit(source);assert.deepEqual(n.syntax,[]);return n;
}
function ensureMapped(r,p,original,generated){
  const out=output(r,'ts'),old=span(original,original.getSourceFile()),fresh=span(generated,generated.getSourceFile());
  assert.deepEqual(r.spans[p],old);assert.equal(slice(original.getSourceFile().text,old),original.getText(original.getSourceFile()));
  const m=only(out.map.filter(e=>e.path===p));
  assert.deepEqual(m,{path:p,...fresh,source:{path:p,...old}});
  assert.equal(slice(out.code,m),generated.getText(generated.getSourceFile()));
  assert.equal(slice(original.getSourceFile().text,m.source),original.getText(original.getSourceFile()));
}
function reopened(r,again){
  const out=output(r,'ts'),doc=output(r,'json');
  const q=convert({from:'json',source:doc.code},options);
  assert.equal(q.ok,true,JSON.stringify(q.issues));
  assert.deepEqual(q.ir,r.ir);assert.deepEqual(symbolsOf(q.ir),symbolsOf(r.ir));
  assert.equal(output(q,'ts').code,out.code);
  assert.deepEqual(output(q,'ts').map,out.map.map(({source,...generated})=>generated));
  assert.ok(output(q,'ts').map.length>0&&output(q,'ts').map.every(e=>!Object.hasOwn(e,'source')));
  // Independently parse the actual emitted text: reopened coordinates are
  // regenerated in this source, not retained as original-source provenance.
  assert.deepEqual(q.spans,again.spans);assert.notDeepEqual(q.spans,r.spans);
  assert.deepEqual(facts(q),facts(again));
  assert.deepEqual(facts(q).spans,q.spans);assert.deepEqual(facts(r).spans,r.spans);
  assert.deepEqual(q.links,again.links);assert.deepEqual(q.issues,again.issues);
  for(const entry of output(q,'ts').map)assert.deepEqual(q.spans[entry.path],{start:entry.start,end:entry.end});
  return q;
}
function namedNode(f,s){
  const owners={parameter:ts.isFunctionDeclaration,constant:ts.isFunctionDeclaration,property:ts.isClassDeclaration};
  const own=s.container===null?f:only(nodes(f,n=>owners[s.kind](n)&&n.name?.text===s.container.slice('input:'.length)));
  if(s.kind==='function'||s.kind==='class'){
    const predicate=s.kind==='function'?ts.isFunctionDeclaration:ts.isClassDeclaration;
    return only(own.statements.filter(n=>predicate(n)&&n.name?.text===s.name));
  }
  if(s.kind==='parameter')return only(own.parameters.filter(n=>ts.isParameter(n)&&ts.isIdentifier(n.name)&&n.name.text===s.name));
  if(s.kind==='property')return only(own.members.filter(n=>ts.isPropertyDeclaration(n)&&ts.isIdentifier(n.name)&&n.name.text===s.name));
  assert.equal(s.kind,'constant');
  // The range describes the whole statement, not its VariableDeclaration.
  return only(own.body.statements.filter(n=>ts.isVariableStatement(n)&&
    n.declarationList.declarations.some(d=>ts.isIdentifier(d.name)&&d.name.text===s.name)));
}
function symbolPhase(source,expected){
  const r=checked(source),out=output(r,'ts'),again=checked(out.code),q=reopened(r,again);
  assert.deepEqual(symbolsOf(r.ir),expected);assert.deepEqual(symbolsOf(again.ir),expected);assert.deepEqual(symbolsOf(q.ir),expected);
  const a=oracle(source),b=oracle(out.code);
  assert.deepEqual(a.diagnostics,[]);assert.deepEqual(b.diagnostics,[]);
  assert.deepEqual(r.issues,[]);assert.deepEqual(again.issues,[]);
  for(const s of expected){
    const original=namedNode(a.file,s),generated=namedNode(b.file,s);
    ensureMapped(r,s.path,original,generated);
    assert.deepEqual(q.spans[s.path],span(generated,b.file));
    assert.deepEqual(only(output(q,'ts').map.filter(e=>e.path===s.path)),{path:s.path,...span(generated,b.file)});
  }
  return {r,q};
}

test('P0 stable symbol identities follow exact compiler ranges after unrelated insertion and JSON reopen',()=>{
  const text='export function area(w: number, h: number): number {\r\n const a = w * h;\r\n return a;\r\n}\r\nclass Box { size: number = 1; }\r\n';
  const before=header+text;
  const edited=header+'function helper(): number { return 2; }\r\n'+text.replace(' const a',' const pad = 0;\r\n const a');
  const old=[
    sym('area','function','area','/body/0'),
    sym('area.w','parameter','w','/body/0/params/0','area'),
    sym('area.h','parameter','h','/body/0/params/1','area'),
    sym('area.a','constant','a','/body/0/body/0','area'),
    sym('Box','class','Box','/body/1'),
    sym('Box.size','property','size','/body/1/members/0','Box'),
  ];
  const newer=[
    sym('helper','function','helper','/body/0'),
    sym('area','function','area','/body/1'),
    sym('area.w','parameter','w','/body/1/params/0','area'),
    sym('area.h','parameter','h','/body/1/params/1','area'),
    sym('area.pad','constant','pad','/body/1/body/0','area'),
    sym('area.a','constant','a','/body/1/body/1','area'),
    sym('Box','class','Box','/body/2'),
    sym('Box.size','property','size','/body/2/members/0','Box'),
  ];
  const a=symbolPhase(before,old),b=symbolPhase(edited,newer);
  for(const s of old){
    const moved=only(symbolsOf(b.r.ir).filter(n=>n.id===s.id));
    assert.deepEqual({...moved,path:s.path},s);assert.notEqual(moved.path,s.path);
    assert.ok(b.r.spans[moved.path].start>a.r.spans[s.path].start);
    assert.ok(b.q.spans[moved.path].start>a.q.spans[s.path].start);
  }
  assert.deepEqual(symbolsOf(b.r.ir).filter(n=>!old.some(o=>o.id===n.id)).map(n=>n.id),['input:helper','input:area.pad']);
});

function opaqueRoots(r){
  const roots=[];function visit(x,p){if(!x||typeof x!=='object')return;if(x.op==='opaque'||x.kind==='opaque')roots.push(p);
    for(const [k,v] of Object.entries(x))visit(v,p+'/'+k);
  }visit(r.ir,'');return roots;
}
function reference(f,name,owner){
  const fn=only(f.statements.filter(n=>ts.isFunctionDeclaration(n)&&n.name?.text===owner));
  return only(nodes(fn.body,n=>ts.isIdentifier(n)&&n.text===name));
}
function diagnostics(r,n,expect){
  assert.deepEqual(n.diagnostics.map(d=>[d.code,d.message,d.text,d.start,d.end]),expect.map(([code,message,token])=>[code,message,token.getText(n.file),token.getStart(n.file),token.end]));
  assert.deepEqual(r.issues.map(i=>[i.origin,i.code,i.severity,i.blocking,i.tsCode,i.message,n.file.text.slice(i.start,i.end),i.start,i.end,i.line,i.column]),n.diagnostics.map(d=>{
    const loc=n.file.getLineAndCharacterOfPosition(d.start);
    return ['typescript','ts-diagnostic','error',false,d.code,d.message,d.text,d.start,d.end,loc.line+1,loc.character+1];
  }));
}
function opaquePhase(source,c){
  const r=checked(source),out=output(r,'ts'),again=checked(out.code),q=reopened(r,again),a=oracle(source),b=oracle(out.code);
  const phases=[[r,a],[again,b],[q,b]];
  for(const [p,n] of phases){
    assert.deepEqual(symbolsOf(p.ir),c.symbols);
    assert.deepEqual(opaqueRoots(p),c.opaque.map((_,i)=>'/body/'+i));
    const f=facts(p);assert.deepEqual(f,{version:2,operations:c.operations,types:c.types,links:c.links,spans:p.spans});
    assert.deepEqual(p.links,c.links);
    for(const [i,text] of c.opaque.entries()){
      const root='/body/'+i,stmt=n.file.statements[i];assert.ok(ts.isVariableStatement(stmt));
      assert.equal(stmt.getText(n.file),text);
      assert.deepEqual(p.ir.body[i],{op:'opaque',language:'ts',syntax:'VariableStatement',text});
      assert.deepEqual(p.spans[root],span(stmt,n.file));
      const child=x=>x.startsWith(root+'/');
      assert.ok(!Object.keys(p.spans).some(child)&&!Object.keys(f.types).some(child));
      assert.ok(!f.operations.some(x=>child(x.at)||child(x.scope))&&!f.links.some(x=>child(x.at)||child(x.binding)));
      assert.ok(!symbolsOf(p.ir).some(s=>s.path===root||child(s.path)));
      assert.ok(!output(p,'ts').map.some(e=>child(e.path)||e.source&&child(e.source.path)));
    }
    for(const l of c.links){
      const token=reference(n.file,l.name,c.owner);
      assert.deepEqual(p.spans[l.at],span(token,n.file));
      if(l.name==='safe'){
        const declared=only(n.file.statements[2].declarationList.declarations);
        assert.equal(n.checker.getSymbolAtLocation(token),n.checker.getSymbolAtLocation(declared.name));
        assert.deepEqual(n.checker.getSymbolAtLocation(token).declarations,[declared]);
      }else if(l.name==='missing')assert.equal(n.checker.getSymbolAtLocation(token),undefined);
      // Opaque classification belongs to Lira, not the TS checker.
    }
    const expected=c.opaque.length===1?[]:[
      [2451,"Cannot redeclare block-scoped variable 'a'.",n.file.statements[0].declarationList.declarations[0].name],
      [2451,"Cannot redeclare block-scoped variable 'a'.",n.file.statements[1].declarationList.declarations[0].name],
      [2304,"Cannot find name 'missing'.",reference(n.file,'missing',c.owner)],
    ];
    diagnostics(p,n,expected);
  }
  assert.deepEqual(fingerprint(a.diagnostics),fingerprint(b.diagnostics));
  if(a.diagnostics.length)assert.notDeepEqual(a.diagnostics.map(d=>d.start),b.diagnostics.map(d=>d.start));
  for(const i of c.opaque.keys()){
    ensureMapped(r,'/body/'+i,a.file.statements[i],b.file.statements[i]);
    assert.deepEqual(only(output(q,'ts').map.filter(e=>e.path==='/body/'+i)),{path:'/body/'+i,...span(b.file.statements[i],b.file)});
  }
  for(const l of c.links){
    const old=reference(a.file,l.name,c.owner),fresh=reference(b.file,l.name,c.owner);
    ensureMapped(r,l.at,old,fresh);
    assert.deepEqual(only(output(q,'ts').map.filter(e=>e.path===l.at)),{path:l.at,...span(fresh,b.file)});
  }
}

test('P0 opaque declaration spans and public facts never invent child binders',()=>{
  const f='/body/1',fv=f+'/body/0/value';
  opaquePhase(header+'let [a,b]=[1,2];\r\nexport function f(){return a+b;}\r\n',{
    owner:'f',opaque:['let [a,b]=[1,2];'],symbols:[sym('f','function','f',f)],
    operations:[op('opaque','ts.VariableStatement','/body/0'),op('function','f',f),op('read','a',fv+'/left',f),op('read','b',fv+'/right',f),op('return','a+b',f+'/body/0',f)],
    types:{},links:[link(fv+'/left','a','opaque'),link(fv+'/right','b','opaque')],
  });
  const read='/body/3',v=read+'/body/0/value';
  opaquePhase(header+'export let a=1;\r\nexport let a=2,b=3;\r\nexport const safe=4;\r\nexport function read(){return a+safe+missing;}\r\n',{
    owner:'read',opaque:['export let a=1;','export let a=2,b=3;'],symbols:[sym('safe','constant','safe','/body/2'),sym('read','function','read',read)],
    operations:[op('opaque','ts.VariableStatement','/body/0'),op('opaque','ts.VariableStatement','/body/1'),op('constant','safe','/body/2'),op('function','read',read),op('read','a',v+'/left/left',read),op('read','safe',v+'/left/right',read),op('read','missing',v+'/right',read),op('return','a+safe+missing',read+'/body/0',read)],
    types:{'/body/2/init':'number'},links:[link(v+'/left/left','a','opaque'),link(v+'/left/right','safe','/body/2'),link(v+'/right','missing','unresolved')],
  });
});
