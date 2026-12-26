import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,mkdirSync,symlinkSync,linkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {canonicalReviewBytes,parseCanonicalReview,reviewSigningBytes,checkReviewSignature,readExternalReviewFile,main} from '../../tools/ts_variant_review.mjs';

// Synthetic in-memory keys only. No real reviewer, credential or authority.
const {publicKey,privateKey}=generateKeyPairSync('ed25519'),der=publicKey.export({format:'der',type:'spki'});
const keyId=createHash('sha256').update(der).digest('hex'),now=Date.parse('2026-01-02T00:00:00.000Z');
const subject={repository:'github.com/mmilad/Lira',commit:'a'.repeat(40),tree:'b'.repeat(40),verifierDigest:'1'.repeat(64),toolchainDigest:'2'.repeat(64),registrySchemaVersion:11,registryPolicy:'3'.repeat(64),registryHistory:{schema1:{schemaVersion:1},schema2:{schemaVersion:2},schema3:{schemaVersion:3},schema4:{schemaVersion:4},schema5:{schemaVersion:5},schema6:{schemaVersion:6},schema7:{schemaVersion:7},schema8:{schemaVersion:8},schema9:{schemaVersion:9},schema10:{schemaVersion:10}},matrixSemanticDigest:'4'.repeat(64),matrixRaw:'5'.repeat(64),profileDigest:'6'.repeat(64),p0Digest:'7'.repeat(64),conceptsDigest:'8'.repeat(64),legacyManifestVersion:14,legacyManifestDigest:'9'.repeat(64),previousManifest:{version:11,digest:'0'.repeat(64)},previousManifest12:{version:12,digest:'1'.repeat(64)},previousManifest13:{version:13,digest:'2'.repeat(64)},contractFiles:[{path:'package-lock.json',blob:'c'.repeat(40),sha256:'a'.repeat(64)}],proof:{proofId:'cycle-live',variantId:'MOD-03.cycles#runtime',oracleDigest:'b'.repeat(64),axis:'runtimeSemantics',assertion:'live binding',limitations:'one probe',mode:{target:'ES2022'},cache:'none',argv:['--test','literal'],pins:[{path:'test/api/example.test.mjs',blob:'d'.repeat(40),originCommit:'e'.repeat(40)}]},inputDigest:'c'.repeat(64),outputDigest:'d'.repeat(64),counts:{tests:1,pass:1,fail:0,cancelled:0,skipped:0,todo:0},threshold:'partial-only'};
const trust={schemaVersion:1,repository:subject.repository,verifierDigest:subject.verifierDigest,toolchainDigest:subject.toolchainDigest,expiresAt:'2026-01-08T00:00:00.000Z',keys:[{keyId,principal:'synthetic-reviewer',role:'independent-variant-reviewer',publicKey:der.toString('base64'),notBefore:'2026-01-01T00:00:00.000Z',notAfter:'2026-01-08T00:00:00.000Z',revoked:false}]};
const payload={schemaVersion:1,keyId,reviewer:'synthetic-reviewer',issuedAt:'2026-01-01T12:00:00.000Z',expiresAt:'2026-01-03T00:00:00.000Z',subject,verdict:'partial',reason:'Synthetic isolated control only',reviewedNA:[],reviewedRawDifferences:[]};
function check(p=payload,t=trust,expected=subject,k=privateKey){const bytes=canonicalReviewBytes(p);return checkReviewSignature(bytes,sign(null,reviewSigningBytes(bytes),k),canonicalReviewBytes(t),expected,now);}
function change(value,fn){const x=structuredClone(value);fn(x);return x;}

