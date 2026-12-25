import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Neither the previous receipts nor their scope may be silently altered.
// These are snapshots of measured results, not an execution attestation.
const read=(path,sha)=>{
  const raw=readFileSync(new URL('../'+path,import.meta.url));
  assert.equal(createHash('sha256').update(raw).digest('hex'),sha,path);
  return JSON.parse(raw);
};
const frozenOld=read('frozen/typescript-baseline.json','2a1c59d1f59bb70b74a833cdbd414ec8dccc7c67daaca0e75fd8fee441c91998');
const frozenCurrent=read('frozen/typescript-baseline-lira197.json','cc362fa47bea0792bcfd8f502452fd75a6aaabff0102460680785ba71b568016');
const corpusOld=read('fixtures/lira-189-corpus-baseline.json','46ef3cca280dc0d828f2a34936628c07d5dd017ef285e6a7dc01cefd7fbaaad1');
const corpusCurrent=read('fixtures/lira-189-corpus-lira197.json','5f821cdcefe72dab7f017bdff538694c2837bcdb9aab6c784407acf12f93f6fc');
const groupsOld=read('fixtures/lira-189-matrix-pinned-baseline.json','e7b06daea26db3dc99c2309c06d32cdb98f21cc9a22ac66840f3a568c5f87976');
const groupsCurrent=read('fixtures/lira-189-matrix-pinned-lira197.json','fba3f2f05e8af0c734fecfd292befc9888cf89baede58d74b6c77e52b59ebe90');

function frozenScope(current){
  const expected=structuredClone(frozenOld),expressions=expected.slices['vscode-arrays'].categories.expression;
  assert.deepEqual(expressions,{modeled:1384,opaque:0});
  expressions.modeled=1374; // Ten literal type roots no longer invent ten expression children.
  assert.deepEqual(current,expected);
}
const paths=['vscode-arrays/912bb683695358a54ae0c670461738984cbb5b95/src/vs/base/common/arrays.ts','vscode-arrays/912bb683695358a54ae0c670461738984cbb5b95/src/vs/base/common/arraysFind.ts'];
function corpusScope(current){
  assert.equal(current.length,48);assert.equal(corpusOld.length,48);
  const changed=[];
  for(let i=0;i<corpusOld.length;i++){
    const a=corpusOld[i],b=current[i];
    if(paths.includes(a.path)){
      assert.deepEqual({...b,digests:a.digests},a); // Input path and exact source SHA unchanged.
      assert.equal(b.digests.length,2);
      assert.ok(b.digests.every((x,j)=>/^[a-f0-9]{64}$/.test(x)&&x!==a.digests[j]));
      changed.push(a.path);
    }else assert.deepEqual(b,a);
  }
  assert.deepEqual(changed,paths);
}
function groupScope(current){
  assert.equal(current.groups.length,5);assert.equal(groupsOld.groups.length,5);
  assert.deepEqual({...current,groups:groupsOld.groups},groupsOld);
  const changed=[];
  for(let i=0;i<groupsOld.groups.length;i++){
    const a=groupsOld.groups[i],b=current.groups[i];
    if(a.id==='vscode-arrays'){
      const fields=['original','native','legacy','virtual'];
      const restored={...b};
      for(const field of fields){assert.match(b[field],/^[a-f0-9]{64}$/);assert.notEqual(b[field],a[field]);restored[field]=a[field];}
      assert.equal(b.native,b.legacy);
      assert.deepEqual(b.sourceResults.map(r=>r.name),a.sourceResults.map(r=>r.name));
      for(let j=0;j<a.sourceResults.length;j++){
        const src=b.sourceResults[j],old=a.sourceResults[j];
        assert.deepEqual({...src,native:old.native,legacy:old.legacy},old);
        assert.match(src.native,/^[a-f0-9]{64}$/);assert.equal(src.native,src.legacy);assert.notEqual(src.native,old.native);
      }
      restored.sourceResults=a.sourceResults;
      assert.deepEqual(restored,a); // Input digest and group identity remain exact.
      changed.push(a.id);
    }else assert.deepEqual(b,a);
  }
  assert.deepEqual(changed,['vscode-arrays']);
}
test('LIRA-197 successors preserve all prior raw records and change only signed-literal coverage and named observations',()=>{
  frozenScope(frozenCurrent);corpusScope(corpusCurrent);groupScope(groupsCurrent);
});
test('LIRA-197 evidence rejects changed source pins, unrelated coverage, omitted rows and altered group input and graph scope',()=>{
  const changed=(value,fn)=>{const copy=structuredClone(value);fn(copy);return copy;};
  for(const fn of [x=>x.slices['ky-merge'].categories.expression.modeled++,x=>x.slices['vscode-arrays'].categories.expression.opaque++,x=>delete x.slices['vscode-arrays'].nativeEvidence])assert.throws(()=>frozenScope(changed(frozenCurrent,fn)));
  for(const fn of [x=>x.pop(),x=>x[0].digests[0]='0'.repeat(64),x=>x.find(r=>r.path===paths[0]).sha256='0'.repeat(64),x=>x.find(r=>r.path===paths[0]).digests=corpusOld.find(r=>r.path===paths[0]).digests])assert.throws(()=>corpusScope(changed(corpusCurrent,fn)));
  for(const fn of [x=>x.groups.pop(),x=>x.groups[0].native='0'.repeat(64),x=>x.groups.find(g=>g.id==='vscode-arrays').inputs='0'.repeat(64),x=>x.groups.find(g=>g.id==='vscode-arrays').sourceResults.pop(),x=>x.groups.find(g=>g.id==='vscode-arrays').legacy='0'.repeat(64)])assert.throws(()=>groupScope(changed(groupsCurrent,fn)));
});
