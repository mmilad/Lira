// LIRA-332: authored module cycles and star ambiguity. Syntax-local bindings
// and facts are not proof of a remote terminal or runtime behavior. Nothing
// in these maps is executed, including the resolved positive controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {compareNativeImports,resolveProject} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';

const compiler={module:'NodeNext',moduleResolution:'NodeNext',strict:true,target:'ES2022',verbatimModuleSyntax:true};
const resolution='NodeNext-declarations';
const mixed={
  'a.mts':'export {b} from "./b.mjs"; export function a(){return 1;}',
  'b.mts':'export * from "./a.mjs"; export function b(){return 2;}',
  'app.mts':'import {a,b} from "./b.mjs"; export function read(){return [a(),b()];}',
};
const pure={
  'a.mts':'export {x} from "./b.mjs";',
  'b.mts':'export {x} from "./a.mjs";',
  'app.mts':'import {x} from "./a.mjs"; export function read(){return x();}',
};
const typeCycle={
  'a.d.mts':'export type * from "./b.mjs"; export interface A {a:number}',
  'b.d.mts':'export type * from "./a.mjs"; export interface B {b:number}',
  'app.mts':'import type {A,B} from "./b.mjs"; export function read(a:A,b:B){return a.a;}',
};
const distinct={
  'x.mts':'export function f(){return 1;}',
  'y.mts':'export function f(){return 2;}',
  'l.mts':'export * from "./x.mjs";',
  'r.mts':'export * from "./y.mjs";',
  'top.mts':'export * from "./l.mjs"; export * from "./r.mjs";',
  'app.mts':'import {f} from "./top.mjs"; export function read(){return f();}',
};
const { 'y.mts': _other, ...sameBase }=distinct;
const same={...sameBase,'r.mts':'export * from "./x.mjs";'};

