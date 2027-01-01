// LIRA-331: finite authored ESM local, named, namespace and star export chains.
// Consumer-local references are distinct from project targets; export syntax
// operations are not runtime events. Local export-specifier lexicalLinks,
// namespace-member declaration targets and ambiguity/cycles are not claimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {compareNativeImports,resolveProject} from '@mmilad/lira/typescript';
import {importTypeScript,roundTrip,operations} from '../../tools/bidirectional/index.mjs';
import {compileUnit} from '../../tools/bidirectional/compiler.mjs';

const compiler={module:'NodeNext',moduleResolution:'NodeNext',strict:true,target:'ES2022',verbatimModuleSyntax:true};
const resolution='NodeNext-declarations';
const emitOptions={module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ES2022,strict:true,verbatimModuleSyntax:true};
const positive={
  'dep.mts':'let count=1; function bump(){count++;} interface T {n:number} export {count as current,bump as advance,count as default}; export type {T as Shape};',
  'mid.mts':'export {current as value,advance as bump} from "./dep.mjs"; export {type Shape as Item} from "./dep.mjs";',
  'ns.mts':'export * as ns from "./mid.mjs"; export type * as types from "./mid.mjs";',
  'star.mts':'export * from "./mid.mjs"; export * from "./ns.mjs"; export type * from "./dep.mjs";',
  'app.mts':'import {value,bump,ns} from "./star.mjs"; import type {Item,Shape,types} from "./star.mjs"; export function step(){bump(); return [value,ns.value];} export function typeOnly(a:Item,b:Shape){return [a.n,b.n];}',
};
const erased={
  'types.d.mts':'interface Shape {x:number} export type {Shape as Form};',
  'barrel.mts':'export type {Form as Model} from "./types.mjs";',
  'namespace.mts':'export type * as types from "./barrel.mjs";',
  'star.mts':'export type * from "./barrel.mjs"; export type * from "./namespace.mjs";',
  'app.mts':'import type {Model,types} from "./star.mjs"; export function read(x:Model){return x.x;}',
};
const only=a=>{assert.equal(a.length,1);return a[0];};
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const sf=(file,text)=>ts.createSourceFile(file,text,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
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
function unit(s){
  const u=importTypeScript(s),n=compileUnit(s);
  assert.ok(u.ir);assert.deepEqual(n.syntax,[]);assert.deepEqual(u.diagnostics,n.diagnostics);
  assert.deepEqual(opaquePaths(u.ir),[]);
  return {u,...n};
}
const item=(name,alias,typeOnly=false)=>({name,alias,...(typeOnly?{typeOnly:true}:{})});
const named=(source,items,typeOnly=false)=>({op:'export',...(source?{source}:{}),...(typeOnly?{typeOnly:true}:{}),items});
const namespace=(source,name,typeOnly=false)=>({op:'export',source,style:'namespace',...(typeOnly?{typeOnly:true}:{}),namespace:{name},items:[]});
const star=(source,typeOnly=false)=>({op:'export',source,style:'star',...(typeOnly?{typeOnly:true}:{}),items:[]});
const roots={
  'dep.mts':[[3,named(null,[item('count','current'),item('bump','advance'),item('count','default')])],[4,named(null,[item('T','Shape')],true)]],
  'mid.mts':[[0,named('./dep.mjs',[item('current','value'),item('advance','bump')])],[1,named('./dep.mjs',[item('Shape','Item',true)])]],
  'ns.mts':[[0,namespace('./mid.mjs','ns')],[1,namespace('./mid.mjs','types',true)]],
  'star.mts':[[0,star('./mid.mjs')],[1,star('./ns.mjs')],[2,star('./dep.mjs',true)]],
  'app.mts':[],
};
const erasedRoots={
  'types.d.mts':[[1,named(null,[item('Shape','Form')],true)]],
  'barrel.mts':[[0,named('./types.mjs',[item('Form','Model')],true)]],
  'namespace.mts':[[0,namespace('./barrel.mjs','types',true)]],
  'star.mts':[[0,star('./barrel.mjs',true)],[1,star('./namespace.mjs',true)]],
  'app.mts':[],
};
function exportShape({u,file},expected){
  const statements=file.statements.filter(ts.isExportDeclaration);
  assert.equal(statements.length,expected.length);
  assert.deepEqual(u.ir.body.flatMap((n,i)=>n.op==='export'?[i]:[]),expected.map(([i])=>i));
  for(const [i,want] of expected){
    const p='/body/'+i,n=file.statements[i];
    assert.ok(ts.isExportDeclaration(n));assert.deepEqual(u.ir.body[i],want);
    assert.deepEqual(u.spans[p],span(n,file));
    assert.equal(n.isTypeOnly,!!want.typeOnly);
    if(want.source){
      assert.ok(ts.isStringLiteral(n.moduleSpecifier));assert.equal(n.moduleSpecifier.text,want.source);
      assert.equal(n.moduleSpecifier.getText(file),JSON.stringify(want.source));
    }else assert.equal(n.moduleSpecifier,undefined);
    if(want.style==='star')assert.equal(n.exportClause,undefined);
    else if(want.style==='namespace'){
      assert.ok(ts.isNamespaceExport(n.exportClause));
      assert.equal(n.exportClause.name.text,want.namespace.name);
      assert.deepEqual(u.spans[p+'/namespace'],span(n.exportClause,file));
    }else{
      assert.ok(ts.isNamedExports(n.exportClause));
      const items=n.exportClause.elements;
      assert.equal(items.length,want.items.length);
      for(const [j,w] of want.items.entries()){
        const e=items[j];assert.ok(ts.isExportSpecifier(e));assert.equal(e.propertyName?.text,w.name);
        assert.equal(e.name.text,w.alias);assert.equal(e.isTypeOnly,!!w.typeOnly);
        assert.deepEqual(u.spans[p+'/items/'+j],span(e,file));
      }
    }
  }
  // Exactly one syntax event per export statement, including type-only forms,
  // not a read, write, call, or runtime claim about their aliased names.
  const expEvents=expected.map(([i,n])=>({action:'export',name:n.source??n.items.map(x=>x.name).join(', '),at:'/body/'+i,scope:''}));
  const facts=operations(u.ir);
  assert.deepEqual(facts.filter(o=>o.action==='export'),expEvents);
  assert.deepEqual(facts.filter(o=>expected.some(([i])=>o.at==='/body/'+i||o.at.startsWith('/body/'+i+'/'))),expEvents);
}
function localExports({u,file,checker}){
  const count=file.statements[0].declarationList.declarations[0],bump=file.statements[1],type=file.statements[2];
  const items=[...file.statements[3].exportClause.elements,...file.statements[4].exportClause.elements];
  for(const [i,want] of [count,bump,count,type].entries()){
    const s=checker.getExportSpecifierLocalTargetSymbol(items[i]);
    assert.ok(s);assert.equal(only(s.declarations),want);assert.equal(checker.getSymbolAtLocation(want.name),s);
  }
  // Compiler knows these targets, but they are NOT Lira export-item lexical
  // links. Do not equate the compiler-only observations with that missing axis.
  assert.ok(!u.links.some(l=>l.at.startsWith('/body/3/')||l.at.startsWith('/body/4/')));
}
const appRefs=[
  ['/body/2/body/0/callee','bump','/body/0/items/1',null],
  ['/body/2/body/1/value/elements/0','value','/body/0/items/0',null],
  ['/body/2/body/1/value/elements/1','ns','/body/0/items/2','value'],
];
function appIdentity({u,file,checker}){
  for(const [p,name,target,property] of appRefs){
    const n=only(nodes(file,n=>(property===null?ts.isIdentifier(n):ts.isPropertyAccessExpression(n))&&
      n.getStart(file)===u.spans[p].start&&n.end===u.spans[p].end));
    const token=property===null?n:n.expression;
    assert.ok(ts.isIdentifier(token));assert.equal(token.text,name);
    if(property!==null){assert.equal(n.name.text,property);assert.deepEqual(at(u.ir,p),{kind:'member',parts:[name,property]});}
    else assert.deepEqual(at(u.ir,p),{kind:'ref',name});
    const sym=checker.getSymbolAtLocation(token),decl=only(sym.declarations);
    assert.ok(ts.isImportSpecifier(decl));assert.equal(decl.getSourceFile(),file);
    assert.equal(checker.getSymbolAtLocation(decl.name),sym);
    assert.deepEqual(u.spans[target],span(decl,file));
  }
  assert.deepEqual(u.links.filter(l=>l.at.startsWith('/body/2/')),appRefs.map(([p,name,target])=>({at:p,name,binding:target,capture:false})));
  const facts=operations(u.ir).filter(o=>o.scope==='/body/2'&&['read','call','write'].includes(o.action));
  assert.deepEqual(facts,[
    {action:'read',name:'bump',at:appRefs[0][0],scope:'/body/2'},
    {action:'call',name:'bump',at:'/body/2/body/0',scope:'/body/2'},
    {action:'read',name:'value',at:appRefs[1][0],scope:'/body/2'},
    {action:'read',name:'ns.value',at:appRefs[2][0],scope:'/body/2'},
  ]);
}
function evidence(files){
  const r=compareNativeImports({files,entry:'app.mts',compiler,resolution});
  assert.equal(r.status,'measured');assert.deepEqual(r.issues,[]);
  assert.deepEqual(r.virtual,resolveProject({files,entry:'app.mts',resolution}));
  for(const e of r.edges){
    const f=sf(e.from,files[e.from]);
    const n=only(f.statements.filter(n=>n.getStart(f)===e.start&&n.end===e.end));
    assert.ok(ts.isImportDeclaration(n)||ts.isExportDeclaration(n));assert.equal(n.moduleSpecifier.text,e.specifier);
    assert.equal(n.moduleSpecifier.getText(f),JSON.stringify(e.specifier));
    assert.equal(e.typeOnly,ts.isExportDeclaration(n)?n.isTypeOnly:!!n.importClause?.isTypeOnly);
  }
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
  const n=only(nodes(f,n=>(ts.isImportSpecifier(n)||ts.isExportSpecifier(n)||ts.isNamespaceExport(n))&&n.name.text===name));
  return span(n,f);
}
function terminal(r,files,{from,name,imported,typeOnly,file,index,relation,local,to,origin=false,declarationOnly=false}){
  const b=binding(r,from,name),f=sf(file,files[file]),stmt=f.statements[index];
  const decl=relation==='contains'?only(stmt.declarationList.declarations):stmt;
  assert.equal(decl.name.text,local);
  const native={file,...span(decl,f)},p='/body/'+index;
  assert.deepEqual([b.at,b.imported,b.typeOnly,b.status,b.relation,b.native.state,b.native.declarations,b.matched],
    [bindingSpan(files,from,name),imported,typeOnly,'verified',relation,'resolved',[native],native]);
  assert.deepEqual(b.native.diagnostics,[]);
  const v={state:'linked',to,declaration:{file,path:p,...span(stmt,f)},...(origin?{origin:{file,declaration:p,name:local}}:{}),...(declarationOnly?{declarationOnly:true}:{})};
  assert.deepEqual(b.virtual,v);
  assert.deepEqual(only(r.virtual.modules.filter(m=>m.file===file)).spans[p],span(stmt,f));
}
function moduleTarget(r,files,{from,name,typeOnly,module,to,origin}){
  const b=binding(r,from,name),remote=from!=='app.mts';
  assert.deepEqual([b.at,b.binding,b.imported,b.typeOnly,b.status,b.relation,b.native.state,b.native.module,b.native.declarations],
    [bindingSpan(files,from,name),remote?'namespace-reexport':'import',remote?null:name,typeOnly,'verified','module','resolved',module,[]]);
  assert.deepEqual(b.native.diagnostics,[]);
  assert.deepEqual(b.virtual,remote?{state:'namespace-export',module}:{state:'linked',to,origin,module});
  assert.equal(b.matched,undefined);
}
function clean(r,edges,bindings){
  assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);
  assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);
  assert.deepEqual(r.virtual.issues,[]);
  assert.deepEqual(r.counts.edges,{verified:edges,mismatch:0,missing:0,unverified:0});
  assert.deepEqual(r.counts.bindings,{verified:bindings,mismatch:0,missing:0,unverified:0});
  assert.equal(r.edges.length,edges);assert.equal(r.bindings.length,bindings);
  assert.ok(r.edges.every(e=>e.status==='verified'&&e.native.file===e.virtual.to));
}
function positiveTargets(files,r){
  clean(r,9,11);
  const names=[['value','current',false,0,'contains','count'],['bump','advance',false,1,'exact','bump'],['Item','Shape',true,2,'exact','T']];
  for(const [name,imported,typeOnly,index,relation,local] of names){
    terminal(r,files,{from:'mid.mts',name,imported,typeOnly,file:'dep.mts',index,relation,local,to:'dep.mts'});
    terminal(r,files,{from:'app.mts',name,imported:name,typeOnly,file:'dep.mts',index,relation,local,to:'star.mts',origin:true});
  }
  terminal(r,files,{from:'app.mts',name:'Shape',imported:'Shape',typeOnly:true,file:'dep.mts',index:2,relation:'exact',local:'T',to:'star.mts',origin:true});
  for(const [name,typeOnly,index] of [['ns',false,0],['types',true,1]]){
    moduleTarget(r,files,{from:'ns.mts',name,typeOnly,module:'mid.mts'});
    moduleTarget(r,files,{from:'app.mts',name,typeOnly,module:'mid.mts',to:'star.mts',origin:{file:'ns.mts',declaration:'/body/'+index,name}});
  }
  const link=(name,at,declaration,origin,via,extras={})=>({from:'app.mts',name,at,to:'star.mts',binding:'export',imported:name,declaration,origin,via,...extras});
  const hop=(file,path)=>({file,path}),origin=(file,declaration,name)=>({file,declaration,name});
  assert.deepEqual(r.virtual.links,[
    link('value','/body/0/items/0','/body/0',origin('dep.mts','/body/0','count'),[hop('star.mts','/body/0'),hop('mid.mts','/body/0/items/0')]),
    link('bump','/body/0/items/1','/body/0',origin('dep.mts','/body/1','bump'),[hop('star.mts','/body/0'),hop('mid.mts','/body/0/items/1')]),
    link('ns','/body/0/items/2','/body/1',origin('ns.mts','/body/0','ns'),[hop('star.mts','/body/1')],{namespaceModule:'mid.mts'}),
    link('Item','/body/1/items/0','/body/0',origin('dep.mts','/body/2','T'),[hop('star.mts','/body/0'),hop('mid.mts','/body/1/items/0')],{lane:'type',meaning:'type'}),
    link('Shape','/body/1/items/1','/body/2',origin('dep.mts','/body/2','T'),[hop('star.mts','/body/2')],{lane:'type',meaning:'type'}),
    link('types','/body/1/items/2','/body/1',origin('ns.mts','/body/1','types'),[hop('star.mts','/body/1')],{lane:'type',meaning:'any',namespaceModule:'mid.mts'}),
    {from:'mid.mts',at:'/body/0/items/0',name:'value',to:'dep.mts',binding:'reexport',imported:'current',declaration:'/body/0'},
    {from:'mid.mts',at:'/body/0/items/1',name:'bump',to:'dep.mts',binding:'reexport',imported:'advance',declaration:'/body/1'},
    {from:'mid.mts',at:'/body/1/items/0',name:'Item',to:'dep.mts',binding:'reexport',imported:'Shape',declaration:'/body/2',lane:'type',meaning:'type'},
  ]);
}
function diagnosticFor(files,file,code,predicate){
  const f=sf(file,files[file]),n=only(nodes(f,predicate));
  return [file,code,n.getText(f),n.getStart(f),n.end];
}
const diagnosticShape=d=>[d.file,d.code,d.text,d.start,d.end];
function missingIntermediate(files,app){
  const map=Object.fromEntries(Object.entries(files).filter(([f])=>f!=='mid.mts')),r=evidence(map);
  const missing=r.edges.filter(e=>e.status==='missing');
  assert.deepEqual(missing.map(e=>[e.from,e.specifier,e.native.status,e.virtual.to]),[
    ['ns.mts','./mid.mjs','missing',null],['ns.mts','./mid.mjs','missing',null],['star.mts','./mid.mjs','missing',null],
  ]);
  assert.equal(r.counts.edges.missing,3);
  const diagnostics=['value','bump','Item'].map(name=>diagnosticFor(map,'app.mts',2305,n=>ts.isIdentifier(n)&&ts.isImportSpecifier(n.parent)&&n.text===name));
  for(const file of ['ns.mts','star.mts']){
    const f=sf(file,map[file]);
    for(const n of f.statements.filter(n=>n.moduleSpecifier?.text==='./mid.mjs')){
      const m=n.moduleSpecifier;diagnostics.push([file,2307,m.getText(f),m.getStart(f),m.end]);
    }
  }
  assert.deepEqual(r.diagnostics.map(diagnosticShape),diagnostics);
  const appBindings=r.bindings.filter(b=>b.from==='app.mts');
  assert.equal(appBindings.length,6);
  assert.deepEqual(appBindings.map(b=>[b.name,b.status,b.reason,b.virtual.state]),['value','bump','ns','Item','Shape','types'].map(name=>[name,'unverified','virtual-unresolved-hop','unresolved']));
  const shape=binding(r,'app.mts','Shape');
  assert.equal(shape.native.state,'resolved');assert.equal(shape.native.declarations.length,1);
  assert.ok(r.bindings.every(b=>b.virtual.declaration===undefined&&b.virtual.origin===undefined&&b.matched===undefined));
  assert.deepEqual(r.virtual.links,[]);
  assert.deepEqual(only(r.virtual.modules.filter(m=>m.file==='app.mts')).links,app.u.links);
}
function wrongLane(files,appSource){
  const map={...files,'app.mts':appSource},r=evidence(map),f=sf('app.mts',appSource);
  const importName=f.statements[0].importClause.namedBindings.elements[0].name,ref=f.statements[1].body.statements[0].expression;
  assert.equal(importName.text,'types');assert.equal(ref.text,'types');
  assert.deepEqual(r.diagnostics.map(diagnosticShape),[ [1485,importName],[1362,ref] ].map(([code,n])=>['app.mts',code,n.getText(f),n.getStart(f),n.end]));
  const b=binding(r,'app.mts','types');assert.equal(b.native.state,'resolved');
  assert.deepEqual([b.status,b.reason,b.virtual.state,b.virtual.declaration,b.virtual.module,b.matched],['unverified','virtual-type-as-value','type-as-value',undefined,undefined,undefined]);
  assert.ok(!r.virtual.links.some(l=>l.from==='app.mts'));
}
function emit(s,f){
  const out=ts.transpileModule(s,{fileName:f,compilerOptions:emitOptions,reportDiagnostics:true});
  assert.deepEqual(out.diagnostics,[]);
  const parsed=sf(f.replace(/\.mts$/,'.mjs'),out.outputText);
  assert.deepEqual(parsed.parseDiagnostics,[]);
  return {text:out.outputText,parsed};
}
function runtimeExports(f){return f.statements.filter(ts.isExportDeclaration).map(n=>[
  n.moduleSpecifier?.text??null,
  n.exportClause===undefined?'star':ts.isNamespaceExport(n.exportClause)?['namespace',n.exportClause.name.text]:n.exportClause.elements.map(e=>[e.propertyName?.text??e.name.text,e.name.text]),
]);}
function withTemp(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lira-p0-reexports-'));try{return fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
function run(dir,runner){
  const proc=spawnSync(process.execPath,['--input-type=module','-e',runner],{cwd:dir,encoding:'utf8',timeout:15000});
  assert.equal(proc.error,undefined);assert.equal(proc.status,0,proc.stderr);assert.equal(proc.stderr,'');
  return JSON.parse(proc.stdout);
}
function executePositive(files){withTemp(dir=>{
  assert.deepEqual(Object.keys(files).sort(),Object.keys(positive).sort());
  const emitted=Object.fromEntries(Object.entries(files).map(([f,s])=>[f,emit(s,f)]));
  for(const [f,o] of Object.entries(emitted))fs.writeFileSync(path.join(dir,f.replace(/\.mts$/,'.mjs')),o.text);
  assert.deepEqual(runtimeExports(emitted['dep.mts'].parsed),[[null,[['count','current'],['bump','advance'],['count','default']]]]);
  // Per-item-only export retains an empty runtime export FROM dep under
  // verbatimModuleSyntax; unlike whole-type declarations, it is not erased.
  assert.deepEqual(runtimeExports(emitted['mid.mts'].parsed),[['./dep.mjs',[['current','value'],['advance','bump']]],['./dep.mjs',[]]]);
  assert.deepEqual(runtimeExports(emitted['ns.mts'].parsed),[['./mid.mjs',['namespace','ns']]]);
  assert.deepEqual(runtimeExports(emitted['star.mts'].parsed),[['./mid.mjs','star'],['./ns.mjs','star']]);
  assert.equal(emitted['app.mts'].parsed.statements.filter(ts.isImportDeclaration).length,1);
  const url=f=>JSON.stringify(pathToFileURL(path.join(dir,f+'.mjs')).href);
  const runner=`const a=await import(${url('app')}),s=await import(${url('star')}),n=await import(${url('ns')}),d=await import(${url('dep')});
    console.log(JSON.stringify([a.step(),a.step(),a.typeOnly({n:4},{n:8}),Object.keys(s),Object.keys(n),Object.keys(d),d.current]));`;
  assert.deepEqual(run(dir,runner),[[2,2],[3,3],[4,8],['bump','ns','value'],['ns'],['advance','current','default'],3]);
});}
function executeErased(files){withTemp(dir=>{
  assert.deepEqual(Object.keys(files).sort(),Object.keys(erased).sort());
  for(const f of ['barrel.mts','namespace.mts','star.mts']){
    const out=emit(files[f],f);
    assert.deepEqual(runtimeExports(out.parsed),[[null,[]]]);
    assert.ok(out.parsed.statements.every(n=>!ts.isImportDeclaration(n)&&!n.moduleSpecifier));
  }
  const app=emit(files['app.mts'],'app.mts');
  assert.ok(app.parsed.statements.every(n=>!ts.isImportDeclaration(n)&&!n.moduleSpecifier));
  // Deliberately provide NO physical intermediates or declaration provider.
  const f=path.join(dir,'app.mjs');fs.writeFileSync(f,app.text);
  assert.deepEqual(fs.readdirSync(dir),['app.mjs']);
  assert.equal(run(dir,`const a=await import(${JSON.stringify(pathToFileURL(f).href)});console.log(JSON.stringify(a.read({x:7})));`),7);
});}

test('P0 authored re-export chains preserve exact export AST, local consumer identity, syntax facts and conservative project targets',()=>{
  const wrong={'app.mts':'import {types} from "./star.mjs"; export function read(){return types;}'};
  const generatedWrong=reprint(wrong);
  for(const [map,wrongMap] of [[positive,wrong],[reprint(positive),generatedWrong]]){
    const units=Object.fromEntries(Object.entries(map).map(([f,s])=>[f,unit(s)]));
    for(const [f,x] of Object.entries(units))exportShape(x,roots[f]);
    localExports(units['dep.mts']);appIdentity(units['app.mts']);
    positiveTargets(map,evidence(map));
    missingIntermediate(map,units['app.mts']);
    wrongLane(map,wrongMap['app.mts']);
  }
});

test('P0 authored re-export chains preserve live ESM aliases and erase whole-type dependencies without loading them',()=>{
  for(const map of [positive,reprint(positive)])executePositive(map);
  for(const map of [erased,reprint(erased)]){
    for(const [f,s] of Object.entries(map))exportShape(unit(s),erasedRoots[f]);
    const r=evidence(map);clean(r,5,4);
    assert.ok(r.edges.every(e=>e.typeOnly));assert.deepEqual(r.virtual.reachable,['app.mts']);
    terminal(r,map,{from:'app.mts',name:'Model',imported:'Model',typeOnly:true,file:'types.d.mts',index:0,relation:'exact',local:'Shape',to:'star.mts',origin:true,declarationOnly:true});
    terminal(r,map,{from:'barrel.mts',name:'Model',imported:'Form',typeOnly:true,file:'types.d.mts',index:0,relation:'exact',local:'Shape',to:'types.d.mts',declarationOnly:true});
    moduleTarget(r,map,{from:'app.mts',name:'types',typeOnly:true,module:'barrel.mts',to:'star.mts',origin:{file:'namespace.mts',declaration:'/body/0',name:'types'}});
    moduleTarget(r,map,{from:'namespace.mts',name:'types',typeOnly:true,module:'barrel.mts'});
    assert.deepEqual(r.virtual.links.map(l=>[l.from,l.name,l.lane,l.origin??null,l.namespaceModule??null]),[
      ['app.mts','Model','type',{file:'types.d.mts',declaration:'/body/0',name:'Shape'},null],
      ['app.mts','types','type',{file:'namespace.mts',declaration:'/body/0',name:'types'},'barrel.mts'],
      ['barrel.mts','Model','type',null,null],
    ]);
    executeErased(map);
  }
});