test('synthetic Ed25519 detached verification binds the authorized principal and bounded positive/failed verdict',()=>{
  const r=check();assert.equal(r.reviewer,'synthetic-reviewer');assert.equal(r.role,'independent-variant-reviewer');assert.equal(r.verdict,'partial');assert.match(r.attestationId,/^[a-f0-9]{64}$/);assert.deepEqual(check(),r);
  assert.equal(check(change(payload,p=>p.verdict='failed')).verdict,'failed');
  for(const verdict of ['complete','ready','unassessed'])assert.throws(()=>check(change(payload,p=>p.verdict=verdict)));
});
test('validly signed but altered actual subject fields, same-tree different SHA, scope, counts and pins do not verify',()=>{
  for(const mutate of [s=>s.repository='other',s=>s.commit='f'.repeat(40),s=>s.tree='f'.repeat(40),s=>s.registrySchemaVersion=1,s=>s.registrySchemaVersion=2,s=>s.registrySchemaVersion=3,s=>s.registrySchemaVersion=4,s=>s.registrySchemaVersion=5,s=>s.registrySchemaVersion=6,s=>s.registrySchemaVersion=7,s=>s.registrySchemaVersion=8,s=>s.registrySchemaVersion=9,s=>s.registrySchemaVersion=10,s=>delete s.registryHistory.schema10,s=>s.registryHistory.schema10.schemaVersion=9,s=>delete s.registryHistory.schema9,s=>s.registryHistory.schema9.schemaVersion=8,s=>delete s.registryHistory.schema8,s=>s.registryHistory.schema8.schemaVersion=7,s=>delete s.registryHistory.schema7,s=>s.registryHistory.schema7.schemaVersion=6,s=>delete s.registryHistory.schema6,s=>s.registryHistory.schema6.schemaVersion=5,s=>delete s.registryHistory.schema5,s=>s.registryHistory.schema5.schemaVersion=4,s=>delete s.registryHistory.schema4,s=>s.registryHistory.schema4.schemaVersion=3,s=>delete s.registryHistory.schema3,s=>s.registryHistory.schema3.schemaVersion=2,s=>s.registryPolicy='z',s=>s.registryHistory.schema1.schemaVersion=2,s=>delete s.registryHistory.schema2,s=>s.registryHistory.schema2.schemaVersion=1,s=>s.matrixSemanticDigest='z',s=>s.matrixRaw='z',s=>s.profileDigest='z',s=>s.p0Digest='z',s=>s.conceptsDigest='z',s=>s.legacyManifestDigest='z',s=>s.legacyManifestVersion=11,s=>s.legacyManifestVersion=12,s=>s.legacyManifestVersion=13,s=>delete s.previousManifest13,s=>s.previousManifest13.digest="f".repeat(64),s=>delete s.previousManifest12,s=>s.previousManifest12.digest='f'.repeat(64),s=>delete s.previousManifest,s=>s.previousManifest.digest='f'.repeat(64),s=>s.contractFiles[0].sha256='z',s=>s.proof.proofId='other',s=>s.proof.oracleDigest='z',s=>s.proof.axis='nativeAst',s=>s.proof.assertion='all',s=>s.proof.limitations='',s=>s.proof.mode.target='ES5',s=>s.proof.cache='frozen-six',s=>s.proof.argv=['arbitrary'],s=>s.proof.pins[0].blob='f'.repeat(40),s=>s.proof.pins[0].originCommit='f'.repeat(40),s=>s.inputDigest='z',s=>s.outputDigest='z',s=>s.counts.skipped=1,s=>s.counts.pass=0,s=>s.threshold='complete',s=>delete s.tree,s=>s.extra=true]){
    assert.throws(()=>check(change(payload,p=>mutate(p.subject))),/subject differs/);
  }
});
test('unknown or revoked external trust, wrong role/key/principal and invalid validity intervals reject',()=>{
  for(const mutate of [t=>t.repository='other',t=>t.verifierDigest='0'.repeat(64),t=>t.toolchainDigest='0'.repeat(64),t=>t.expiresAt='2026-01-01T00:00:00.000Z',t=>t.keys=[],t=>t.keys.push(t.keys[0]),t=>t.keys[0].revoked=true,t=>t.keys[0].role='author',t=>t.keys[0].principal='another-person',t=>t.keys[0].keyId='0'.repeat(64),t=>t.keys[0].publicKey+='=',t=>t.keys[0].notAfter='2026-01-02T00:00:00.000Z',t=>t.keys[0].notBefore='2026-01-02T00:00:00.000Z',t=>t.extra=true])assert.throws(()=>check(payload,change(trust,mutate)));
  for(const mutate of [p=>p.keyId='0'.repeat(64),p=>p.reviewer='author',p=>p.issuedAt='2026-01-03T00:00:00.000Z',p=>p.expiresAt='2026-01-01T00:00:00.000Z',p=>p.expiresAt='2026-01-10T00:00:00.000Z',p=>p.issuedAt='2026-02-31T00:00:00.000Z',p=>p.reviewedNA=['waived'],p=>p.reviewedRawDifferences=['anything'],p=>p.reason='',p=>p.extra=true])assert.throws(()=>check(change(payload,mutate)));
  const wrong=generateKeyPairSync('ed25519');assert.throws(()=>check(payload,trust,subject,wrong.privateKey),/signature/);
  const bytes=canonicalReviewBytes(payload),signature=sign(null,reviewSigningBytes(bytes),privateKey);signature[0]^=1;assert.throws(()=>checkReviewSignature(bytes,signature,canonicalReviewBytes(trust),subject,now));
  assert.throws(()=>checkReviewSignature(bytes,Buffer.alloc(63),canonicalReviewBytes(trust),subject,now));
  assert.throws(()=>checkReviewSignature(bytes,sign(null,bytes,privateKey),canonicalReviewBytes(trust),subject,now),/signature/);
});
test('canonical review input rejects duplicate keys, escaped aliases, malformed UTF-8, BOM, whitespace and limits',()=>{
  assert.deepEqual(parseCanonicalReview(canonicalReviewBytes({z:'😀',a:[1,true,null]})),{a:[1,true,null],z:'😀'});
  for(const input of ['{"x":1,"x":2}','{"x":1,"\\u0078":1}','{"z":1,"a":2}','{"a":1}\n',' {"a":1}','{"a":1.0}','{"a":-0}','{"a":9007199254740992}','{"a":"\\ud800"}','\ufeff{"a":1}'])assert.throws(()=>parseCanonicalReview(Buffer.from(input,'utf8')));
  assert.throws(()=>parseCanonicalReview(Buffer.from([0x22,0xc0,0x80,0x22])));assert.throws(()=>parseCanonicalReview(Buffer.alloc(256*1024+1)));
  assert.throws(()=>canonicalReviewBytes(Array(20001).fill(1)));let deep=null;for(let i=0;i<30;i++)deep=[deep];assert.throws(()=>canonicalReviewBytes(deep));
});
test('external review files reject repository-local, linked, nonregular and oversized locations; missing trust stays false',t=>{
  const dir=mkdtempSync(join(tmpdir(),'lira-synthetic-review-'));try{
    const repo=join(dir,'repo'),outside=join(dir,'owner');mkdirSync(repo);mkdirSync(outside);const good=join(outside,'trust.json'),bad=join(repo,'trust.json');writeFileSync(good,'{}');writeFileSync(bad,'{}');
    assert.equal(readExternalReviewFile(good,[repo]).toString(),'{}');assert.throws(()=>readExternalReviewFile(bad,[repo]),/inside repository/);assert.throws(()=>readExternalReviewFile('relative.json',[repo]));assert.throws(()=>readExternalReviewFile(outside,[repo]));assert.throws(()=>readExternalReviewFile(good,[repo],1));
    const linked=join(outside,'linked.json');try{linkSync(good,linked);assert.throws(()=>readExternalReviewFile(linked,[repo]),/linked/);}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Hardlink creation denied by OS; actual linked-file control unavailable here');}
    // Directory junction is available on Windows without symlink privilege;
    // elsewhere a normal directory symlink tests the same ancestor boundary.
    const alias=join(dir,'alias');try{symlinkSync(repo,alias,process.platform==='win32'?'junction':'dir');assert.throws(()=>readExternalReviewFile(join(alias,'trust.json'),[repo]));}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e;t.diagnostic('Directory link creation denied by OS; actual linked-directory control unavailable here');}
    const output=[],err=[];assert.equal(main(['verify','a'.repeat(40),join(outside,'absent.json'),good,linked],{out:x=>output.push(JSON.parse(x)),err:x=>err.push(x)}),1);assert.equal(output[0].caseEvidenceReady,false);assert.equal(output[0].releaseReady,null);assert.equal(output[0].variantCompletion,'unassessed');assert.equal(err.length,1);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
