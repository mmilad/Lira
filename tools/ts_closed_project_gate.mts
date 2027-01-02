// @ts-nocheck
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { roundTrip, compareNativeImports } from '../api/typescript.mts';
import { importTypeScript } from './bidirectional/import.mts';
import { measureProject } from './ts_project_gate.mjs';
import { closedProjects, negativeProjects } from '../test/fixtures/typescript-closed-projects.mjs';

// Native evidence is run on the literal explicit map, independently of
// measureProject's virtual graph identity and canonical diagnostics verdict.
const identity = report => {
  if(report.status!=='measured') return null;
  return {
    files:report.files,compiler:report.compiler,
    edges:report.edges.map(e=>[e.from,e.specifier,e.kind,e.typeOnly,e.native.status,e.native.file??null,e.virtual.status,e.virtual.to??null,e.status,e.reason]),
    bindings:report.bindings.map(b=>[b.from,b.name,b.imported,b.typeOnly,b.native.state,b.native.declarations.map(d=>d.file),b.native.module??null,b.virtual.state,b.virtual.declaration?.file??null,b.virtual.declaration?.path??null,b.virtual.module??null,b.status,b.reason,b.relation??null]),
    nativeOnly:report.nativeOnly.map(b=>[b.from,b.name,b.native.state,b.native.declarations.map(d=>d.file),b.native.module??null,b.status,b.reason]),
    virtualOnly:report.virtualOnly,
    counts:report.counts,
  };
};
function evidence(report) {
  if(report.status!=='measured') return {status:report.status,issues:report.issues};
  return {status:report.status,files:report.files,compiler:report.compiler,counts:report.counts,edges:report.edges,bindings:report.bindings,nativeOnly:report.nativeOnly,virtualOnly:report.virtualOnly,omissions:report.omissions,diagnostics:report.diagnostics};
}
function closed(report) {
  return report.status==='measured' && report.omissions.length===0 && report.edges.every(e=>e.native.status==='resolved');
}
export function measureClosedFixture(fixture) {
  const { 'package.json': metadata, ...files }=fixture.files;
  // The legacy gate synthesizes root package metadata. This fixture profile
  // deliberately uses exactly the equivalent package type and compiler flags.
  const packageType=JSON.parse(metadata).type;
  if(metadata!==JSON.stringify({type:packageType})) throw Error('Fixture package metadata is not the supported profile');
  if(fixture.compiler.module!=='NodeNext'||fixture.compiler.moduleResolution!=='NodeNext'||fixture.compiler.target!=='ES2022'||fixture.compiler.strict!==true) throw Error('Unsupported authored compiler profile');
  const gate=measureProject(files,{compiler:{packageType,verbatimModuleSyntax:fixture.compiler.verbatimModuleSyntax}});
  const nativeOriginal=compareNativeImports({files:fixture.files,compiler:fixture.compiler});
  const output={'package.json':metadata};
  const rootCounts={modeled:0,opaque:0,refusedFiles:0};
  const fileRoots=[]; let refused=false;
  for(const name of Object.keys(files).sort()){
    const source=files[name], read=importTypeScript(source), trip=roundTrip(source);
    if(!read.ir || !trip.ok || typeof trip.code!=='string'){
      refused=true;rootCounts.refusedFiles++;fileRoots.push({file:name,modeled:0,opaque:0,refused:true,errors:trip.errors??read.errors});continue;
    }
    const opaque=read.ir.body.filter(n=>n.op==='opaque').length, modeled=read.ir.body.length-opaque;
    rootCounts.opaque+=opaque;rootCounts.modeled+=modeled;
    fileRoots.push({file:name,modeled,opaque,refused:false});output[name]=trip.code;
  }
  const nativeReprint=refused?null:compareNativeImports({files:output,compiler:fixture.compiler});
  const originalId=identity(nativeOriginal), reprintId=nativeReprint?identity(nativeReprint):null;
  return {
    id:fixture.id, kind:fixture.kind, expectedClosed:fixture.expectedClosed,expectedValid:fixture.expectedValid,
    compiler:fixture.compiler, metadataFiles:['package.json'], sourceFiles:Object.keys(files).sort(),
    files:gate.files, coverage:{files:gate.coverage.files,rootCounts,fileRoots,keywordNodeCounts:gate.coverage.categories,topOpaque:gate.coverage.topOpaque},
    diagnostics:gate.diagnostics,graphRoundTrip:gate.graphRoundTrip,virtualGraph:gate.graph.lira,
    nativeClosure:{original:closed(nativeOriginal),reprint:nativeReprint?closed(nativeReprint):null},
    nativeEvidence:{original:evidence(nativeOriginal),reprint:nativeReprint?evidence(nativeReprint):null,identityEqual:originalId!==null&&reprintId!==null&&JSON.stringify(originalId)===JSON.stringify(reprintId)},
  };
}
export function measureClosedProjects(){return {profile:'TS-Native-1 / authored closed maps only',limitations:['No real external project or runtime execution.','Positive closure means the native compiler finds every imported module; virtual links and opacity are assessed separately.','Declaration-only imports may resolve natively but remain unresolved in the virtual graph.','Top-level IR root counts are distinct from nested keyword-node counts; modeled roots may contain opaque children.'],positive:closedProjects.map(measureClosedFixture),negative:negativeProjects.map(measureClosedFixture)};}
export function closedProjectFailures(report){
  const failures=[];
  for(const p of [...report.positive,...report.negative]){
    const check=(ok,message)=>{if(!ok)failures.push(p.id+': '+message);};
    check(p.files.every(f=>f.roundTrip==='equal') && p.diagnostics.substituted.length===0 && p.coverage.rootCounts.refusedFiles===0,'strict IR roundtrip required without substitution');
    check(p.diagnostics.canonical.status==='equal','canonical diagnostics changed');
    check(p.graphRoundTrip.status==='equal','virtual graph changed');
    check(p.nativeClosure.original===p.expectedClosed && p.nativeClosure.reprint===p.expectedClosed,'native closure differs from expected');
    check(p.nativeEvidence.identityEqual,'native evidence identity changed');
    check(p.nativeEvidence.original.status==='measured' && p.nativeEvidence.reprint?.status==='measured','native evidence not measured');
    if(p.nativeEvidence.original.status==='measured' && p.nativeEvidence.reprint?.status==='measured') {
      const valid=e=>e.diagnostics.every(d=>d.category!=='error');
      check(valid(p.nativeEvidence.original)===p.expectedValid && valid(p.nativeEvidence.reprint)===p.expectedValid,'native diagnostic validity differs from expected');
    }
  }
  return failures;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=measureClosedProjects();
  const failures=closedProjectFailures(report);
  console.log(JSON.stringify({...report,failures},null,2));
  if(failures.length)process.exitCode=1;
}
