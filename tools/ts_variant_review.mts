// @ts-nocheck
import {readFileSync,realpathSync,lstatSync,openSync,fstatSync,closeSync,readSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readHistoricalFacts,historicalSha} from './ts_matrix_git_facts.mjs';
import {readVariantRegistry,validateVariantRegistry,variantDigest,runVariantProofs,variantHistoricalPins,assertVariantHistoryFacts} from './ts_variant_evidence.mts';
import {matrixSemanticProjection} from './ts_p0_obligations.mts';
import {manifest,manifest11,manifest12,manifest13,manifest14,manifest15,manifest16,manifest17,MANIFEST_VERSION} from './ts_feature_receipts.mjs';

// Offline, owner-operated verification infrastructure. No repository role,
// commit author string or procedural agent review is an external authority.
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const REPO='github.com/mmilad/Lira';
const DOMAIN=Buffer.from('LIRA.variant-review.v1\0','utf8');
const ROLE='independent-variant-reviewer';
const MAX=256*1024,MAX_FILES=6,MAX_REVIEW_MS=7*24*60*60*1000;
const FILES=Object.freeze([
  'docs/planning/typescript-feature-matrix.json','docs/planning/typescript-p0-obligations.json',
  'docs/planning/language-feature-concepts.json','docs/planning/language-profiles/typescript-native-1.json',
  'docs/planning/typescript-variant-evidence.json','tools/ts_variant_review.mts','tools/ts_variant_evidence.mts',
  'tools/ts_p0_obligations.mts','tools/ts_p0_obligation_policy.mts','tools/language-feature-inventory.mts',
  'tools/ts_feature_matrix.mts','tools/ts_feature_receipts.mjs','tools/ts_matrix_git_facts.mjs',
  'tools/ts_receipt_cache.mjs','tools/ts_receipt_history.mjs','package.json','package-lock.json'
]);
const sha256=x=>createHash('sha256').update(x).digest('hex');
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const same=(a,b)=>canonicalReviewBytes(a).equals(canonicalReviewBytes(b));
const fail=s=>{throw Error(s);};
// v1 canonical format: sorted UTF-16 object keys, no floats/unsafe integers,
// no unpaired surrogates, no whitespace/BOM. Compare original bytes exactly,
// rejecting duplicate keys (including escaped aliases) and alternate spelling.
export function canonicalReviewBytes(value){
  let count=0;
  function walk(x,depth){if(++count>20000||depth>24)fail('Canonical review structure exceeds bounds');
    if(x===null||typeof x==='boolean')return x;
    if(typeof x==='string'){if(x.length>MAX||/[\uD800-\uDFFF]/u.test(x))fail('Invalid canonical string');return x;}
    if(typeof x==='number'){if(!Number.isSafeInteger(x)||Object.is(x,-0))fail('Invalid canonical integer');return x;}
    if(Array.isArray(x))return x.map(y=>walk(y,depth+1));
    if(!record(x))fail('Invalid canonical object');
    return Object.fromEntries(Object.keys(x).sort().map(k=>[walk(k,depth+1),walk(x[k],depth+1)]));
  }
  const b=Buffer.from(JSON.stringify(walk(value,0)),'utf8');if(b.length>MAX)fail('Canonical review bytes exceed bounds');return b;
}
export function parseCanonicalReview(bytes){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX)fail('Review input size invalid');
  let x;try{x=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));}catch{fail('Invalid canonical UTF-8 JSON');}
  if(!canonicalReviewBytes(x).equals(bytes))fail('Noncanonical review bytes');return x;
}
export function reviewSigningBytes(payloadBytes){parseCanonicalReview(payloadBytes);return Buffer.concat([DOMAIN,payloadBytes]);}
function utc(x){if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x))fail('Invalid review UTC timestamp');const n=Date.parse(x);if(!Number.isSafeInteger(n)||new Date(n).toISOString()!==x)fail('Invalid review UTC timestamp');return n;}
function standardBase64(s,max){if(typeof s!=='string'||s.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('Invalid key encoding');const b=Buffer.from(s,'base64');if(b.toString('base64')!==s)fail('Noncanonical key encoding');return b;}
function principal(s){return typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/.test(s);}
// Pure cryptographic check; callers must separately obtain trust bytes from
// their own external custody and expectedSubject from exact local observation.
// This helper does not establish custody and is not a standalone attestation.
export function checkReviewSignature(payloadBytes,signature,trustBytes,expectedSubject,now=Date.now()){
  const t=parseCanonicalReview(trustBytes),p=parseCanonicalReview(payloadBytes);
  if(!Number.isSafeInteger(now)||!exact(t,['schemaVersion','repository','verifierDigest','toolchainDigest','expiresAt','keys'])||t.schemaVersion!==1||t.repository!==REPO||!hex64(t.verifierDigest)||t.verifierDigest!==expectedSubject.verifierDigest||!hex64(t.toolchainDigest)||t.toolchainDigest!==expectedSubject.toolchainDigest||utc(t.expiresAt)<=now||!Array.isArray(t.keys)||!t.keys.length||t.keys.length>16)fail('Invalid, expired or mismatched external trust policy');
  const keyIds=new Set(),principals=new Set();let selected;
  for(const k of t.keys){
    if(!exact(k,['keyId','principal','role','publicKey','notBefore','notAfter','revoked'])||!hex64(k.keyId)||keyIds.has(k.keyId)||!principal(k.principal)||principals.has(k.principal)||k.role!==ROLE||typeof k.revoked!=='boolean'||utc(k.notAfter)<=utc(k.notBefore))fail('Invalid or duplicate external reviewer record');
    keyIds.add(k.keyId);principals.add(k.principal);
    const der=standardBase64(k.publicKey,512);if(sha256(der)!==k.keyId)fail('Reviewer key fingerprint mismatch');
    let key;try{key=createPublicKey({key:der,format:'der',type:'spki'});}catch{fail('Invalid reviewer public key');}
    if(key.asymmetricKeyType!=='ed25519'||!key.export({format:'der',type:'spki'}).equals(der))fail('Expected canonical Ed25519 public key');
    if(k.keyId===p?.keyId)selected={...k,key};
  }
  if(!exact(p,['schemaVersion','keyId','reviewer','issuedAt','expiresAt','subject','verdict','reason','reviewedNA','reviewedRawDifferences'])||p.schemaVersion!==1||!hex64(p.keyId)||!selected||p.reviewer!==selected.principal||selected.revoked||!['partial','failed'].includes(p.verdict)||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>1024||!Array.isArray(p.reviewedNA)||p.reviewedNA.length||!Array.isArray(p.reviewedRawDifferences)||p.reviewedRawDifferences.length)fail('Unknown, revoked or unsupported reviewer/verdict/scope');
  const issued=utc(p.issuedAt),expires=utc(p.expiresAt);
  if(issued>now||expires<=now||expires<=issued||expires-issued>MAX_REVIEW_MS||issued<utc(selected.notBefore)||expires>utc(selected.notAfter)||expires>utc(t.expiresAt))fail('Review validity interval outside trust');
  if(!Buffer.isBuffer(signature)||signature.length!==64||!verify(null,reviewSigningBytes(payloadBytes),selected.key,signature))fail('Invalid detached Ed25519 signature');
  if(!same(p.subject,expectedSubject))fail('Review subject differs from exact candidate or fixed proof observation');
  return {attestationId:sha256(payloadBytes),reviewer:selected.principal,keyId:selected.keyId,role:selected.role,verdict:p.verdict,reason:p.reason,issuedAt:p.issuedAt,expiresAt:p.expiresAt};
}
function inside(base,path){const rel=relative(base,path);return !rel||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));}
// Outside checkout and Git common directory, no symlink/junction ancestors or
// hardlinked file; not proof of ACL/ownership: operator custody is mandatory.
export function readExternalReviewFile(path,excluded,max=MAX){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path)fail('Expected absolute normalized external path');
  const physical=realpathSync(path);if(excluded.map(p=>realpathSync(p)).some(p=>inside(p,physical)))fail('External trust/review file inside repository');
  for(let at=path;;at=dirname(at)){const s=lstatSync(at);if(s.isSymbolicLink()||(at===path?!s.isFile()||s.nlink!==1:!s.isDirectory()))fail('Nonregular or linked external review file');if(dirname(at)===at)break;}
  const fd=openSync(path,'r');try{const a=fstatSync(fd),named=lstatSync(path);if(!a.isFile()||a.nlink!==1||a.size<=0||a.size>max||a.dev!==named.dev||a.ino!==named.ino)fail('Invalid external review file identity/size');
    const bytes=Buffer.alloc(a.size+1);const n=readSync(fd,bytes,0,bytes.length,0),b=fstatSync(fd),after=lstatSync(path);
    if(n!==a.size||a.size!==b.size||a.mtimeMs!==b.mtimeMs||a.ctimeMs!==b.ctimeMs||a.dev!==after.dev||a.ino!==after.ino||realpathSync(path)!==physical)fail('External review file moved or changed');return bytes.subarray(0,n);
  }finally{closeSync(fd);}
}
function env(){return Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));}
function git(root,args){const r=spawnSync('git',args,{cwd:root,env:{...env(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024,timeout:30000});if(r.status!==0||r.signal||r.error||r.stderr.trim())fail('Git review read failed: '+args[0]);return r.stdout.trim();}
function clean(root,commit,facts){facts.assertUnchanged();if(git(root,['rev-parse','HEAD'])!==commit||git(root,['status','--porcelain=v1','--untracked-files=all'])||git(root,['ls-files','-v']).split(/\r?\n/).some(s=>/^[a-zS] /.test(s)))fail('Expected exact clean review candidate and visible index');}
function rawPin(root,path,commit,facts){const v=facts.file(commit,path);if(!v)fail('Missing tracked review blob: '+path);const base=resolve(root),leaf=resolve(base,path);
  if(!inside(base,leaf)||base===leaf)fail('Review pin outside root');for(let at=leaf;at!==base;at=dirname(at)){const s=lstatSync(at);if(s.isSymbolicLink()||(at===leaf?!s.isFile()||s.size!==Buffer.byteLength(v.content)||s.size>4*1024*1024:!s.isDirectory()))fail('Nonregular tracked review pin: '+path);}
  const bytes=readFileSync(leaf),oid=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');if(oid!==v.oid||bytes.toString('utf8')!==v.content)fail('Raw tracked review pin differs: '+path);return {path,blob:v.oid,sha256:sha256(bytes)};
}
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function pinsWithOrigins(pins,baseline){return pins.map(p=>({...p,originCommit:p.originCommit??baseline}));}
const COUNTS=Object.freeze({tests:1,pass:1,fail:0,cancelled:0,skipped:0,todo:0});
function expected(root,commit,ids){
  if(realpathSync(root)!==realpathSync(ROOT))fail('Verifier must execute from the exact candidate checkout');
  if(!historicalSha(commit)||!Array.isArray(ids)||!ids.length||ids.length>MAX_FILES||new Set(ids).size!==ids.length)fail('Expected exact commit and unique bounded fixed proof IDs');
  const input=readVariantRegistry(root),errors=validateVariantRegistry(input,{root});if(errors.length)fail(errors.join('\n'));
  const {registry,matrix,p0,concepts,profile}=input,selected=registry.mappings.filter(m=>ids.includes(m.id));if(selected.length!==ids.length||manifest.length!==49||MANIFEST_VERSION!==18||registry.schemaVersion!==59||variantDigest(manifest17)!==registry.previousSchema58.manifestDigest||variantDigest(manifest16)!==registry.previousSchema43.manifestDigest||variantDigest(manifest15)!==registry.previousSchema42.manifestDigest||variantDigest(manifest14)!==registry.previousSchema41.manifestDigest||variantDigest(manifest13)!==registry.previousSchema5.manifestDigest||variantDigest(manifest12)!==registry.previousSchema4.manifestDigest||variantDigest(manifest11)!==registry.previousSchema2.manifestDigest)fail('Unknown proof or unsupported review policy');
  // Bind all selected exact inputs and all fifty historic registry policies, including
  // the superseded emitter, type leaf, runner and callable fixture, without envelope paths.
  const pins=pinsWithOrigins([...registry.sharedPins,...selected.flatMap(m=>[m.fixture,...m.helperPins])],registry.baselineCommit);
  const history={schema1:registry.previousPolicy,schema2:registry.previousSchema2,schema3:registry.previousSchema3,schema4:registry.previousSchema4,schema5:registry.previousSchema5,schema6:registry.previousSchema6,schema7:registry.previousSchema7,schema8:registry.previousSchema8,schema9:registry.previousSchema9,schema10:registry.previousSchema10,schema11:registry.previousSchema11,schema12:registry.previousSchema12,schema13:registry.previousSchema13,schema14:registry.previousSchema14,schema15:registry.previousSchema15,schema16:registry.previousSchema16,schema17:registry.previousSchema17,schema18:registry.previousSchema18,schema19:registry.previousSchema19,schema20:registry.previousSchema20,schema21:registry.previousSchema21,schema22:registry.previousSchema22,schema23:registry.previousSchema23,schema24:registry.previousSchema24,schema25:registry.previousSchema25,schema26:registry.previousSchema26,schema27:registry.previousSchema27,schema28:registry.previousSchema28,schema29:registry.previousSchema29,schema30:registry.previousSchema30,schema31:registry.previousSchema31,schema32:registry.previousSchema32,schema33:registry.previousSchema33,schema34:registry.previousSchema34,schema35:registry.previousSchema35,schema36:registry.previousSchema36,schema37:registry.previousSchema37,schema38:registry.previousSchema38,schema39:registry.previousSchema39,schema40:registry.previousSchema40,schema41:registry.previousSchema41,schema42:registry.previousSchema42,schema43:registry.previousSchema43,schema44:registry.previousSchema44,schema45:registry.previousSchema45,schema46:registry.previousSchema46,schema47:registry.previousSchema47,schema48:registry.previousSchema48,schema49:registry.previousSchema49,schema50:registry.previousSchema50,schema51:registry.previousSchema51,schema52:registry.previousSchema52,schema53:registry.previousSchema53,schema54:registry.previousSchema54,schema55:registry.previousSchema55,schema56:registry.previousSchema56,schema57:registry.previousSchema57};
  const historic=[...pins,...variantHistoricalPins()];
  const paths=[...new Set([...FILES,...pins.map(p=>p.path)])],commits=[commit,...new Set(historic.map(p=>p.originCommit))];
  const facts=readHistoricalFacts(root,commits,[...paths.map(path=>({commit,path})),...historic.map(p=>({commit:p.originCommit,path:p.path}))],{expectedHead:commit});
  clean(root,commit,facts);if(commits.some(c=>!facts.exists(c)))fail('Historical review origin not ancestral');
  for(const p of historic)if(facts.file(p.originCommit,p.path)?.oid!==p.blob)fail('Historical proof pin differs: '+p.path);
  assertVariantHistoryFacts(facts,registry);
  for(const p of pins)if(facts.file(commit,p.path)?.oid!==p.blob)fail('Current proof pin differs: '+p.path);
  const files=paths.map(path=>rawPin(root,path,commit,facts));
  const tree=git(root,['rev-parse','--verify',commit+'^{tree}']);if(!historicalSha(tree)||git(root,['cat-file','-t',tree])!=='tree')fail('Invalid actual Git tree');
  // Common contract list independent of requested subset, so one proof
  // signed alone verifies in a multi-proof batch as well.
  const contractFiles=FILES.map(path=>files.find(f=>f.path===path));
  const verifierDigest=contractFiles.find(f=>f.path==='tools/ts_variant_review.mts').sha256;
  if(sha256(readFileSync(fileURLToPath(import.meta.url)))!==verifierDigest)fail('Running verifier differs from tracked blob');
  const context={repository:REPO,commit,tree,verifierDigest,toolchainDigest:variantDigest(contractFiles.filter(f=>f.path.startsWith('tools/'))),profile:registry.profile,registrySchemaVersion:registry.schemaVersion,registryPolicy:variantDigest(registry),registryHistory:history,matrixSemanticDigest:variantDigest(matrixSemanticProjection(matrix)),p0Digest:variantDigest(p0),conceptsDigest:variantDigest(concepts),profileDigest:variantDigest(profile),legacyManifestVersion:MANIFEST_VERSION,legacyManifestDigest:variantDigest(manifest),previousManifest:{version:11,digest:variantDigest(manifest11)},previousManifest12:{version:12,digest:variantDigest(manifest12)},previousManifest13:{version:13,digest:variantDigest(manifest13)},previousManifest14:{version:14,digest:variantDigest(manifest14)},previousManifest15:{version:15,digest:variantDigest(manifest15)},previousManifest16:{version:16,digest:variantDigest(manifest16)},contractFiles,compilerVersion:'5.9.3',node:process.version,platform:process.platform,arch:process.arch,threshold:'partial-only',limitations:'Exact tracked candidate and named local test; trusted local Node, dependencies, reviewer custody and verifier. Compiler package version is not byte integrity. No complete variant, NA or raw-difference waiver.'};
  const subjects=selected.map(m=>{
    const proofPins=pinsWithOrigins([m.fixture,...m.helperPins,...registry.sharedPins],registry.baselineCommit);
    const proof={proofId:m.id,catalog:m.catalog,variantId:m.variantId,oracleDigest:m.oracleDigest,axis:m.axis,control:m.control,assertion:m.assertion,limitations:m.limitations,fixture:m.fixture,test:m.test,argv:['--test','--test-reporter=tap','--test-name-pattern','^'+escapeRegex(m.test)+'$',m.fixture.path],mode:m.mode,cache:m.cache,legacyReceipt:m.oldReceiptCaseId,pins:proofPins.map(p=>({...p,sha256:files.find(f=>f.path===p.path).sha256}))};
    const inputDigest=variantDigest({context,proof});return {...context,proof,inputDigest,outputDigest:m.outputDigest,counts:COUNTS,digestAlgorithm:'sha256 of normalized TAP excluding durations'};
  });
  clean(root,commit,facts);return subjects;
}
function observe(root,commit,subjects){
  const ids=subjects.map(s=>s.proof.proofId),result=runVariantProofs(commit,ids,{root});
  if(result.commit!==commit||result.executions.length!==subjects.length||result.node!==process.version)fail('Incomplete local proof observation');
  for(const [i,s]of subjects.entries()){const e=result.executions[i],p=s.proof;if(e.assessment!=='partial'||e.proofId!==p.proofId||e.variantId!==p.variantId||e.oracleDigest!==p.oracleDigest||e.axis!==p.axis||e.control!==p.control||e.outputDigest!==s.outputDigest||e.digestAlgorithm!==s.digestAlgorithm||!same(e.counts,s.counts)||!same(e.argv,p.argv)||!same(e.mode,p.mode)||e.cache!==p.cache||!same(e.fixture,p.fixture))fail('Local observation differs from fixed subject');}
  if(!same(expected(root,commit,ids),subjects))fail('Review context changed during local execution');
}
export function observeReviewSubject(commit,id,{root=ROOT}={}){const subjects=expected(root,commit,[id]);observe(root,commit,subjects);return subjects[0];}
// Operator-supplied paths only. No path, argv or key from an envelope is used
// for filesystem access or arbitrary execution. Only fixed IDs select tests.
export function verifyDetachedReviews(commit,trustPath,pairs,{root=ROOT}={}){
  if(!historicalSha(commit)||!Array.isArray(pairs)||!pairs.length||pairs.length>MAX_FILES||pairs.some(p=>!Array.isArray(p)||p.length!==2))fail('Expected bounded detached review pairs');
  const common=git(root,['rev-parse','--path-format=absolute','--git-common-dir']);if(!isAbsolute(common))fail('Invalid Git common directory');
  const excluded=[root,common],trust=readExternalReviewFile(trustPath,excluded),data=pairs.map(([payloadPath,sigPath])=>({payloadPath,sigPath,bytes:readExternalReviewFile(payloadPath,excluded),signature:readExternalReviewFile(sigPath,excluded,64)}));
  const ids=data.map(d=>parseCanonicalReview(d.bytes)?.subject?.proof?.proofId);
  const subjects=expected(root,commit,ids),byId=new Map(subjects.map(s=>[s.proof.proofId,s]));
  const checks=()=>data.map((d,i)=>checkReviewSignature(d.bytes,d.signature,trust,byId.get(ids[i])));
  const reviews=checks();observe(root,commit,subjects);
  // Re-read external trust and envelope bytes, reject replacement/revocation
  // or expiry during execution. Offline config freshness remains operator duty.
  if(!readExternalReviewFile(trustPath,excluded).equals(trust)||data.some(d=>!readExternalReviewFile(d.payloadPath,excluded).equals(d.bytes)||!readExternalReviewFile(d.sigPath,excluded,64).equals(d.signature)))fail('External review inputs changed');
  if(!same(checks(),reviews))fail('Review trust changed');
  return {kind:'bounded_authenticated_variant_reviews',repository:REPO,commit,tree:subjects[0].tree,reviews:reviews.map((r,i)=>({...r,proofId:ids[i],variantId:byId.get(ids[i]).proof.variantId,axis:byId.get(ids[i]).proof.axis,assessment:r.verdict})),variantCompletion:'unassessed',caseEvidenceReady:false,releaseReady:null,limitations:'Authenticated only under operator-controlled external trust. Not a complete variant, general independence proof or release gate.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}){
  try{if(args[0]==='observe'&&args.length===3){out(canonicalReviewBytes(observeReviewSubject(args[1],args[2],{root})).toString('utf8'));return 0;}
    if(args[0]==='verify'&&args.length>=5&&(args.length-3)%2===0){const pairs=[];for(let i=3;i<args.length;i+=2)pairs.push(args.slice(i,i+2));const r=verifyDetachedReviews(args[1],args[2],pairs,{root});out(JSON.stringify(r,null,2));return r.reviews.some(x=>x.assessment==='failed')?1:0;}
    err('Usage: node tools/ts_variant_review.mts observe <exact SHA> <fixed proof ID> | verify <exact SHA> <external trust> <external payload> <detached signature> ...');return 2;
  }catch(e){err(e.message);out(JSON.stringify({kind:'variant_review_unverified',variantCompletion:'unassessed',caseEvidenceReady:false,releaseReady:null}));return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();
