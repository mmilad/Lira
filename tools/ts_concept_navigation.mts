// @ts-nocheck
// Read-only concept -> existing file / syntactic named-test navigation.
// Discovery and declarations are not runtime registrations, passes, evidence
// receipts or independent review. This tool cannot run a test.
import {readFileSync,readdirSync,lstatSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {readVariantRegistry,validateVariantRegistry} from './ts_variant_evidence.mts';
import {manifest} from './ts_feature_receipts.mjs';
import {assertScripts} from './verification-gate-policy.mts';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const PILOT_FILE='test/api/authored-oracle-proof.test.mjs';
const PILOTS=Object.freeze([
  {variantId:'TS.callable.optional-rest-default',test:'authored optional default destructuring and rest preserve ordered effects, terminal spans and abrupt null input',axes:['structuredIr','sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics'],scope:'Authored optional omission, ordered destructuring/default side effects, rest arguments, abrupt null input. No all-form or portable claim.'},
  {variantId:'TS.callable.typed-this',test:'authored typed this erases from runtime arguments and lexical arrow retains actual receiver with explicit opaque parameter',axes:['sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics'],scope:'Typed this is explicitly opaque; compiler and runtime erasure/capture, negative arrow TS2730; no structured typed-this or all-form claim.'},
  {variantId:'TS.callable.arrow-block-lexical',test:'authored block arrow in instance method retains live receiver, captured parameter and implicit arguments without an invented declaration',axes:['structuredIr','sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics'],scope:'Authored instance-method block arrow, live/detached receiver and actual declaration-less arguments. No all-context or portable claim.'},
]);
const inside=(base,file)=>{const r=relative(base,file);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
// Mirrors the fixed existing npm scripts, without shell expansion/execution.
function selectedBy(path){
  for(const name of ['api','bidirectional','review','browser'])if(new RegExp('^test/'+name+'/[^/]+\\.test\\.m[jt]s$').test(path))return name==='bidirectional'?'npm-test:test:source':'npm-test:test:'+name;
  if(path==='test/package.test.mjs'||path==='test/package.test.mts')return 'separate:test:package';
  const base=/^test\/(outputs|soundness|keywords|playground)\.test\.m[jt]s$/.exec(path)?.[1];
  return base?'npm-test:test:'+base:null;
}
export function inspectTestSource(source){
  if(ts.version!=='5.9.3')throw Error('Navigation requires pinned TypeScript 5.9.3');
  const ast=ts.createSourceFile('navigation.ts',source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TS);
  if(ast.parseDiagnostics.length)throw Error('Unparseable test source');
  const names=new Set();
  for(const n of ast.statements)if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text==='node:test'){
    const c=n.importClause;if(c?.name)names.add(c.name.text);
    if(c?.namedBindings&&ts.isNamedImports(c.namedBindings))for(const e of c.namedBindings.elements)if(['test','it'].includes((e.propertyName??e.name).text))names.add(e.name.text);
  }
  const literals=[];let dynamicSites=0;
  // Direct top-level calls and syntactic branch/loop calls only. Do not
  // inspect callbacks/function bodies, infer aliases, or evaluate templates.
  function visit(n,context){
    if(ts.isExpressionStatement(n)&&ts.isCallExpression(n.expression)&&ts.isIdentifier(n.expression.expression)&&names.has(n.expression.expression.text)){
      const arg=n.expression.arguments[0];
      if(arg&&(ts.isStringLiteral(arg)||ts.isNoSubstitutionTemplateLiteral(arg)))literals.push({name:arg.text,line:ast.getLineAndCharacterOfPosition(arg.getStart(ast)).line+1,registration:context});
      else dynamicSites++;
      return;
    }
    if(ts.isSourceFile(n)||ts.isBlock(n)){for(const statement of n.statements)visit(statement,context);return;}
    if(ts.isIfStatement(n)){visit(n.thenStatement,'conditional');if(n.elseStatement)visit(n.elseStatement,'conditional');return;}
    if(ts.isForStatement(n)||ts.isForOfStatement(n)||ts.isForInStatement(n)||ts.isWhileStatement(n)||ts.isDoStatement(n))visit(n.statement,'loop');
  }
  visit(ast,'top-level');return {literalTests:literals,dynamicSites};
}
function testFiles(root){
  const base=realpathSync(root),testRoot=resolve(base,'test'),rows=[];
  function walk(dir){
    if(!inside(base,dir)||!lstatSync(dir).isDirectory()||lstatSync(dir).isSymbolicLink()||realpathSync(dir)!==dir)throw Error('Unsafe test discovery directory');
    for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
      const path=resolve(dir,entry.name);
      if(entry.isSymbolicLink())throw Error('Linked test discovery entry refused');
      if(entry.isDirectory())walk(path);
      else if(entry.name.endsWith('.test.mjs')||entry.name.endsWith('.test.mts')){
        const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>2*1024*1024||!inside(base,path)||realpathSync(path)!==path)throw Error('Unsafe test discovery file');
        const rel=relative(base,path).split(sep).join('/');
        rows.push({path:rel,selectedBy:selectedBy(rel),...inspectTestSource(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)))});
      }
    }
  }
  walk(testRoot);return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function buildConceptNavigation(input,{root=ROOT}={}){
  const errors=validateVariantRegistry(input,{root});if(errors.length)throw Error(errors.join('\n'));
  assertScripts(JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).scripts);
  const files=testFiles(root),byPath=new Map(files.map(f=>[f.path,f]));
  const {matrix,concepts,profile,p0,registry}=input;
  const caseOwners=new Map(profile.families.flatMap(f=>f.cases.map(id=>[id,f.concept])));
  const groups=new Map(concepts.concepts.map(c=>[c.id,{id:c.id,family:profile.families.find(f=>f.concept===c.id).family,cases:profile.families.find(f=>f.concept===c.id).cases,ownerFiles:c.currentOwners,ownerTestPaths:c.currentOwners.filter(p=>byPath.has(p)),declaredTests:[]}]));
  const conceptVariants=new Map(profile.variants.map(v=>[v.id,v])),p0Cases=new Map(p0.cases.flatMap(c=>c.variants.map(v=>[v.id,c.id])));
  const add=(caseIds,row)=>{
    if(!Array.isArray(caseIds)||!caseIds.length||!caseIds.every(id=>caseOwners.has(id))||typeof row.test!=='string'||!row.test.length||!Array.isArray(row.axes)||!row.axes.every(a=>typeof a==='string'))throw Error('Invalid navigation declaration');
    const file=byPath.get(row.path);if(!file)throw Error('Declared test path is not a discovered test: '+row.path);
    const candidates=file.literalTests.filter(t=>t.name===row.test);
    const out={...row,caseIds,selectedBy:file.selectedBy,literalCandidates:candidates,assessment:'unassessed'};
    for(const id of new Set(caseIds.map(id=>caseOwners.get(id))))groups.get(id).declaredTests.push(out);
  };
  let matrixDeclarations=0;
  for(const c of matrix.cases)for(const e of c.evidence){
    add([c.id],{id:'matrix:'+c.id+':'+matrixDeclarations++,kind:'matrix-declaration',path:e.fixture,test:e.test,axes:e.axes});
  }
  for(const m of manifest)add([m.caseId],{id:'legacy:'+m.caseId,kind:'legacy-fixed-selector',path:m.fixture,test:m.test,axes:m.axes});
  for(const m of registry.mappings){
    const ids=m.catalog==='p0'?[p0Cases.get(m.variantId)]:conceptVariants.get(m.variantId)?.cases;
    add(ids,{id:'registry:'+m.id,kind:'registry-partial-mapping',variantId:m.variantId,path:m.fixture.path,test:m.test,axes:[m.axis],scope:m.limitations});
  }
  for(const probe of PILOTS){
    const v=conceptVariants.get(probe.variantId);
    if(!v||!probe.axes.every(a=>v.axes.includes(a)))throw Error('Pilot mapping outside catalog');
    add(v.cases,{id:'pilot:'+probe.variantId,kind:'authored-pilot-declaration',path:PILOT_FILE,...probe});
  }
  return {
    kind:'concept_test_navigation',version:concepts.version,profile:profile.profile,
    discovery:'Current filesystem paths and syntactic literal call candidates under fixed npm patterns; no execution or actual registration claim.',
    concepts:[...groups.values()],files,
    counts:{concepts:groups.size,cases:caseOwners.size,p0Variants:p0Cases.size,conceptVariants:conceptVariants.size,matrixDeclarations,legacySelectors:manifest.length,registryMappings:registry.mappings.length,pilotDeclarations:PILOTS.length,discoveredFiles:files.length,npmTestFiles:files.filter(f=>f.selectedBy?.startsWith('npm-test:')).length,separatePackageFiles:files.filter(f=>f.selectedBy==='separate:test:package').length,unselectedFiles:files.filter(f=>f.selectedBy===null).length},
    independentlyAttested:0,caseEvidenceReady:false,releaseReady:null,
  };
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}){
  try{
    if(!(args.length===1&&args[0]==='list'||args.length===2&&args[0]==='concept'))throw Error('Usage: node tools/ts_concept_navigation.mts list | concept <existing concept ID>');
    const report=buildConceptNavigation(readVariantRegistry(root),{root});
    if(args[0]==='list'){out(JSON.stringify(report,null,2));return 0;}
    const concept=report.concepts.find(c=>c.id===args[1]);if(!concept)throw Error('Unknown concept ID');
    const paths=new Set([...concept.ownerTestPaths,...concept.declaredTests.map(t=>t.path)]);
    out(JSON.stringify({...report,concepts:[concept],files:report.files.filter(f=>paths.has(f.path))},null,2));return 0;
  }catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();
