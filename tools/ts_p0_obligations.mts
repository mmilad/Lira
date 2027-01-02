// @ts-nocheck
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {CASE_POLICY,REASON_POLICY_DIGEST,MATRIX_SEMANTIC_DIGEST} from './ts_p0_obligation_policy.mts';
import {validateMatrix} from './ts_feature_matrix.mts';

// A read-only proposal lint/report, NOT the release evaluator. No commands,
// fixtures, or caller-provided paths from the catalog are ever executed.
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const BASE='de78332903a414491e6467a6e0470b3240686052';
const AXES=Object.freeze(['parseValidation','structuredIr','sourceSpans','lexicalLinks','facts','nativeReprintIr','nativeAst','nativeDiagnostics','runtimeSemantics','nativeProjectResolution']);
const OUTCOMES=['positive_structured','negative_preservation','api_contract'];
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const unique=x=>new Set(x).size===x.length;
const list=x=>Array.isArray(x)?x:[];
const sorted=x=>[...x].sort();
const exact=(x,keys)=>record(x)&&JSON.stringify(sorted(Object.keys(x)))===JSON.stringify(sorted(keys));
const canonical=x=>Array.isArray(x)?x.map(canonical):record(x)?Object.fromEntries(sorted(Object.keys(x)).map(k=>[k,canonical(x[k])])):x;
const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const PROPOSAL_FIELDS=['schemaVersion','profile','priority','sourceMatrixCommit','status','nativeAxes','reasonCodes','cases'];
const CASE_FIELDS=['id','outcome','scope','axes','variants'];
const CASE_IDS=Object.freeze(sorted(Object.keys(CASE_POLICY)));
// Pin the semantic profile and entire case inventory, not mutable evidence
// observations. A P1 agent can append evidence/classification/notes without
// changing scope; new priorities, definitions/exclusions or IDs need review.
const MATRIX_FIELDS=['schemaVersion','profile','axisDefinitions','stateDefinitions','axisStates','evidencePolicy','families','cases','frozenEvidence','relatedTickets','evaluator'];
const FAMILY_FIELDS=['id','title','priority','nativeSupport','portableEligibility','notes','evidenceRefs','caseIds'];
const MATRIX_CASE_FIELDS=['id','family','classification','axes','evidence','notes','defaultAxisState'];
const allowedOptional=(value,required,optional)=>exact(value,[...required,...optional.filter(k=>Object.hasOwn(value??{},k))]);
export function matrixSemanticProjection(matrix){
  // Every profile property, including included/deferred prose and compiler
  // modes, is part of the reviewed semantic boundary. Family/row evidence
  // status and observations can evolve, but cannot rewrite that boundary.
  return {schemaVersion:matrix.schemaVersion,profile:matrix.profile,axisDefinitions:matrix.axisDefinitions,stateDefinitions:matrix.stateDefinitions,axisStates:matrix.axisStates,evidencePolicy:matrix.evidencePolicy,evaluator:matrix.evaluator,
    families:matrix.families.map(f=>({id:f.id,title:f.title,priority:f.priority,portableEligibility:f.portableEligibility,caseIds:sorted(f.caseIds),...(Object.hasOwn(f,'relatedCaseIds')?{relatedCaseIds:sorted(f.relatedCaseIds)}:{})})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),
    cases:matrix.cases.map(c=>({id:c.id,family:c.family,defaultAxisState:c.defaultAxisState,...(Object.hasOwn(c,'exclusion')?{exclusion:c.exclusion}:{})})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)};
}
// Known reason compatibility and exact per-case proposal pins guard against
// widening NA to evade proof. A catalog author cannot self-attest a change.
function reasonCompatible(reason,axis,outcome,id){
  switch(reason){
    case 'isolated_no_project':return axis==='nativeProjectResolution'&&outcome==='positive_structured';
    case 'declaration_only_no_runtime':return axis==='runtimeSemantics'&&outcome==='positive_structured'&&['MOD-06.declaration-files','MOD-06.ambient-module'].includes(id);
    case 'schema_contract_not_source':return id.startsWith('API-01.')&&axis!=='parseValidation'&&outcome!=='positive_structured';
    case 'metadata_contract_scope':return id.startsWith('API-02.')&&outcome!=='positive_structured';
    case 'project_contract_scope':return (id.startsWith('API-03.')||id.startsWith('API-04.')||id.startsWith('MOD-'))&&outcome!=='positive_structured';
    case 'negative_no_runtime_target':return axis==='runtimeSemantics'&&outcome==='negative_preservation'&&(id.startsWith('MOD-')||id.startsWith('API-03.'));
    case 'opaque_child_not_modeled':return axis==='structuredIr'&&outcome==='negative_preservation'&&id==='API-02.opaque-unverified';
    case 'real_corpus_no_execution':return axis==='runtimeSemantics'&&outcome==='api_contract'&&['API-04.frozen-slices','API-04.closed-real-maps'].includes(id);
    default:return false;
  }
}
function matrixP0(matrix,err){
  if(!record(matrix)||!record(matrix.profile)||!Array.isArray(matrix.families)||!Array.isArray(matrix.cases)){err('Invalid matrix/profile shape');return [];}
  if(!exact(matrix,MATRIX_FIELDS))err('Unknown or missing matrix semantic fields');
  for(const f of matrix.families)if(!allowedOptional(f,FAMILY_FIELDS,['relatedCaseIds']))err('Unknown or missing matrix family semantic fields');
  for(const c of matrix.cases)if(!allowedOptional(c,MATRIX_CASE_FIELDS,['exclusion']))err('Unknown or missing matrix case semantic fields');
  try{if(digest(matrixSemanticProjection(matrix))!==MATRIX_SEMANTIC_DIGEST)err('Matrix semantic profile/policy or case inventory differs from pinned reviewed baseline');}
  catch{err('Malformed matrix semantic profile/policy or case inventory');}
  const p=matrix.profile;
  if(matrix.schemaVersion!==1||p.id!=='TS-Native-1'||p.typescript!=='5.9.3'||p.module!=='NodeNext'||p.moduleResolution!=='NodeNext'||p.target!=='ES2022'||!same(p.sourceExtensions,['.ts','.mts','.d.ts','.d.mts'])||!same(p.runtimeControlModes,[{target:'ES2015',useDefineForClassFields:false},{target:'ES2015',useDefineForClassFields:true},{target:'ES2022',useDefineForClassFields:false},{target:'ES2022',useDefineForClassFields:true}]))err('Matrix native profile differs from P0 proposal');
  if(!record(matrix.axisDefinitions)||!same(sorted(Object.keys(matrix.axisDefinitions)),sorted([...AXES,'portableConversion'])))err('Matrix axes differ from P0 proposal');
  const families=new Map();for(const f of matrix.families){if(!record(f)||!text(f.id)||families.has(f.id)||!Number.isInteger(f.priority)||f.priority<0||f.priority>3||!Array.isArray(f.caseIds)||!unique(f.caseIds)){err('Invalid/duplicate matrix family');continue;}families.set(f.id,f);}
  const seen=new Set(),p0=[];for(const c of matrix.cases){if(!record(c)||!text(c.id)||seen.has(c.id)||!families.has(c.family)||!families.get(c.family).caseIds.includes(c.id)||!c.id.startsWith(c.family+'.')){err('Invalid/duplicate matrix case ownership');continue;}seen.add(c.id);if(families.get(c.family).priority===0)p0.push(c);}
  const owners=[...families.values()].filter(f=>f.priority===0).flatMap(f=>f.caseIds);
  if(!unique(owners)||!same(sorted(owners),CASE_IDS)||!same(sorted(p0.map(c=>c.id)),CASE_IDS))err('Matrix P0 cases differ from exact 61-case inventory');
  for(const c of p0){if(!record(c.axes)||!Array.isArray(c.evidence)||c.defaultAxisState!=='untested'){err(`${c.id}: malformed matrix declarations`);continue;}for(const [axis,state]of Object.entries(c.axes)){if(![...AXES,'portableConversion'].includes(axis)||!['verified','untested','failed','not_applicable'].includes(state))err(`${c.id}: unknown matrix axis/state`);if(state!=='untested'&&!c.evidence.some(e=>record(e)&&e.status===state&&list(e.axes).includes(axis)))err(`${c.id}: matrix declaration lacks matching evidence reference for ${axis}`);}}
  return p0;
}
export function validateObligations(proposal,matrix){
  const errors=[],err=s=>errors.push(s);matrixP0(matrix,err);
  if(!exact(proposal,PROPOSAL_FIELDS)){err('Invalid proposal fields (unknown or missing)');if(!record(proposal))return sorted(errors);}
  if(proposal.schemaVersion!==1||proposal.profile!=='TS-Native-1'||proposal.priority!==0||proposal.sourceMatrixCommit!==BASE||proposal.status!=='review_proposal')err('Invalid proposal version/profile/source or status');
  if(!same(proposal.nativeAxes,AXES))err('Exact native axes required in canonical order');
  if(!record(proposal.reasonCodes)||digest(proposal.reasonCodes)!==REASON_POLICY_DIGEST)err('Reason code definitions differ from fixed proposal policy');
  if(!Array.isArray(proposal.cases)||proposal.cases.length!==61)err('Exactly 61 explicit P0 cases required');
  const seen=new Set(),variantIds=new Set();
  for(const c of list(proposal.cases)){
    if(!exact(c,CASE_FIELDS)){err('Invalid case fields (unknown or missing)');if(!record(c))continue;}
    if(typeof c.id!=='string'||!Object.hasOwn(CASE_POLICY,c.id)||seen.has(c.id)){err('Unknown or duplicate P0 case: '+String(c.id));continue;}seen.add(c.id);
    const policy=CASE_POLICY[c.id],label=c.id;
    if(!OUTCOMES.includes(c.outcome)||c.outcome!==policy.outcome)err(`${label}: outcome differs from fixed positive/negative/API policy`);
    if(!text(c.scope))err(`${label}: missing scoped obligation`);
    if(!exact(c.axes,AXES))err(`${label}: exact explicit native axes required, no defaults`);
    const required=new Set();for(const axis of AXES){
      const a=record(c.axes)?c.axes[axis]:null,reason=Object.hasOwn(policy.na,axis)?policy.na[axis]:null;
      if(!record(a)){err(`${label}: missing explicit axis ${axis}`);continue;}
      if(a.status==='required'){
        if(!exact(a,['status']))err(`${label}: unknown required axis fields ${axis}`);
        if(reason!==null)err(`${label}: impossible required axis for scoped outcome ${axis}`);
        required.add(axis);
      }else if(a.status==='not_applicable'){
        if(!exact(a,['status','reason','rationale'])||!text(a.rationale))err(`${label}: missing/unknown NA fields ${axis}`);
        if(reason===null||a.reason!==reason||!reasonCompatible(a.reason,axis,c.outcome,c.id))err(`${label}: unjustified or incompatible NA ${axis}`);
      }else err(`${label}: unknown applicability status ${axis}`);
    }
    if(c.outcome==='positive_structured'&&(!required.has('parseValidation')||!required.has('structuredIr')||!required.has('nativeAst')||!required.has('nativeDiagnostics')))err(`${label}: positive syntax cannot waive native source obligations`);
    if(!Array.isArray(c.variants)||!c.variants.length)err(`${label}: mandatory variants required`);
    const covered=new Set();for(const v of list(c.variants)){
      if(!exact(v,['id','axes','assertions'])){err(`${label}: invalid variant fields`);if(!record(v))continue;}
      if(typeof v.id!=='string'||!v.id.startsWith(label+'#')||!/^[-\w]+$/.test(v.id.slice(label.length+1))||variantIds.has(v.id))err(`${label}: unknown or duplicate variant ID`);else variantIds.add(v.id);
      if(!Array.isArray(v.axes)||!v.axes.length||!unique(v.axes)||v.axes.some(a=>!required.has(a)))err(`${label}: variant claims missing, NA or duplicate axis`);else for(const a of v.axes)covered.add(a);
      if(!text(v.assertions))err(`${label}: missing concrete mandatory assertions`);
    }
    if(!same(sorted(covered),sorted(required)))err(`${label}: mandatory variants must cover all required axes exactly by union`);
    // Pin exact scope, all explicit NA reasons/rationales and mandatory variant
    // IDs/assertions. A deliberate revision needs a new reviewed policy pin.
    if(digest(c)!==policy.digest)err(`${label}: proposed obligation differs from fixed reviewed-proposal policy`);
  }
  if(!same(sorted(seen),CASE_IDS))err('Missing exact P0 case IDs');
  return sorted(errors);
}
export function reportObligations(proposal,matrix){
  const errors=validateObligations(proposal,matrix);if(errors.length)throw Error(errors.join('\n'));
  const byId=new Map(matrix.cases.map(c=>[c.id,c]));
  const counts={cases:61,someDeclaredEvidence:0,requiredAxesProposed:0,requiredAxesEvidenceDeclared:0,requiredAxesMissingOrFailed:0,failedRequiredAxes:0,proposedNotApplicableAxes:0,casesAllRequiredAxesDeclared:0,mandatoryVariantsProposed:0,mandatoryVariantsAssessed:0,completeCases:0,independentlyAttestedCases:0};
  const byOutcome=Object.fromEntries(OUTCOMES.map(o=>[o,{cases:0,someDeclaredEvidence:0,requiredAxes:0,declaredRequiredAxes:0,missingRequiredAxes:0,proposedNotApplicableAxes:0}]));
  const cases=sorted(proposal.cases.map(c=>c.id)).map(id=>{
    const c=proposal.cases.find(x=>x.id===id),m=byId.get(id),out=byOutcome[c.outcome];out.cases++;
    const someDeclaredEvidence=m.evidence.length>0;if(someDeclaredEvidence){counts.someDeclaredEvidence++;out.someDeclaredEvidence++;}
    const required=AXES.filter(a=>c.axes[a].status==='required');
    const evidenceDeclared=required.filter(a=>m.axes[a]==='verified'&&m.evidence.some(e=>e.status==='verified'&&e.axes.includes(a)));
    const missing=required.filter(a=>!evidenceDeclared.includes(a)),failed=required.filter(a=>m.axes[a]==='failed');
    const na=AXES.filter(a=>c.axes[a].status==='not_applicable');
    counts.requiredAxesProposed+=required.length;out.requiredAxes+=required.length;counts.requiredAxesEvidenceDeclared+=evidenceDeclared.length;out.declaredRequiredAxes+=evidenceDeclared.length;counts.requiredAxesMissingOrFailed+=missing.length;out.missingRequiredAxes+=missing.length;counts.failedRequiredAxes+=failed.length;counts.proposedNotApplicableAxes+=na.length;out.proposedNotApplicableAxes+=na.length;counts.mandatoryVariantsProposed+=c.variants.length;
    if(!missing.length)counts.casesAllRequiredAxesDeclared++;
    return {id,outcome:c.outcome,someDeclaredEvidence,declaredRequiredAxes:evidenceDeclared,missingRequiredAxes:missing,failedRequiredAxes:failed,proposedNotApplicableAxes:na,mandatoryVariantIds:c.variants.map(v=>v.id),mandatoryVariantsAssessed:0,complete:false,independentlyAttested:false};
  });
  return {schemaVersion:1,profile:proposal.profile,priority:0,proposalStatus:'review_proposal',evidenceStatus:'declared_only',counts,byOutcome,cases,caseEvidenceReady:false,releaseReady:null,limitations:'Proposal counts only. Proposed N/A are not approved exclusions. Matrix axis declarations are not mapped to mandatory variants or independently attested exact candidate execution. Complete/attested stay zero until those separate mechanisms exist. Existing TS-Native-1 readiness evaluator unchanged.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}){
  if(args.length!==1||!['lint','report'].includes(args[0])){err('Usage: node tools/ts_p0_obligations.mts lint | report');return 2;}
  try{
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));
    const ancestry=spawnSync('git',['merge-base','--is-ancestor',BASE,'HEAD'],{cwd:root,env:{...env,GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},windowsHide:true,timeout:30000});
    if(ancestry.status!==0||ancestry.error||ancestry.signal)throw Error('Fixed P0 source matrix commit is not available in current candidate history');
    const proposal=JSON.parse(readFileSync(resolve(root,'docs/planning/typescript-p0-obligations.json'),'utf8'));
    const matrix=JSON.parse(readFileSync(resolve(root,'docs/planning/typescript-feature-matrix.json'),'utf8'));
    const errors=validateMatrix(matrix,{root});if(errors.length)throw Error(errors.join('\n'));
    const report=reportObligations(proposal,matrix);out(JSON.stringify(args[0]==='report'?report:{valid:true,profile:report.profile,proposalStatus:report.proposalStatus,cases:report.counts.cases,caseEvidenceReady:false,releaseReady:null},null,2));return 0;
  }catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();