const only=a=>{assert.equal(a.length,1);return a[0];};
const sf=(f,s)=>ts.createSourceFile(f,s,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function raw(n,f){const c=[];ts.forEachChild(n,x=>{c.push(raw(x,f));});return c.length?[n.kind,c]:[n.kind,n.getText(f)];}
function nodes(n,predicate){const out=[];function visit(x){if(predicate(x))out.push(x);ts.forEachChild(x,visit);}visit(n);return out;}
function opaquePaths(ir){
  const paths=[];function visit(x,p){if(!x||typeof x!=='object')return;if(x.op==='opaque'||x.kind==='opaque')paths.push(p);
    for(const [k,v] of Object.entries(x))visit(v,p+'/'+k);
  }visit(ir,'');return paths;
}
function reprint(files){return Object.fromEntries(Object.entries(files).map(([f,s])=>{
  const t=roundTrip(s);assert.equal(t.ok,true,f+': '+JSON.stringify(t.errors));assert.ok(t.code);
  const a=sf(f,s),b=sf(f,t.code);
  assert.deepEqual(a.parseDiagnostics,[]);assert.deepEqual(b.parseDiagnostics,[]);
  // Actual recursive compiler child kinds and leaf spellings, not normalized IR.
  assert.deepEqual(raw(a,a),raw(b,b),f+' raw AST changed');
  assert.deepEqual(t.before.ir,t.after.ir);assert.deepEqual(t.before.links,t.after.links);
  return [f,t.code];
}));}
const items=(...names)=>names.map(name=>({name,alias:null}));
const named=(source,...names)=>({op:'export',source,items:items(...names)});
const star=(source,typeOnly=false)=>({op:'export',source,style:'star',...(typeOnly?{typeOnly:true}:{}),items:[]});
const imports=(source,names,typeOnly=false)=>({op:'import',source,style:'named',...(typeOnly?{typeOnly:true}:{}),items:items(...names)});
const literal=value=>({kind:'literal',type:'number',value});
const ref=name=>({kind:'ref',name});
const call=name=>({kind:'call',callee:ref(name),args:[]});
const list=(...elements)=>({kind:'list',elements});
const member=(...parts)=>({kind:'member',parts});
const fn=(name,value,params=[],returns=null)=>({op:'define',kind:'function',name,modifiers:{export:true},params,...(returns!==undefined?{returns}:{}),body:[{op:'return',value}]});
const iface=(name,prop)=>({op:'define',kind:'interface',name,modifiers:{export:true},extends:null,implements:[],members:[{op:'define',kind:'property',name:prop,modifiers:{},type:'number'}]});
const mixedBodies={
  'a.mts':[named('./b.mjs','b'),fn('a',literal(1))],
  'b.mts':[star('./a.mjs'),fn('b',literal(2))],
  'app.mts':[imports('./b.mjs',['a','b']),fn('read',list(call('a'),call('b')))],
};
const pureBodies={
  'a.mts':[named('./b.mjs','x')],
  'b.mts':[named('./a.mjs','x')],
  'app.mts':[imports('./a.mjs',['x']),fn('read',call('x'))],
};
const typeBodies={
  'a.d.mts':[star('./b.mjs',true),iface('A','a')],
  'b.d.mts':[star('./a.mjs',true),iface('B','b')],
  'app.mts':[imports('./b.mjs',['A','B'],true),fn('read',member('a','a'),[{name:'a',type:'A'},{name:'b',type:'B'}],null)],
};
const distinctBodies={
  'x.mts':[fn('f',literal(1))],
  'y.mts':[fn('f',literal(2))],
  'l.mts':[star('./x.mjs')],
  'r.mts':[star('./y.mjs')],
  'top.mts':[star('./l.mjs'),star('./r.mjs')],
  'app.mts':[imports('./top.mjs',['f']),fn('read',call('f'))],
};
const {'y.mts':_otherBody,...sameBodiesBase}=distinctBodies;
const sameBodies={...sameBodiesBase,'r.mts':[star('./x.mjs')]};

const fact=(action,name,at,scope='')=>({action,name,at,scope});
function expression(x,n,w,p){
  const {u,file}=x;assert.deepEqual(u.spans[p],span(n,file));
  switch(w.kind){
    case 'literal':assert.ok(ts.isNumericLiteral(n));assert.equal(n.text,String(w.value));break;
    case 'ref':assert.ok(ts.isIdentifier(n));assert.equal(n.text,w.name);break;
    case 'call':assert.ok(ts.isCallExpression(n));assert.equal(n.arguments.length,0);expression(x,n.expression,w.callee,p+'/callee');break;
    case 'list':assert.ok(ts.isArrayLiteralExpression(n));assert.equal(n.elements.length,w.elements.length);
      w.elements.forEach((v,i)=>expression(x,n.elements[i],v,p+'/elements/'+i));break;
    case 'member':assert.ok(ts.isPropertyAccessExpression(n));assert.ok(ts.isIdentifier(n.expression));
      assert.deepEqual([n.expression.text,n.name.text],w.parts);break;
    default:assert.fail('unexpected authored expression '+w.kind);
  }
}
function expressionFacts(w,p,scope){
  if(w.kind==='literal')return [];
  if(w.kind==='member')return [fact('read',w.parts.join('.'),p,scope)];
  if(w.kind==='call')return [fact('read',w.callee.name,p+'/callee',scope),fact('call',w.callee.name,p,scope)];
  if(w.kind==='list')return w.elements.flatMap((e,i)=>expressionFacts(e,p+'/elements/'+i,scope));
  return assert.fail('unexpected authored facts expression '+w.kind);
}
function display(w){
  if(w.kind==='literal')return String(w.value);
  if(w.kind==='member')return w.parts.join('.');
  if(w.kind==='call')return w.callee.name+'()';
  if(w.kind==='list')return '['+w.elements.map(display).join(', ')+']';
  return assert.fail('unexpected authored return expression '+w.kind);
}
function verifyRoot(x,n,w,p){
  const {u,file}=x;assert.deepEqual(u.spans[p],span(n,file));
  if(w.op==='import'||w.op==='export'){
    const isImport=w.op==='import';
    assert.ok(isImport?ts.isImportDeclaration(n):ts.isExportDeclaration(n));
    assert.ok(ts.isStringLiteral(n.moduleSpecifier));assert.equal(n.moduleSpecifier.text,w.source);
    assert.equal(n.moduleSpecifier.getText(file),JSON.stringify(w.source));
    assert.equal(isImport?!!n.importClause?.isTypeOnly:n.isTypeOnly,!!w.typeOnly);
    if(w.style==='star')assert.equal(n.exportClause,undefined);
    else{
      const clause=isImport?n.importClause.namedBindings:n.exportClause;
      assert.ok(isImport?ts.isNamedImports(clause):ts.isNamedExports(clause));
      assert.equal(clause.elements.length,w.items.length);
      w.items.forEach((v,i)=>{
        const e=clause.elements[i];assert.ok(isImport?ts.isImportSpecifier(e):ts.isExportSpecifier(e));
        assert.equal(e.name.text,v.name);assert.equal(e.propertyName,undefined);assert.equal(e.isTypeOnly,false);
        assert.deepEqual(u.spans[p+'/items/'+i],span(e,file));
      });
    }
    // One module-scope syntax event, never an invented reference or call.
    return [fact(w.op,w.source,p)];
  }
  assert.equal(w.op,'define');assert.equal(n.name.text,w.name);
  assert.ok(n.modifiers.some(m=>m.kind===ts.SyntaxKind.ExportKeyword));
  if(w.kind==='interface'){
    assert.ok(ts.isInterfaceDeclaration(n));assert.equal(n.members.length,1);
    const m=n.members[0],v=w.members[0];assert.ok(ts.isPropertySignature(m));
    assert.equal(m.name.text,v.name);assert.equal(m.type.kind,ts.SyntaxKind.NumberKeyword);
    assert.deepEqual(u.spans[p+'/members/0'],span(m,file));
    return [fact('interface',w.name,p),fact('property',v.name,p+'/members/0')];
  }
  assert.equal(w.kind,'function');assert.ok(ts.isFunctionDeclaration(n));assert.equal(n.parameters.length,w.params.length);
  w.params.forEach((v,i)=>{
    const d=n.parameters[i];assert.equal(d.name.text,v.name);assert.equal(d.type.getText(file),v.type);
    assert.deepEqual(u.spans[p+'/params/'+i],span(d,file));
  });
  assert.equal(n.body.statements.length,1);
  const ret=n.body.statements[0],v=w.body[0].value,b=p+'/body/0';
  assert.ok(ts.isReturnStatement(ret));assert.deepEqual(u.spans[b],span(ret,file));expression(x,ret.expression,v,b+'/value');
  return [fact('function',w.name,p),...expressionFacts(v,b+'/value',p),fact('return',display(v),b,p)];
}
function unit(s,body){
  const u=importTypeScript(s),n=compileUnit(s);
  assert.ok(u.ir);assert.deepEqual(n.syntax,[]);assert.deepEqual(u.diagnostics,n.diagnostics);
  assert.deepEqual(opaquePaths(u.ir),[]);assert.deepEqual(u.ir.body,body);
  assert.equal(n.file.statements.length,body.length);
  const x={u,...n},facts=body.flatMap((w,i)=>verifyRoot(x,n.file.statements[i],w,'/body/'+i));
  // Exact event inventory, including root scopes and no export-clause
  // reads/calls/writes. Calls here are just syntax and not remote targets.
  assert.deepEqual(operations(u.ir),facts);
  return x;
}
function localIdentity({u,file,checker},refs){
  for(const [p,name,binding,declKind,property] of refs){
    const n=only(nodes(file,n=>(property?ts.isPropertyAccessExpression(n):ts.isIdentifier(n))&&
      n.getStart(file)===u.spans[p].start&&n.end===u.spans[p].end));
    const token=property?n.expression:n;assert.ok(ts.isIdentifier(token));assert.equal(token.text,name);
    if(property){assert.equal(n.name.text,property);assert.deepEqual(at(u.ir,p),member(name,property));}
    else assert.deepEqual(at(u.ir,p),ref(name));
    const sym=checker.getSymbolAtLocation(token),decl=only(sym.declarations);
    assert.equal(decl.kind,declKind);assert.equal(decl.getSourceFile(),file);
    assert.equal(checker.getSymbolAtLocation(decl.name),sym);
    assert.deepEqual(u.spans[binding],span(decl,file));
  }
  assert.deepEqual(u.links,refs.map(([p,name,binding])=>({at:p,name,binding,capture:false})));
}
const importRef=(name,p,index)=>[p,name,'/body/0/items/'+index,ts.SyntaxKind.ImportSpecifier];
function verifyUnits(map,bodies,refs){
  assert.deepEqual(Object.keys(map).sort(),Object.keys(bodies).sort());
  const units=Object.fromEntries(Object.entries(map).map(([f,s])=>[f,unit(s,bodies[f])]));
  localIdentity(units['app.mts'],refs);
  for(const [f,x]of Object.entries(units))if(f!=='app.mts')assert.deepEqual(x.u.links,[]);
  return units;
}

const count=(verified,unverified=0)=>({verified,mismatch:0,missing:0,unverified});
const edge=(from,root,to,typeOnly=false)=>[from,root,to,typeOnly];
function evidence(files,units,wantEdges,verified,unverified=0){
  const r=compareNativeImports({files,entry:'app.mts',compiler,resolution});
  assert.equal(r.status,'measured');assert.deepEqual(r.issues,[]);
  assert.deepEqual(r.virtual,resolveProject({files,entry:'app.mts',resolution}));
  assert.deepEqual(r.omissions,[]);assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);
  assert.deepEqual(r.counts.edges,count(wantEdges.length));assert.deepEqual(r.counts.bindings,count(verified,unverified));
  assert.equal(r.edges.length,wantEdges.length);assert.equal(r.bindings.length,verified+unverified);
  // Every syntactic edge is verified, even if a binding is not. Check actual
  // compiler source range and target independently of the virtual graph.
  const sorted=a=>a.slice().sort((x,y)=>x[0].localeCompare(y[0])||x[1]-y[1]);
  const actual=r.edges.map(e=>{
    const f=sf(e.from,files[e.from]),n=only(f.statements.filter(n=>n.getStart(f)===e.start&&n.end===e.end));
    const i=f.statements.indexOf(n);assert.ok(ts.isImportDeclaration(n)||ts.isExportDeclaration(n));
    assert.equal(n.moduleSpecifier.text,e.specifier);assert.equal(n.moduleSpecifier.getText(f),JSON.stringify(e.specifier));
    assert.equal(e.typeOnly,ts.isExportDeclaration(n)?n.isTypeOnly:!!n.importClause?.isTypeOnly);
    assert.deepEqual([e.status,e.reason,e.native.status,e.native.file,e.virtual.status,e.virtual.path,e.virtual.declarationOnly],
      ['verified',null,'resolved',e.virtual.to,'resolved','/body/'+i,e.virtual.to.endsWith('.d.mts')?true:undefined]);
    return [e.from,i,e.native.file,e.typeOnly];
  });
  assert.deepEqual(sorted(actual),sorted(wantEdges));
  for(const m of r.virtual.modules)assert.deepEqual([m.ir.body,m.links,m.spans],[units[m.file].u.ir.body,units[m.file].u.links,units[m.file].u.spans]);
  for(const d of r.diagnostics){
    assert.equal(files[d.file].slice(d.start,d.end),d.text);
    const loc=sf(d.file,files[d.file]).getLineAndCharacterOfPosition(d.start);
    assert.deepEqual([d.line,d.column],[loc.line+1,loc.character+1]);
  }
  return r;
}
const binding=(r,from,name)=>only(r.bindings.filter(b=>b.from===from&&b.name===name));
function bindingSpan(files,from,name){
  const f=sf(from,files[from]);
  return span(only(nodes(f,n=>(ts.isImportSpecifier(n)||ts.isExportSpecifier(n))&&n.name.text===name)),f);
}
const origin=(file,declaration,name)=>({file,declaration,name});
const hop=(file,path)=>({file,path});
function terminal(r,files,{from,name,file,index,to,forwarded=false,typeOnly=false}){
  const b=binding(r,from,name),f=sf(file,files[file]),n=f.statements[index],p='/body/'+index;
  assert.equal(n.name.text,name);
  const target={file,...span(n,f)};
  assert.deepEqual([b.at,b.imported,b.typeOnly,b.status,b.reason,b.relation,b.native.state,b.native.declarations,b.matched],
    [bindingSpan(files,from,name),name,typeOnly,'verified',null,'exact','resolved',[target],target]);
  assert.deepEqual(b.native.diagnostics,[]);
  assert.deepEqual(b.virtual,{state:'linked',to,...(forwarded?{origin:origin(file,p,name)}:{}),
    declaration:{file,path:p,...span(n,f)},...(typeOnly?{declarationOnly:true}:{})});
  assert.deepEqual(only(r.virtual.modules.filter(m=>m.file===file)).spans[p],span(n,f));
}
function unresolved(r,files,from,name,state,reason,nativeState,declarations){
  const b=binding(r,from,name);
  assert.deepEqual([b.at,b.imported,b.typeOnly,b.status,b.reason,b.native.state,b.native.declarations,b.virtual,b.matched,b.relation],
    [bindingSpan(files,from,name),name,false,'unverified',reason,nativeState,declarations,{state,issue:'import-unverified'},undefined,undefined]);
}
const diag=(file,code,n,f)=>[file,code,n.getText(f),n.getStart(f),n.end];
const diagnostics=r=>r.diagnostics.map(d=>[d.file,d.code,d.text,d.start,d.end]);
const cycleIssues=r=>r.virtual.issues.filter(i=>i.code==='import-cycle').map(i=>[i.file,i.cycle,i.blocking]);
const unverifiedIssues=r=>r.virtual.issues.filter(i=>i.code==='import-unverified').map(i=>[i.file,i.path,i.to,i.reason??null,i.blocking]);
const viaLink=(name,at,to,declaration,extra={})=>({from:'app.mts',name,at,to,binding:'export',imported:name,declaration,...extra});

