import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// Companion inventory only. These pins protect stable IDs, scope and mandatory
// variant obligations against accidental deletion; they do not attest tests.
const INVENTORY='1fc9bccaa2f4420fbd7c4081cb0201af5d3348ec1e7ace1901224a4c113feb6f';
const CONTRACT='668aa29863a491017a966830b503badf58a03a843ef11f93c2835849976921db';
const BASE='0c3aa51680bee70554cd63a107855fe41a5359b8';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const array=x=>Array.isArray(x)?x:[];
const unique=x=>new Set(x).size===x.length;
const exact=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const validPath=p=>typeof p==='string'&&/^[\w./-]+$/.test(p)&&p.split('/').every(s=>s!==''&&s!=='.'&&s!=='..');
function existsWithin(root,p){
  if(!validPath(p))return false;
  try {const base=realpathSync(root),file=realpathSync(resolve(base,p)),r=relative(base,file);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)&&statSync(file).isFile();}catch{return false;}
}
function pathDeclared(root,p){
  if(!validPath(p))return false;
  try {const base=realpathSync(root),file=realpathSync(resolve(base,p)),r=relative(base,file);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)&&statSync(file).isDirectory();}catch{return false;}
}
function inventory(m){return {family:m.families.map(f=>[f.id,f.priority,f.caseIds]),cases:m.cases.map(c=>[c.id,c.family]),profile:Object.fromEntries(["id","typescript","baselineCommit","sourceExtensions","module","moduleResolution","target","runtimeControlModes","included","deferred"].map(k=>[k,m.profile[k]])),axisDefinitions:m.axisDefinitions};}
function contract(c,p){return {concepts:c.concepts.map(x=>[x.id,x.domain]),dimensions:c.dimensions,axes:c.axes,mappings:p.families,variants:p.variants.map(x=>[x.id,x.dimension,x.traits,x.cases,x.kind,x.axes,x.notApplicableAxes??null,x.obligation,x.nativeKinds]),exclusions:p.exclusions.map(x=>[x.id,x.dimension,x.traits,x.reason])};}
export function readInventory(root=ROOT){const read=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'));return {matrix:read('docs/planning/typescript-feature-matrix.json'),concepts:read('docs/planning/language-feature-concepts.json'),profile:read('docs/planning/language-profiles/typescript-native-1.json')};}
function validateInventoryShape({matrix:m,concepts:c,profile:p},{root=ROOT}={}){
  const errors=[],check=(yes,message)=>{if(!yes)errors.push(message);};
  if(!record(m)||!record(c)||!record(p))return ['inventory documents must be objects'];
  try {check(digest(inventory(m))===INVENTORY,'existing TypeScript family/case inventory or scope changed; version the mapping first');}catch{errors.push('invalid source matrix inventory');}
  try {check(digest(contract(c,p))===CONTRACT,'stable concept, mapping or required variant contract changed; version and review the companion first');}catch{errors.push('invalid companion contract');}
  if(errors.length)return errors.sort();
  const fileChecks=new Map(); // Only one invocation: never trust a prior filesystem check.
  const safeFile=p=>{if(!fileChecks.has(p))fileChecks.set(p,existsWithin(root,p));return fileChecks.get(p);};
  check(c.schemaVersion===1&&c.version==='concepts-1'&&p.schemaVersion===1&&p.profile==='TS-Native-1'&&p.language==='typescript'&&p.compiler==='5.9.3'&&p.baselineCommit===BASE&&p.inventoryDigest===INVENTORY&&p.coverage==='catalog_only','invalid version/profile identity');
  check(c.policy?.readiness==='never_inferred'&&c.policy?.evidence==='none'&&exact(array(c.policy?.support),['untested','unsupported','opaque','structured'])&&exact(array(c.policy?.applicability),['legal','not_applicable']),'invalid companion evidence/support policy');
  const keys=(x,allowed)=>record(x)&&Object.keys(x).every(k=>allowed.includes(k));
  check(keys(c,["schemaVersion","version","purpose","domains","dimensions","axes","concepts","ownership","policy"])&&keys(p,["schemaVersion","profile","language","compiler","baselineCommit","inventoryDigest","coverage","families","variants","exclusions"]),"unknown companion field; cannot add evidence/readiness claims");
  const families=new Map(array(m.families).map(f=>[f.id,f])),cases=new Map(array(m.cases).map(x=>[x.id,x.family]));
  const ids=array(c.concepts).map(x=>x?.id);check(ids.length===47&&unique(ids),'expected 47 unique concept IDs');
  const concepts=new Map(array(c.concepts).map(x=>[x?.id,x]));
  for(const x of array(c.concepts)){check(record(x)&&text(x.id)&&x.id.startsWith(x.domain+'.')&&Object.hasOwn(c.domains??{},x.domain)&&text(x.description),`invalid concept ${x?.id}`);check(array(x?.currentOwners).length>0&&unique(x.currentOwners)&&x.currentOwners.every(safeFile),`missing/unsafe current owners ${x?.id}`);}
  check(pathDeclared(root,c.ownership?.sharedFixtures),'missing shared fixture directory');
  for(const k of ['public','core','mixed','typescript','python'])check(array(c.ownership?.[k]).length>0&&unique(c.ownership[k])&&c.ownership[k].every(safeFile),`missing/unsafe ownership ${k}`);
  const rows=array(p.families), mapped=rows.flatMap(r=>array(r?.cases));
  check(rows.length===47&&unique(rows.map(r=>r?.family))&&exact(rows.map(r=>r?.family),[...families.keys()]),'family mapping incomplete or duplicate');
  check(unique(rows.map(r=>r?.concept))&&exact(rows.map(r=>r?.concept),ids),'concept mapping orphan or duplicate');
  check(mapped.length===298&&unique(mapped)&&exact(mapped,[...cases.keys()]),'case mapping incomplete or duplicate');
  for(const row of rows){const f=families.get(row?.family);check(!!f&&concepts.has(row.concept)&&Array.isArray(row.cases)&&exact(row.cases,f.caseIds)&&row.cases.every(id=>cases.get(id)===row.family),`invalid family/case ownership ${row?.family}`);check(row.refinement===(row.family.startsWith('FUNC')||row.family==='LEX-03'?'variant_catalogued':'inventory_only'),`invalid refinement ${row.family}`);}
  const variants=array(p.variants), exclusions=array(p.exclusions), allIds=[...variants,...exclusions].map(v=>v?.id);
  check(variants.length===43&&exclusions.length===3&&unique(allIds),'missing or duplicate required variants/exclusions');
  const covered=new Set(variants.flatMap(v=>array(v?.cases)));
  check(rows.filter(r=>r.refinement==='variant_catalogued').every(r=>r.cases.every(id=>covered.has(id))),'refined family has a case without any required variant');
  function traits(v){const d=c.dimensions?.[v.dimension];return record(d)&&record(v.traits)&&Object.keys(v.traits).length>0&&Object.entries(v.traits).every(([k,val])=>{const values=Array.isArray(val)?val:[val];return Array.isArray(d[k])&&values.length>0&&unique(values)&&values.every(a=>d[k].includes(a));});}
  for(const v of variants){
    check(record(v)&&text(v.id)&&v.id.startsWith('TS.'+v.dimension+'.')&&traits(v),`unknown variant traits ${v?.id}`);
    check(v.applicability==='legal'&&v.obligation==='required'&&v.support==='untested'&&v.evidence==='none'&&['positive','negative'].includes(v.kind)&&text(v.oracle),`invalid required variant state ${v.id}`);
    check(array(v.cases).length>0&&unique(v.cases)&&v.cases.every(id=>cases.has(id)),`invalid variant case mapping ${v.id}`);
    check(v.cases.some(id=>v.dimension==='callable'?id.startsWith('FUNC-'):v.dimension==='trivia'&&id.startsWith('LEX-03.')),`variant missing owning family ${v.id}`);
    check(array(v.axes).length>0&&unique(v.axes)&&v.axes.every(a=>c.axes.includes(a)),`invalid variant axes ${v.id}`);
    const na=v.notApplicableAxes??{};check(record(na)&&Object.entries(na).every(([a,r])=>c.axes.includes(a)&&!v.axes.includes(a)&&text(r)),`invalid axis non-applicability ${v.id}`);
    check(array(v.nativeKinds).length>0&&unique(v.nativeKinds)&&v.nativeKinds.every(k=>typeof k==='string'&&/^[A-Z][A-Za-z0-9]+$/.test(k)),`invalid parser-kind mapping ${v.id}`);
    check(keys(v,['id','dimension','traits','cases','kind','applicability','support','evidence','obligation','oracle','axes','notApplicableAxes','nativeKinds']),`variant cannot certify evidence ${v.id}`);
  }
  for(const v of exclusions){check(record(v)&&text(v.id)&&v.id.startsWith('TS.'+v.dimension+'.')&&traits(v)&&v.applicability==='not_applicable'&&text(v.reason)&&keys(v,['id','dimension','traits','applicability','reason']),`invalid not-applicable syntax exclusion ${v?.id}`);}
  check(['callable','trivia'].every(d=>variants.some(v=>v.dimension===d&&v.kind==='positive')&&variants.some(v=>v.dimension===d&&v.kind==='negative')),'positive and negative probes required for refined domains');
  return errors.sort();
}
export function validateInventory(input,options={}){try{return validateInventoryShape(input,options);}catch{return ['invalid companion structure'];}}
export function reportInventory(input,options={}){
  const errors=validateInventory(input,options);if(errors.length)throw Error(errors.join('\n'));
  const {matrix:m,profile:p}=input;
  return {version:'concepts-1',profile:p.profile,inventoryStatus:'catalog_only',families:m.families.length,cases:m.cases.length,concepts:p.families.length,refinedFamilies:p.families.filter(f=>f.refinement==='variant_catalogued').length,requiredVariants:p.variants.length,positiveVariants:p.variants.filter(v=>v.kind==='positive').length,negativeVariants:p.variants.filter(v=>v.kind==='negative').length,notApplicableForms:p.exclusions.length,variantsAssessed:0,variantsAttested:0,readiness:'not_evaluated',caseEvidenceReady:false,releaseReady:null};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}){
  if(args.length!==1||!['lint','report'].includes(args[0])){err('Usage: node tools/language-feature-inventory.mjs lint|report');return 2;}
  try{const report=reportInventory(readInventory(root),{root});out(args[0]==='lint'?`Mapped ${report.families} families / ${report.cases} cases to ${report.concepts} concepts; ${report.requiredVariants} required new variants, no evidence claims.`:JSON.stringify(report,null,2));return 0;}catch(e){err(e.message);return 2;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();