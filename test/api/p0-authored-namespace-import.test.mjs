// LIRA-326: authored namespace receiver, alias identity, raw AST and live ESM.
// Only the two positive authored files execute. The typed-this annotation is
// retained opaque Parameter text, erased by TypeScript; no structural credit.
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

const compiler={module:'NodeNext',moduleResolution:'NodeNext',strict:true,target:'ES2022'};
const resolution='NodeNext-declarations';
const emitOptions={module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ES2022,strict:true,verbatimModuleSyntax:true};
const only=a=>{assert.equal(a.length,1);return a[0];};
const span=(n,f)=>({start:n.getStart(f),end:n.end});
const sf=(file,text)=>ts.createSourceFile(file,text,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
const at=(r,p)=>p.split('/').slice(1).reduce((v,k)=>v?.[k],r);
function raw(n,f){const c=[];ts.forEachChild(n,x=>{c.push(raw(x,f));});return c.length?[n.kind,c]:[n.kind,n.getText(f)];}
function nodes(n,predicate){const out=[];function visit(x){if(predicate(x))out.push(x);ts.forEachChild(x,visit);}visit(n);return out;}
function reprint(files){return Object.fromEntries(Object.entries(files).map(([f,s])=>{
  const t=roundTrip(s);assert.equal(t.ok,true,JSON.stringify(t.errors));assert.ok(t.code);
  const a=sf(f,s),b=sf(f,t.code);
  assert.deepEqual(a.parseDiagnostics,[]);assert.deepEqual(b.parseDiagnostics,[]);
  assert.deepEqual(raw(a,a),raw(b,b),f+' raw AST changed');
  assert.deepEqual(t.before.ir,t.after.ir);assert.deepEqual(t.before.links,t.after.links);
  return [f,t.code];
}));}
function unit(s){
  const u=importTypeScript(s),n=compileUnit(s);
  assert.ok(u.ir);assert.deepEqual(n.syntax,[]);assert.deepEqual(u.diagnostics,n.diagnostics);
  return {u,...n};
}
function bind(x,p,name,target,kind,property=null){
  const {u,file,checker}=x;
  const node=only(nodes(file,n=>(property===null?ts.isIdentifier(n):ts.isPropertyAccessExpression(n))&&
    n.getStart(file)===u.spans[p].start&&n.end===u.spans[p].end));
  const token=property===null?node:node.expression;
  assert.ok(ts.isIdentifier(token));assert.equal(token.text,name);
  if(property!==null){assert.equal(node.name.text,property);assert.deepEqual(at(u.ir,p),{kind:'member',parts:[name,property]});}
  const symbol=checker.getSymbolAtLocation(token),decl=only(symbol.declarations);
  assert.equal(decl.kind,kind);assert.equal(decl.getSourceFile(),file);
  assert.equal(checker.getSymbolAtLocation(decl.name),symbol);
  assert.deepEqual(u.spans[target],span(decl,file));
  assert.deepEqual(only(u.links.filter(l=>l.at===p)),{at:p,name,binding:target,capture:false});
}
function event(u,action,name,p,scope){
  assert.deepEqual(only(operations(u.ir).filter(o=>o.at===p&&o.action===action)),{action,name,at:p,scope});
}
function appIdentity(s){
  const x=unit(s),{u,file}=x;
  const namespace=file.statements[0].importClause.namedBindings;
  assert.ok(ts.isNamespaceImport(namespace));
  assert.deepEqual(u.spans['/body/0'],span(namespace,file));
  assert.equal(namespace.getText(file),'* as ns');
  assert.deepEqual(u.ir.body[0],{op:'import',source:'./dep.mjs',style:'namespace',alias:'ns'});
  assert.deepEqual(u.diagnostics.map(d=>[d.code,d.text]),[[2792,'"./dep.mjs"'],[2792,'"./dep.mjs"']]);
  const b='/body/2',v=b+'/body/1/value/elements',shadow='/body/3';
  const bindings=[
    [b+'/body/0/callee','local','/body/1/items/0',ts.SyntaxKind.ImportSpecifier,null],
    [v+'/0/callee','ns','/body/0',ts.SyntaxKind.NamespaceImport,'read'],
    [v+'/1','current','/body/1/items/1',ts.SyntaxKind.ImportSpecifier,null],
    [v+'/2','ns','/body/0',ts.SyntaxKind.NamespaceImport,'loaded'],
    [v+'/3','firstLoad','/body/1/items/2',ts.SyntaxKind.ImportSpecifier,null],
    [v+'/4','ns','/body/0',ts.SyntaxKind.NamespaceImport,'loads'],
    [shadow+'/body/0/value','ns',shadow+'/params/0',ts.SyntaxKind.Parameter,'count'],
  ];
  for(const [p,name,target,kind,property] of bindings)bind(x,p,name,target,kind,property);
  assert.deepEqual(u.links,bindings.map(([p,name,target])=>({at:p,name,binding:target,capture:false})));
  for(const [p,name,,,property] of bindings)event(u,'read',property===null?name:name+'.'+property,p,p.startsWith(shadow)?shadow:b);
  event(u,'call','local',b+'/body/0',b);event(u,'call','ns.read',v+'/0',b);
  return x;
}
function opaquePaths(ir){
  const paths=[];function visit(x,p){if(!x||typeof x!=='object')return;if(x.op==='opaque'||x.kind==='opaque')paths.push(p);
    for(const [k,v] of Object.entries(x))visit(v,p+'/'+k);
  }visit(ir,'');return paths;
}
function evidence(files){
  const r=compareNativeImports({files,entry:'app.mts',compiler,resolution});
  assert.equal(r.status,'measured',JSON.stringify(r.issues));assert.deepEqual(r.issues,[]);
  assert.deepEqual(r.virtual,resolveProject({files,entry:'app.mts',resolution}));
  const f=sf('app.mts',files['app.mts']);
  for(const e of r.edges){const n=only(f.statements.filter(s=>ts.isImportDeclaration(s)&&s.getStart(f)===e.start&&s.end===e.end));assert.equal(n.moduleSpecifier.text,e.specifier);}
  return r;
}
function namespaceTarget(r,files){
  const n=only(r.bindings.filter(b=>b.name==='ns')),f=sf('app.mts',files['app.mts']),ns=f.statements[0].importClause.namedBindings;
  assert.deepEqual(n.at,span(ns.name,f));assert.equal(ns.name.getText(f),'ns');
  assert.deepEqual([n.status,n.relation,n.binding,n.imported,n.native.state,n.native.module,n.native.declarations,n.virtual.state,n.virtual.to,n.virtual.module],
    ['verified','module','namespace',null,'resolved','dep.mts',[],'linked','dep.mts','dep.mts']);
  assert.equal(n.virtual.declaration,undefined);assert.equal(n.matched,undefined);
  assert.deepEqual(only(r.virtual.links.filter(l=>l.binding==='namespace')),{from:'app.mts',at:'/body/0',name:'ns',to:'dep.mts',binding:'namespace'});
}
function namedTarget(r,files,local,name,p,relation){
  const a=sf('app.mts',files['app.mts']),item=only(a.statements[1].importClause.namedBindings.elements.filter(x=>x.name.text===local));
  const b=only(r.bindings.filter(x=>x.name===local)),d=sf('dep.mts',files['dep.mts']);
  const stmt=only(d.statements.filter(n=>n.name?.text===name||(ts.isVariableStatement(n)&&n.declarationList.declarations.some(x=>x.name.text===name))));
  const decl=ts.isVariableStatement(stmt)?only(stmt.declarationList.declarations.filter(x=>x.name.text===name)):stmt;
  const native={file:'dep.mts',...span(decl,d)};
  assert.deepEqual([b.at,b.imported,b.status,b.relation,b.native.state,b.native.declarations,b.matched],
    [span(item,a),name,'verified',relation,'resolved',[native],native]);
  assert.deepEqual(b.virtual.declaration,{file:'dep.mts',path:p,...span(stmt,d)});
  const provider=only(r.virtual.modules.filter(m=>m.file==='dep.mts'));
  assert.deepEqual(provider.spans[p],span(stmt,d));
}
function executePositive(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lira-p0-namespace-'));
  try{
    assert.deepEqual(Object.keys(files).sort(),['app.mts','dep.mts']);
    for(const [f,s] of Object.entries(files)){
      const out=ts.transpileModule(s,{fileName:f,compilerOptions:emitOptions,reportDiagnostics:true});
      assert.deepEqual(out.diagnostics,[]);
      fs.writeFileSync(path.join(dir,f.replace(/\.mts$/,'.mjs')),out.outputText);
      if(f==='dep.mts'){
        const emitted=sf('dep.mjs',out.outputText),read=only(emitted.statements.filter(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='read'));
        assert.equal(read.parameters.length,0);
      }
    }
    const url=pathToFileURL(path.join(dir,'app.mjs')).href;
    const run=spawnSync(process.execPath,['--input-type=module','-e',`const m=await import(${JSON.stringify(url)});console.log(JSON.stringify([m.step(),m.step(),m.shadow({count:9})]));`],{cwd:dir,encoding:'utf8',timeout:15000});
    assert.equal(run.error,undefined);assert.equal(run.status,0,run.stderr);assert.equal(run.stderr,'');
    assert.deepEqual(JSON.parse(run.stdout),[[1,1,1,1,1],[2,2,1,1,1],9]);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('P0 authored namespace import preserves local receiver identity, facts, raw AST and live ESM runtime',()=>{
  const files={
    'dep.mts':'export let loads=0; function load(){loads++; return loads;} export const loaded=load(); export let count=0; export function bump(){count++;} interface Receiver {count:number} export function read(this:Receiver):number{return this.count;}',
    'app.mts':'import * as ns from "./dep.mjs"; import {bump as local,count as current,loaded as firstLoad} from "./dep.mjs"; export function step(){local(); return [ns.read(),current,ns.loaded,firstLoad,ns.loads];} export function shadow(ns:{count:number}){return ns.count;}',
  };
  for(const map of [files,reprint(files)]){
    const app=appIdentity(map['app.mts']),dep=unit(map['dep.mts']);
    assert.deepEqual(opaquePaths(app.u.ir),[]);assert.deepEqual(opaquePaths(dep.u.ir),['/body/6/params/0']);
    assert.deepEqual(at(dep.u.ir,'/body/6/params/0'),{kind:'opaque',language:'ts',syntax:'Parameter',text:'this:Receiver'});
    assert.deepEqual(dep.diagnostics,[]);
    const r=evidence(map);assert.deepEqual(r.diagnostics,[]);assert.deepEqual(r.omissions,[]);
    assert.deepEqual(r.nativeOnly,[]);assert.deepEqual(r.virtualOnly,[]);
    assert.equal(r.edges.length,2);assert.ok(r.edges.every(e=>e.status==='verified'&&e.native.file==='dep.mts'&&e.virtual.to==='dep.mts'));
    assert.equal(r.bindings.length,4);namespaceTarget(r,map);
    namedTarget(r,map,'local','bump','/body/4','exact');
    namedTarget(r,map,'current','count','/body/3','contains');
    namedTarget(r,map,'firstLoad','loaded','/body/2','contains');
    assert.equal(r.virtual.links.length,4);
    executePositive(map);

    // Missing provider: local import symbols survive, but the project has no
    // resolved terminal. This and the missing-member case never execute.
    const missing=evidence({'app.mts':map['app.mts']});
    const f=sf('app.mts',map['app.mts']),imports=f.statements.filter(ts.isImportDeclaration);
    assert.deepEqual(missing.diagnostics.map(d=>[d.file,d.code,d.text,d.start,d.end]),imports.map(n=>['app.mts',2307,n.moduleSpecifier.getText(f),n.moduleSpecifier.getStart(f),n.moduleSpecifier.end]));
    assert.equal(missing.edges.length,2);assert.ok(missing.edges.every(e=>e.status==='missing'&&e.native.status==='missing'&&e.virtual.to===null));
    assert.deepEqual(missing.omissions,imports.map(n=>({from:'app.mts',specifier:'./dep.mjs',...span(n,f),diagnostics:[2307]})));
    assert.equal(missing.bindings.length,4);assert.ok(missing.bindings.every(b=>b.status==='missing'&&b.native.declarations.length===0&&b.virtual.declaration===undefined&&b.matched===undefined));
    assert.deepEqual(missing.virtual.links,[]);
    assert.deepEqual(only(missing.virtual.modules.filter(m=>m.file==='app.mts')).links,app.u.links);
  }
  const unknown={'app.mts':'import * as ns from "./dep.mjs";export function f(){return ns.unknown;}','dep.mts':'export const x=1;'};
  for(const map of [unknown,reprint(unknown)]){
    const r=evidence(map);namespaceTarget(r,map);
    const f=sf('app.mts',map['app.mts']),prop=only(nodes(f,ts.isPropertyAccessExpression));
    assert.deepEqual(r.diagnostics.map(d=>[d.file,d.code,d.text,d.start,d.end]),[['app.mts',2339,'unknown',prop.name.getStart(f),prop.name.end]]);
    assert.equal(r.bindings.length,1);assert.equal(r.virtual.links.length,1);assert.deepEqual(r.omissions,[]);
    const x=unit(map['app.mts']);bind(x,'/body/1/body/0/value','ns','/body/0',ts.SyntaxKind.NamespaceImport,'unknown');
    assert.deepEqual(x.u.links,[{at:'/body/1/body/0/value',name:'ns',binding:'/body/0',capture:false}]);
  }
});