test('P0 authored cyclic exports preserve exact structure and local consumer facts without inventing terminal identities',()=>{
  const mixedRefs=[importRef('a','/body/1/body/0/value/elements/0/callee',0),importRef('b','/body/1/body/0/value/elements/1/callee',1)];
  for(const map of [mixed,reprint(mixed)]){
    const units=verifyUnits(map,mixedBodies,mixedRefs);
    const r=evidence(map,units,[edge('a.mts',0,'b.mts'),edge('b.mts',0,'a.mts'),edge('app.mts',0,'b.mts')],3);
    assert.deepEqual(r.diagnostics,[]);
    terminal(r,map,{from:'a.mts',name:'b',file:'b.mts',index:1,to:'b.mts'});
    terminal(r,map,{from:'app.mts',name:'a',file:'a.mts',index:1,to:'b.mts',forwarded:true});
    terminal(r,map,{from:'app.mts',name:'b',file:'b.mts',index:1,to:'b.mts'});
    assert.deepEqual(r.virtual.links,[
      {from:'a.mts',at:'/body/0/items/0',name:'b',to:'b.mts',binding:'reexport',imported:'b',declaration:'/body/1'},
      viaLink('a','/body/0/items/0','b.mts','/body/0',{origin:origin('a.mts','/body/1','a'),via:[hop('b.mts','/body/0')]}),
      viaLink('b','/body/0/items/1','b.mts','/body/1'),
    ]);
    assert.deepEqual(cycleIssues(r),[['a.mts',['a.mts','b.mts'],false]]);
    assert.deepEqual(unverifiedIssues(r),[]);assert.equal(r.virtual.issues.length,1);
    assert.deepEqual(r.virtual.reachable,['a.mts','app.mts','b.mts']);
  }
  for(const map of [pure,reprint(pure)]){
    const units=verifyUnits(map,pureBodies,[importRef('x','/body/1/body/0/value/callee',0)]);
    const r=evidence(map,units,[edge('a.mts',0,'b.mts'),edge('b.mts',0,'a.mts'),edge('app.mts',0,'a.mts')],0,3);
    const f=sf('a.mts',map['a.mts']);assert.deepEqual(diagnostics(r),[diag('a.mts',2303,f.statements[0].exportClause.elements[0].name,f)]);
    for(const from of ['a.mts','app.mts','b.mts'])unresolved(r,map,from,'x','cycle','virtual-cycle','alias-unresolved',[]);
    // The local ImportSpecifier link and syntax call remain genuine, but no
    // remote declaration, origin, matched target or project link is invented.
    assert.deepEqual(r.virtual.links,[]);
    assert.deepEqual(cycleIssues(r),[['a.mts',['a.mts','b.mts'],false]]);
    assert.deepEqual(unverifiedIssues(r),[
      ['a.mts','/body/0/items/0','b.mts','cycle',false],['app.mts','/body/0/items/0','a.mts','cycle',false],['b.mts','/body/0/items/0','a.mts','cycle',false],
    ]);
    assert.equal(r.virtual.issues.length,4);assert.deepEqual(r.virtual.reachable,['a.mts','app.mts','b.mts']);
  }
  for(const map of [typeCycle,reprint(typeCycle)]){
    const units=verifyUnits(map,typeBodies,[['/body/1/body/0/value','a','/body/1/params/0',ts.SyntaxKind.Parameter,'a']]);
    const r=evidence(map,units,[edge('a.d.mts',0,'b.d.mts',true),edge('b.d.mts',0,'a.d.mts',true),edge('app.mts',0,'b.d.mts',true)],2);
    assert.deepEqual(r.diagnostics,[]);
    terminal(r,map,{from:'app.mts',name:'A',file:'a.d.mts',index:1,to:'b.d.mts',forwarded:true,typeOnly:true});
    terminal(r,map,{from:'app.mts',name:'B',file:'b.d.mts',index:1,to:'b.d.mts',typeOnly:true});
    const lane={lane:'type',meaning:'type',declarationOnly:true};
    assert.deepEqual(r.virtual.links,[
      viaLink('A','/body/0/items/0','b.d.mts','/body/0',{...lane,origin:origin('a.d.mts','/body/1','A'),via:[hop('b.d.mts','/body/0')]}),
      viaLink('B','/body/0/items/1','b.d.mts','/body/1',lane),
    ]);
    // Type-only declaration reachability is not a runtime SCC. The only
    // local consumer link/fact claimed here is the real parameter a read.
    assert.deepEqual(r.virtual.issues,[]);assert.deepEqual(r.virtual.reachable,['app.mts']);
  }
});

test('P0 authored ambiguous star diamonds preserve raw compiler AST and structured clauses without a guessed unique target',()=>{
  const refs=[importRef('f','/body/1/body/0/value/callee',0)];
  for(const [map,bodies,ambiguous] of [[distinct,distinctBodies,true],[reprint(distinct),distinctBodies,true],[same,sameBodies,false],[reprint(same),sameBodies,false]]){
    const units=verifyUnits(map,bodies,refs);
    const r=evidence(map,units,[
      edge('app.mts',0,'top.mts'),edge('l.mts',0,'x.mts'),edge('r.mts',0,ambiguous?'y.mts':'x.mts'),edge('top.mts',0,'l.mts'),edge('top.mts',1,'r.mts'),
    ],ambiguous?0:1,ambiguous?1:0);
    if(ambiguous){
      const f=sf('top.mts',map['top.mts']),provider=sf('x.mts',map['x.mts']);
      assert.deepEqual(diagnostics(r),[diag('top.mts',2308,f.statements[1],f)]);
      // TypeScript recovers x's declaration, but the distinct y route makes
      // the target ambiguous. Recovery cannot establish a virtual terminal.
      unresolved(r,map,'app.mts','f','ambiguous','virtual-ambiguous','resolved',[{file:'x.mts',...span(provider.statements[0],provider)}]);
      assert.deepEqual(r.virtual.links,[]);
      assert.deepEqual(unverifiedIssues(r),[['app.mts','/body/0/items/0','top.mts',null,false]]);
      assert.equal(r.virtual.issues.length,1);assert.deepEqual(r.virtual.reachable,['app.mts','l.mts','r.mts','top.mts','x.mts','y.mts']);
    }else{
      // Both star routes now converge on x, so a single verified terminal is
      // legal. No accidental blanket rejection of same-origin diamonds.
      assert.deepEqual(r.diagnostics,[]);
      terminal(r,map,{from:'app.mts',name:'f',file:'x.mts',index:0,to:'top.mts',forwarded:true});
      assert.deepEqual(r.virtual.links,[
        viaLink('f','/body/0/items/0','top.mts','/body/0',{origin:origin('x.mts','/body/0','f'),via:[hop('top.mts','/body/0'),hop('l.mts','/body/0')]}),
      ]);
      assert.deepEqual(r.virtual.issues,[]);assert.deepEqual(r.virtual.reachable,['app.mts','l.mts','r.mts','top.mts','x.mts']);
    }
  }
});
