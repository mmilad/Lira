import test from 'node:test';
import assert from 'node:assert/strict';
import {readVariantRegistry,validateVariantRegistry,reportVariantRegistry,checkedVariantRun,assertVariantSuccessorHistory,assertVariantSchema2History,assertVariantSchema3History,assertVariantSchema4History,assertVariantSchema5History,assertVariantSchema6History,assertVariantSchema7History,assertVariantSchema8History,assertVariantSchema9History,assertVariantSchema10History,assertVariantSchema11History,assertVariantSchema12History,assertVariantSchema13History,assertVariantSchema14History,assertVariantSchema15History,assertVariantSchema16History,assertVariantSchema17History,assertVariantSchema18History,assertVariantSchema19History,assertVariantSchema20History,assertVariantSchema21History,assertVariantSchema22History,assertVariantSchema23History,assertVariantSchema24History,assertVariantSchema25History,assertVariantSchema26History,assertVariantSchema27History,assertVariantSchema28History,assertVariantSchema29History,assertVariantSchema30History,assertVariantSchema31History,assertVariantSchema32History,assertVariantSchema33History,assertVariantSchema34History,assertVariantSchema35History,assertVariantSchema36History,assertVariantSchema37History,assertVariantSchema38History,assertVariantSchema39History,assertVariantSchema40History,assertVariantSchema41History,assertVariantSchema42History,assertVariantSchema43History,assertVariantSchema44History,assertVariantSchema45History,assertVariantSchema46History,assertVariantSchema47History,assertVariantSchema48History,assertVariantSchema49History,assertVariantSchema50History,assertVariantSchema51History,assertVariantSchema52History,assertVariantSchema53History,assertVariantSchema54History,assertVariantSchema55History,assertVariantSchema56History,assertVariantSchema57History,assertVariantSchema58History,variantDigest,variantHistoricalPins,main} from '../../tools/ts_variant_evidence.mjs';
import {manifest} from '../../tools/ts_feature_receipts.mjs';
const input=readVariantRegistry();
const mutate=fn=>{const x=structuredClone(input);fn(x);assert.ok(validateVariantRegistry(x).length);};

test('atomic registry declares exactly six scoped proofs but all 243 required variants remain unassessed',()=>{
  assert.deepEqual(validateVariantRegistry(input),[]);const report=reportVariantRegistry(input);
  assert.deepEqual([report.p0.length,report.concepts.length,report.mappedAssertions],[199,44,6]);
  assert.ok([...report.p0,...report.concepts].every(v=>v.assessment==='unassessed'));
  assert.equal(report.p0.find(v=>v.id==='MOD-03.cycles#runtime').declaredProofIds.length,2);
  assert.equal(report.registrySchemaVersion,59);assert.equal(report.previousPolicy.registryCommit,'e8b8686fee540ceba2aad64cf7087d963bec4119');assert.equal(report.caseEvidenceReady,false);assert.equal(report.releaseReady,null);assert.equal(report.independentReview,null);
  assert.equal(manifest.length,49);assert.equal(input.registry.mappings.filter(m=>m.oldReceiptCaseId!==null).length,1);
});
test('registry rejects unknown, dropped, duplicate, widened or forged assertion and pin data',()=>{
  const mutations=[
    r=>r.mappings.pop(),r=>r.mappings.push(r.mappings[0]),r=>r.mappings[0].id='unknown',r=>r.mappings[0].variantId='MOD-03.cycles#unknown',
    r=>r.mappings[0].axis='nativeAst',r=>r.mappings[0].oracleDigest='0'.repeat(64),r=>r.mappings[0].assertion='all cycles',r=>r.mappings[0].limitations='',
    r=>r.mappings[0].control='refusal',r=>r.mappings[0].test='unknown',r=>r.mappings[0].fixture.path='../decoy.test.mjs',r=>r.mappings[0].fixture.blob='0'.repeat(40),
    r=>r.baselineCommit='0'.repeat(40),r=>r.mappings[0].helperPins.pop(),r=>r.sharedPins.find(p=>p.path==='package-lock.json').blob='0'.repeat(40),
    r=>r.mappings[0].mode.target='ES5',r=>r.mappings[0].cache='frozen-six',r=>r.mappings[0].outputDigest='0'.repeat(64),r=>r.mappings[2].oldReceiptCaseId='API-03.host-isolation',
    r=>r.threshold='complete',r=>r.profile='other',r=>r.independentReview={verified:true},r=>r.mappings[0].assessment='complete',r=>r.mappings[0].skip=true,
  ];for(const fn of mutations)mutate(x=>fn(x.registry));
});
test('reviewed schema-41 successor retains exact schema-1 through schema-40 policies and rejects mismatched history',()=>{
  // The original historical test title is retained; reconstruct the new
  // schema-58 predecessor before running all unchanged older assertions.
  const current=input.registry,v58=structuredClone(current);v58.schemaVersion=58;delete v58.previousSchema58;
  assert.equal(current.previousSchema58.schemaVersion,58);
  assert.equal(current.previousSchema58.registryCommit,'179398a639b3ea958560bd1a6a93b53d58b0cc4a');
  assert.equal(current.previousSchema58.policyDigest,'0d62404e588ff5177195ba1390faab21eebb72b7775208f53e44f02b29590cb9');
  for(const {scope,proofId,...p} of current.previousSchema58.supersededPins){
    const pins=scope==='shared'?v58.sharedPins:v58.mappings.find(m=>m.id===proofId).helperPins;
    const successorPath=p.path==='api/typescript.mjs'?'api/typescript.mts':p.path==='api/index.mjs'?'api/index.mts':p.path;
    pins[pins.findIndex(x=>x.path===successorPath)]=p;
  }
  assert.equal(variantDigest(v58),'0d62404e588ff5177195ba1390faab21eebb72b7775208f53e44f02b29590cb9');
  const v57=structuredClone(v58);v57.schemaVersion=57;delete v57.previousSchema57;
  assert.deepEqual(current.previousSchema57,{"schemaVersion":57,"registryCommit":"c95a5ce4dc9241f9780ac7fbbd720b493914c7df","registryBlob":"13aa2946c76ae83bdb3f1237d6cb57778eadf0e4","policyDigest":"299c47836bb3c33a001b009d676929701f6fdb3f94c43cd0fcc0c21b457293c0","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"a92d323fa4c90b9a2bcb5cff2a9e88e825f93dd1","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"}]});
  for(const {proofId,...p} of current.previousSchema57.supersededPins){
    const pins=v57.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"722ca30d700f40b4394034784f94bef06f482117","originCommit":"faef795728c446ab1c8448b950c819b6185bbc8e"},{"path":"tools/bidirectional/dsl.mjs","blob":"75587e04c108d5c1a3e82455e98c56dbfdf8c332","originCommit":"faef795728c446ab1c8448b950c819b6185bbc8e"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v57),'299c47836bb3c33a001b009d676929701f6fdb3f94c43cd0fcc0c21b457293c0');
  assert.doesNotThrow(()=>assertVariantSchema57History(v57,current));assert.throws(()=>assertVariantSchema57History(current,current),/Historical schema-57/);
  assert.doesNotThrow(()=>assertVariantSchema58History(v58,current));assert.throws(()=>assertVariantSchema58History(current,current),/Historical schema-58/);
  for(const fn of [x=>delete x.previousSchema57,x=>x.previousSchema57.registryCommit='0'.repeat(40),x=>x.previousSchema57.registryBlob='0'.repeat(40),x=>x.previousSchema57.policyDigest='0'.repeat(64),x=>x.previousSchema57.manifestDigest='0'.repeat(64),x=>x.previousSchema57.supersededPins.pop(),x=>x.previousSchema57.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema57.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v56=structuredClone(v57);v56.schemaVersion=56;delete v56.previousSchema56;
  assert.deepEqual(current.previousSchema56,{"schemaVersion":56,"registryCommit":"bd5d5fd32af1327225161824ac37781f5926518d","registryBlob":"3f960652fb0d45a620416621a94b2430c84079c1","policyDigest":"562637f179aef9fe6fbfba76c6483948782c025311337c23293d6b0cf83dd8ea","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"d430240255974800cfdd2e43c7534dbc5124a908","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"}]});
  for(const {proofId,...p} of current.previousSchema56.supersededPins){
    const pins=v56.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"path":"tools/bidirectional/dsl.mjs","blob":"a92d323fa4c90b9a2bcb5cff2a9e88e825f93dd1","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v56),'562637f179aef9fe6fbfba76c6483948782c025311337c23293d6b0cf83dd8ea');
  assert.doesNotThrow(()=>assertVariantSchema56History(v56,current));assert.throws(()=>assertVariantSchema56History(current,current),/Historical schema-56/);
  for(const fn of [x=>delete x.previousSchema56,x=>x.previousSchema56.registryCommit='0'.repeat(40),x=>x.previousSchema56.registryBlob='0'.repeat(40),x=>x.previousSchema56.policyDigest='0'.repeat(64),x=>x.previousSchema56.manifestDigest='0'.repeat(64),x=>x.previousSchema56.supersededPins.pop(),x=>x.previousSchema56.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema56.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v55=structuredClone(v56);v55.schemaVersion=55;delete v55.previousSchema55;
  assert.deepEqual(current.previousSchema55,{"schemaVersion":55,"registryCommit":"43e006430a8d5dc40a56163d9c9eb94bf6bbc7e8","registryBlob":"f6a85d0dd7e840137870305af73a122e428fa0f8","policyDigest":"3b9f081f1472613e69463218a158b7747ba76dcbefc7fca31fb05e3b16296a61","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"56a514afe5a2631b60311d029d07ed0f8870564d","originCommit":"7494023d8b81676f20d3723ed15e08562fe43419"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"e091044fdf6a347e8315a73801eb23739e8ec58f","originCommit":"97a55aae3ec6003645e5e7c58bed5c5e625b9cf8"}]});
  for(const {proofId,...p} of current.previousSchema55.supersededPins){
    const pins=v55.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"path":"tools/emitters.mjs","blob":"2a1ced8c52c6e78fd9daf530503554aa36c4315f","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"path":"tools/bidirectional/dsl.mjs","blob":"d430240255974800cfdd2e43c7534dbc5124a908","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v55),'3b9f081f1472613e69463218a158b7747ba76dcbefc7fca31fb05e3b16296a61');
  assert.doesNotThrow(()=>assertVariantSchema55History(v55,current));assert.throws(()=>assertVariantSchema55History(current,current),/Historical schema-55/);
  for(const fn of [x=>delete x.previousSchema55,x=>x.previousSchema55.registryCommit='0'.repeat(40),x=>x.previousSchema55.registryBlob='0'.repeat(40),x=>x.previousSchema55.policyDigest='0'.repeat(64),x=>x.previousSchema55.manifestDigest='0'.repeat(64),x=>x.previousSchema55.supersededPins.pop(),x=>x.previousSchema55.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema55.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v54=structuredClone(v55);v54.schemaVersion=54;delete v54.previousSchema54;
  assert.deepEqual(current.previousSchema54,{"schemaVersion":54,"registryCommit":"791fe367d424e54a8dc636d05987d53f10617cb5","registryBlob":"b0954dab2650a950c42e8ca8ef2c5f2d0719860b","policyDigest":"2a6a66302444a6bd852a270a2c33abc36ba5b7d728b958bc72866b56dba64e2b","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"}]});
  for(const {proofId,...p} of current.previousSchema54.supersededPins){
    const pins=v54.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v54),'2a6a66302444a6bd852a270a2c33abc36ba5b7d728b958bc72866b56dba64e2b');
  assert.doesNotThrow(()=>assertVariantSchema54History(v54,current));assert.throws(()=>assertVariantSchema54History(current,current),/Historical schema-54/);
  for(const fn of [x=>delete x.previousSchema54,x=>x.previousSchema54.registryCommit='0'.repeat(40),x=>x.previousSchema54.registryBlob='0'.repeat(40),x=>x.previousSchema54.policyDigest='0'.repeat(64),x=>x.previousSchema54.manifestDigest='0'.repeat(64),x=>x.previousSchema54.supersededPins.pop(),x=>x.previousSchema54.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema54.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v53=structuredClone(v54);v53.schemaVersion=53;delete v53.previousSchema53;
  assert.deepEqual(current.previousSchema53,{"schemaVersion":53,"registryCommit":"c840bd2d50068b8ea64372518c0ec8e3aa5169b9","registryBlob":"2c61442dca7643a65487e5533275c24526950f2b","policyDigest":"d6a8b000d6a482359a94b1219aa6d9e44187e83a3185910912dd9a8ae0da8da0","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"}]});
  for(const {proofId,...p} of current.previousSchema53.supersededPins){
    const pins=v53.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v53),'d6a8b000d6a482359a94b1219aa6d9e44187e83a3185910912dd9a8ae0da8da0');
  assert.doesNotThrow(()=>assertVariantSchema53History(v53,current));assert.throws(()=>assertVariantSchema53History(current,current),/Historical schema-53/);
  for(const fn of [x=>delete x.previousSchema53,x=>x.previousSchema53.registryCommit='0'.repeat(40),x=>x.previousSchema53.registryBlob='0'.repeat(40),x=>x.previousSchema53.policyDigest='0'.repeat(64),x=>x.previousSchema53.manifestDigest='0'.repeat(64),x=>x.previousSchema53.supersededPins.pop(),x=>x.previousSchema53.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema53.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v52=structuredClone(v53);v52.schemaVersion=52;delete v52.previousSchema52;
  assert.deepEqual(current.previousSchema52,{"schemaVersion":52,"registryCommit":"8e20aca55bdf141110b79e0b3c94d8813d20855f","registryBlob":"bf230f3b8c68ec0122e3e38d235e8cbbe1123dea","policyDigest":"f247d582037267058d25a4f0df3e9261a075c2fa1a4358925484d23ce281efbc","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"}]});
  for(const {proofId,...p} of current.previousSchema52.supersededPins){
    const pins=v52.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v52),'f247d582037267058d25a4f0df3e9261a075c2fa1a4358925484d23ce281efbc');
  assert.doesNotThrow(()=>assertVariantSchema52History(v52,current));assert.throws(()=>assertVariantSchema52History(current,current),/Historical schema-52/);
  for(const fn of [x=>delete x.previousSchema52,x=>x.previousSchema52.registryCommit='0'.repeat(40),x=>x.previousSchema52.registryBlob='0'.repeat(40),x=>x.previousSchema52.policyDigest='0'.repeat(64),x=>x.previousSchema52.manifestDigest='0'.repeat(64),x=>x.previousSchema52.supersededPins.pop(),x=>x.previousSchema52.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema52.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v51=structuredClone(v52);v51.schemaVersion=51;delete v51.previousSchema51;
  assert.deepEqual(current.previousSchema51,{"schemaVersion":51,"registryCommit":"b092fbba203fd166002bdfe69575603608ead12a","registryBlob":"da2397b1274e8cb9a6c9e2d2736d6391ef25593f","policyDigest":"13cd736b053f6696e8d7389b664533f3f18b22893cf6accd4340cdb57076eacf","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"}]});
  for(const {proofId,...p} of current.previousSchema51.supersededPins){
    const pins=v51.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v51),'13cd736b053f6696e8d7389b664533f3f18b22893cf6accd4340cdb57076eacf');
  assert.doesNotThrow(()=>assertVariantSchema51History(v51,current));assert.throws(()=>assertVariantSchema51History(current,current),/Historical schema-51/);
  for(const fn of [x=>delete x.previousSchema51,x=>x.previousSchema51.registryCommit='0'.repeat(40),x=>x.previousSchema51.registryBlob='0'.repeat(40),x=>x.previousSchema51.policyDigest='0'.repeat(64),x=>x.previousSchema51.manifestDigest='0'.repeat(64),x=>x.previousSchema51.supersededPins.pop(),x=>x.previousSchema51.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema51.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v50=structuredClone(v51);v50.schemaVersion=50;delete v50.previousSchema50;
  assert.deepEqual(current.previousSchema50,{"schemaVersion":50,"registryCommit":"927a046e51b3bcb4838ebf42ecd229658339d792","registryBlob":"b0f1e7c74219e5f1d69ddb5e0299401d106961e9","policyDigest":"1efb8dc326a3c02a776569ae16314e8555b8f5a3073b9272afe40f04b491851c","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"}]});
  for(const {proofId,...p} of current.previousSchema50.supersededPins){
    const pins=v50.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v50),'1efb8dc326a3c02a776569ae16314e8555b8f5a3073b9272afe40f04b491851c');
  assert.doesNotThrow(()=>assertVariantSchema50History(v50,current));assert.throws(()=>assertVariantSchema50History(current,current),/Historical schema-50/);
  for(const fn of [x=>delete x.previousSchema50,x=>x.previousSchema50.registryCommit='0'.repeat(40),x=>x.previousSchema50.registryBlob='0'.repeat(40),x=>x.previousSchema50.policyDigest='0'.repeat(64),x=>x.previousSchema50.manifestDigest='0'.repeat(64),x=>x.previousSchema50.supersededPins.pop(),x=>x.previousSchema50.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema50.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v49=structuredClone(v50);v49.schemaVersion=49;delete v49.previousSchema49;
  assert.deepEqual(current.previousSchema49,{"schemaVersion":49,"registryCommit":"da143bbbf6718b391cbd584336783bdf81e6c09c","registryBlob":"4a07f0ff71a9e2d3ff1745a27e91a64143c39f8c","policyDigest":"6ac767b2eeb813e8f1eac68c4418e47d48df7d2aa66c748df5188b0ec71a000d","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"855a751f315d4291d27554a3dee915b740c25edb","originCommit":"48a31a67c3a910b393b30791b684becde5791106"}]});
  for(const {proofId,...p} of current.previousSchema49.supersededPins){
    const pins=v49.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/dsl.mjs","blob":"e091044fdf6a347e8315a73801eb23739e8ec58f","originCommit":"97a55aae3ec6003645e5e7c58bed5c5e625b9cf8"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v49),'6ac767b2eeb813e8f1eac68c4418e47d48df7d2aa66c748df5188b0ec71a000d');
  assert.doesNotThrow(()=>assertVariantSchema49History(v49,current));assert.throws(()=>assertVariantSchema49History(current,current),/Historical schema-49/);
  for(const fn of [x=>delete x.previousSchema49,x=>x.previousSchema49.registryCommit='0'.repeat(40),x=>x.previousSchema49.registryBlob='0'.repeat(40),x=>x.previousSchema49.policyDigest='0'.repeat(64),x=>x.previousSchema49.manifestDigest='0'.repeat(64),x=>x.previousSchema49.supersededPins.pop(),x=>x.previousSchema49.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema49.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v48=structuredClone(v49);v48.schemaVersion=48;delete v48.previousSchema48;
  assert.deepEqual(current.previousSchema48,{"schemaVersion":48,"registryCommit":"5adc248d073543074e015bc54b90f92f1bdb801d","registryBlob":"04b650116abd65043a81b42aa4dc0f9a8e63f990","policyDigest":"5163b23db544e2cc4a087237f96a6f11b7535c43083f19ad03cc176b219d7075","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"124eb878ca060e9529953ece00d74f4a74d09771","originCommit":"db157b2f4f68e5fcb120f04691c982d6d703a517"}]});
  for(const {proofId,...p} of current.previousSchema48.supersededPins){
    const pins=v48.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/dsl.mjs","blob":"855a751f315d4291d27554a3dee915b740c25edb","originCommit":"48a31a67c3a910b393b30791b684becde5791106"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v48),'5163b23db544e2cc4a087237f96a6f11b7535c43083f19ad03cc176b219d7075');
  assert.doesNotThrow(()=>assertVariantSchema48History(v48,current));assert.throws(()=>assertVariantSchema48History(current,current),/Historical schema-48/);
  for(const fn of [x=>delete x.previousSchema48,x=>x.previousSchema48.registryCommit='0'.repeat(40),x=>x.previousSchema48.registryBlob='0'.repeat(40),x=>x.previousSchema48.policyDigest='0'.repeat(64),x=>x.previousSchema48.manifestDigest='0'.repeat(64),x=>x.previousSchema48.supersededPins.pop(),x=>x.previousSchema48.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema48.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v47=structuredClone(v48);v47.schemaVersion=47;delete v47.previousSchema47;
  assert.deepEqual(current.previousSchema47,{"schemaVersion":47,"registryCommit":"2299eed25510d9168064798743598fd1c0b89de8","registryBlob":"348a82514d7c2d758080d904f78bb3d19857ad16","policyDigest":"010500fa6ab60532544272eca9a2e1d1f944d8a7c28ba0180dcc81ee5e241c91","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"e4c87cff9bfb86e42a3ad207daaca35ab4e2b7b6","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}]});
  for(const {proofId,...p} of current.previousSchema47.supersededPins){
    const pins=v47.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/dsl.mjs","blob":"124eb878ca060e9529953ece00d74f4a74d09771","originCommit":"db157b2f4f68e5fcb120f04691c982d6d703a517"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v47),'010500fa6ab60532544272eca9a2e1d1f944d8a7c28ba0180dcc81ee5e241c91');
  assert.doesNotThrow(()=>assertVariantSchema47History(v47,current));assert.throws(()=>assertVariantSchema47History(current,current),/Historical schema-47/);
  for(const fn of [x=>delete x.previousSchema47,x=>x.previousSchema47.registryCommit='0'.repeat(40),x=>x.previousSchema47.registryBlob='0'.repeat(40),x=>x.previousSchema47.policyDigest='0'.repeat(64),x=>x.previousSchema47.manifestDigest='0'.repeat(64),x=>x.previousSchema47.supersededPins.pop(),x=>x.previousSchema47.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema47.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v46=structuredClone(v47);v46.schemaVersion=46;delete v46.previousSchema46;
  assert.deepEqual(current.previousSchema46,{"schemaVersion":46,"registryCommit":"dcda5f830aee3f238fcdcdc0fbb08761375cdc2e","registryBlob":"b5ee7cdc6e1afc17fefc1219dc9ca3b7e02fac22","policyDigest":"0c5309f9f65e14751650ab74803b0beb23b4e74df64340aea0159b6b36ac9dcc","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"f2402f7c2c69a83cef7f4b2e88831f0da7951d37","originCommit":"32fa0fa51519ef1ee7171c62e2e27bfb14701eea"}]});
  for(const {proofId,...p} of current.previousSchema46.supersededPins){
    const pins=v46.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/emitters.mjs","blob":"56a514afe5a2631b60311d029d07ed0f8870564d","originCommit":"7494023d8b81676f20d3723ed15e08562fe43419"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v46),'0c5309f9f65e14751650ab74803b0beb23b4e74df64340aea0159b6b36ac9dcc');
  assert.doesNotThrow(()=>assertVariantSchema46History(v46,current));assert.throws(()=>assertVariantSchema46History(current,current),/Historical schema-46/);
  for(const fn of [x=>delete x.previousSchema46,x=>x.previousSchema46.registryCommit='0'.repeat(40),x=>x.previousSchema46.registryBlob='0'.repeat(40),x=>x.previousSchema46.policyDigest='0'.repeat(64),x=>x.previousSchema46.manifestDigest='0'.repeat(64),x=>x.previousSchema46.supersededPins.pop(),x=>x.previousSchema46.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema46.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v45=structuredClone(v46);v45.schemaVersion=45;delete v45.previousSchema45;
  assert.deepEqual(current.previousSchema45,{"schemaVersion":45,"registryCommit":"a522c5d84c886ca20eaabf5fe6e371e49e4b0d48","registryBlob":"8ff14465a59b0e78d0deee5f8341bd83f25bb683","policyDigest":"52524ff4108979d0f8869595a3b1d13efebf41c916baaa87a28000109848aa5c","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"4db4644922e623e47c7adbc6144aafeaf9aa9ea7","originCommit":"096196b25998802147c4d16326e3497194d44e7f"}]});
  for(const {proofId,...p} of current.previousSchema45.supersededPins){
    const pins=v45.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/emitters.mjs","blob":"f2402f7c2c69a83cef7f4b2e88831f0da7951d37","originCommit":"32fa0fa51519ef1ee7171c62e2e27bfb14701eea"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v45),'52524ff4108979d0f8869595a3b1d13efebf41c916baaa87a28000109848aa5c');
  assert.doesNotThrow(()=>assertVariantSchema45History(v45,current));assert.throws(()=>assertVariantSchema45History(current,current),/Historical schema-45/);
  for(const fn of [x=>delete x.previousSchema45,x=>x.previousSchema45.registryCommit='0'.repeat(40),x=>x.previousSchema45.registryBlob='0'.repeat(40),x=>x.previousSchema45.policyDigest='0'.repeat(64),x=>x.previousSchema45.manifestDigest='0'.repeat(64),x=>x.previousSchema45.supersededPins.pop(),x=>x.previousSchema45.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema45.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v44=structuredClone(v45);v44.schemaVersion=44;delete v44.previousSchema44;
  assert.deepEqual(current.previousSchema44,{"schemaVersion":44,"registryCommit":"2cfaca208f49572882cadbc7e7744ae5549de1a1","registryBlob":"95a4acc07b788842741cd09721e9552a441d3e41","policyDigest":"9455e3e0a9c14028482511eed145d005e594ec59134de74e60058f549d6f38df","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"a3079d3c7c65f4f01da7fb975f1861b7e7824bf3","originCommit":"b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78"}]});
  for(const {proofId,...p} of current.previousSchema44.supersededPins){
    const pins=v44.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/emitters.mjs","blob":"4db4644922e623e47c7adbc6144aafeaf9aa9ea7","originCommit":"096196b25998802147c4d16326e3497194d44e7f"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v44),'9455e3e0a9c14028482511eed145d005e594ec59134de74e60058f549d6f38df');
  assert.doesNotThrow(()=>assertVariantSchema44History(v44,current));assert.throws(()=>assertVariantSchema44History(current,current),/Historical schema-44/);
  for(const fn of [x=>delete x.previousSchema44,x=>x.previousSchema44.registryCommit='0'.repeat(40),x=>x.previousSchema44.registryBlob='0'.repeat(40),x=>x.previousSchema44.policyDigest='0'.repeat(64),x=>x.previousSchema44.manifestDigest='0'.repeat(64),x=>x.previousSchema44.supersededPins.pop(),x=>x.previousSchema44.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema44.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v43=structuredClone(v44);v43.schemaVersion=43;delete v43.previousSchema43;
  assert.deepEqual(current.previousSchema43,{"schemaVersion":43,"registryCommit":"6253deaf89bbbf75b62a99687eb450be59a9f3bb","registryBlob":"33acb765a278419a1a0c01bd690a8b6d81161632","policyDigest":"e36ac91fe44bc4b266a76754a3fcc8e07bb5ba9566f0d4fd4f5126144f22cfb1","manifestVersion":16,"manifestDigest":"ffb453e264770922a8f7d535ff3fd79bd0979ba9efb09fd679bfaa0d4f6192cd","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"03a20c52857a545d191e8a9e488bd93211ffdb43","originCommit":"0642a1c19bc6816d4158a63633143f6e9e975b17"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"96c1b5d2c06f7c82a54e7153ad18a07c51d85537","originCommit":"95825c795344115d104e7d2f787524ef938101d3"}]});
  for(const {scope,proofId,...p} of current.previousSchema43.supersededPins){
    const pins=scope==='shared'?v43.sharedPins:v43.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/ts_feature_receipts.mjs","blob":"2a41c3ff71211a3caf4570e5aa2cd53af6f54327","originCommit":"64d75176119aebbb566fa6c9ba7b7e841ef178e0"},{"path":"tools/emitters.mjs","blob":"a3079d3c7c65f4f01da7fb975f1861b7e7824bf3","originCommit":"b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v43),'e36ac91fe44bc4b266a76754a3fcc8e07bb5ba9566f0d4fd4f5126144f22cfb1');
  assert.doesNotThrow(()=>assertVariantSchema43History(v43,current));assert.throws(()=>assertVariantSchema43History(current,current),/Historical schema-43/);
  for(const fn of [x=>delete x.previousSchema43,x=>x.previousSchema43.registryCommit='0'.repeat(40),x=>x.previousSchema43.registryBlob='0'.repeat(40),x=>x.previousSchema43.policyDigest='0'.repeat(64),x=>x.previousSchema43.manifestDigest='0'.repeat(64),x=>x.previousSchema43.supersededPins.pop(),x=>x.previousSchema43.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {scope,proofId,path} of current.previousSchema43.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=scope==='shared'?data.registry.sharedPins:data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v42=structuredClone(v43);v42.schemaVersion=42;delete v42.previousSchema42;
  assert.deepEqual(current.previousSchema42,{"schemaVersion":42,"registryCommit":"3b0a9e920bc4b22f0eb1a04fdbfe715629982184","registryBlob":"5bc77c47078efe94a759f2979e67801e15a948c3","policyDigest":"628b302014c749467e782efb6548a486d9aca9b0204f13c9ad7417b791b139bf","manifestVersion":15,"manifestDigest":"84df912934ee44a38fdf4d74caa65029b1fb4319993c781e94f07a306151e62a","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"fad3017104de389b79ad47b99aa1aaeaf7da853d","originCommit":"d0faca6f0bc2e5ec4f2a7d3a8464b4aa6b755e8f"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"67feb3894f406001f669de1528875344806c586d","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"proofId":"trivia-line-gap","path":"tools/ts_project_gate.mjs","blob":"fb7d0d8aca97296814a4cd83e3bc098d12692c94","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}]});
  for(const {scope,proofId,...p} of current.previousSchema42.supersededPins){
    const pins=scope==='shared'?v42.sharedPins:v42.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/ts_feature_receipts.mjs","blob":"03a20c52857a545d191e8a9e488bd93211ffdb43","originCommit":"0642a1c19bc6816d4158a63633143f6e9e975b17"},{"path":"tools/emitters.mjs","blob":"96c1b5d2c06f7c82a54e7153ad18a07c51d85537","originCommit":"95825c795344115d104e7d2f787524ef938101d3"},{"path":"tools/ts_project_gate.mjs","blob":"f6ca7ab80e9e1f3b6ae2ffb3d835b6adb90f7c6a","originCommit":"95825c795344115d104e7d2f787524ef938101d3"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v42),'628b302014c749467e782efb6548a486d9aca9b0204f13c9ad7417b791b139bf');
  assert.doesNotThrow(()=>assertVariantSchema42History(v42,current));assert.throws(()=>assertVariantSchema42History(current,current),/Historical schema-42/);
  for(const fn of [x=>delete x.previousSchema42,x=>x.previousSchema42.registryCommit='0'.repeat(40),x=>x.previousSchema42.registryBlob='0'.repeat(40),x=>x.previousSchema42.policyDigest='0'.repeat(64),x=>x.previousSchema42.manifestDigest='0'.repeat(64),x=>x.previousSchema42.supersededPins.pop(),x=>x.previousSchema42.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {scope,proofId,path} of current.previousSchema42.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=scope==='shared'?data.registry.sharedPins:data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v41=structuredClone(v42);v41.schemaVersion=41;delete v41.previousSchema41;
  assert.deepEqual(current.previousSchema41,{"schemaVersion":41,"registryCommit":"29f99a4def6a3dcc6ada54706d8e4ac6f7ea28c1","registryBlob":"33fc714d87a710811bdd8cf4598e57bbd8d69d11","policyDigest":"26d4d27f5fb2151a513c23299881625220e5f7b471c3b79cc2047f2b6d24502d","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"e55c0eb9f861f4464e7b78d79b29643c64bcf83f","originCommit":"df444c79829428ddac0792f85b552a57feda2512"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"6415ff5a903b7ada96c4d42a706e8a7468291c82"},{"proofId":"trivia-line-gap","path":"tools/ts_project_gate.mjs","blob":"5e731737c53a01ebc5ccac77959abb1ec9aa5954"}]});
  for(const {scope,proofId,...p} of current.previousSchema41.supersededPins){
    const pins=scope==='shared'?v41.sharedPins:v41.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/ts_feature_receipts.mjs","blob":"fad3017104de389b79ad47b99aa1aaeaf7da853d","originCommit":"d0faca6f0bc2e5ec4f2a7d3a8464b4aa6b755e8f"},{"path":"tools/bidirectional/dsl.mjs","blob":"e4c87cff9bfb86e42a3ad207daaca35ab4e2b7b6","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"},{"path":"tools/ts_project_gate.mjs","blob":"fb7d0d8aca97296814a4cd83e3bc098d12692c94","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v41),'26d4d27f5fb2151a513c23299881625220e5f7b471c3b79cc2047f2b6d24502d');
  assert.doesNotThrow(()=>assertVariantSchema41History(v41,current));assert.throws(()=>assertVariantSchema41History(current,current),/Historical schema-41/);
  for(const fn of [x=>delete x.previousSchema41,x=>x.previousSchema41.registryBlob='0'.repeat(40),x=>x.previousSchema41.policyDigest='0'.repeat(64),x=>x.previousSchema41.manifestDigest='0'.repeat(64),x=>x.previousSchema41.supersededPins.pop(),x=>x.previousSchema41.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {scope,proofId,path} of current.previousSchema41.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{
    const pins=scope==='shared'?data.registry.sharedPins:data.registry.mappings.find(m=>m.id===proofId).helperPins;pins.find(p=>p.path===path)[field]='0'.repeat(40);
  });
  const v40=structuredClone(v41);v40.schemaVersion=40;delete v40.previousSchema40;
  for(const {proofId,...p} of current.previousSchema40.supersededPins){
    const pins=v40.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v40),'e4aadec5fef3070c69d39c28b1ced7b83d5efb8b3ae81f9ca27ba77c4c9a5606');
  assert.doesNotThrow(()=>assertVariantSchema40History(v40,current));
  assert.throws(()=>assertVariantSchema40History(current,current),/Historical schema-40/);
  assert.deepEqual(current.previousSchema40,{"schemaVersion":40,"registryCommit":"3549b6ed8bd242721212be49604387aca570259b","registryBlob":"89fc94dbf596026d052a2ebe7bbfafeacbc776b9","policyDigest":"e4aadec5fef3070c69d39c28b1ced7b83d5efb8b3ae81f9ca27ba77c4c9a5606","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"}]});
  for(const fn of [x=>delete x.previousSchema40,x=>x.previousSchema40.registryBlob='0'.repeat(40),x=>x.previousSchema40.policyDigest='0'.repeat(64),x=>x.previousSchema40.manifestDigest='0'.repeat(64),x=>x.previousSchema40.supersededPins.pop(),x=>x.previousSchema40.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema40.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema40.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v39=structuredClone(v40);v39.schemaVersion=39;delete v39.previousSchema39;
  for(const {proofId,...p} of current.previousSchema39.supersededPins){
    const pins=v39.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v39),'369fdeb63291593247614d87d2189052892cd45b09c39896d20ea169d4796e9b');
  assert.doesNotThrow(()=>assertVariantSchema39History(v39,current));
  assert.throws(()=>assertVariantSchema39History(current,current),/Historical schema-39/);
  assert.deepEqual(current.previousSchema39,{"schemaVersion":39,"registryCommit":"046d113b47d6e0daf91f000067fccdc74d215334","registryBlob":"31712f8411f6bfdf86b4bf0e7896206499cdc169","policyDigest":"369fdeb63291593247614d87d2189052892cd45b09c39896d20ea169d4796e9b","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"}]});
  for(const fn of [x=>delete x.previousSchema39,x=>x.previousSchema39.registryBlob='0'.repeat(40),x=>x.previousSchema39.policyDigest='0'.repeat(64),x=>x.previousSchema39.manifestDigest='0'.repeat(64),x=>x.previousSchema39.supersededPins.pop(),x=>x.previousSchema39.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema39.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema39.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v38=structuredClone(v39);v38.schemaVersion=38;delete v38.previousSchema38;
  for(const {proofId,...p} of current.previousSchema38.supersededPins){
    const pins=v38.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v38),'63aa1fbcc690006fb44bc56c092ea6ada186cd7496f3f48023ace0e2b835cfa1');
  assert.doesNotThrow(()=>assertVariantSchema38History(v38,current));
  assert.throws(()=>assertVariantSchema38History(current,current),/Historical schema-38/);
  assert.deepEqual(current.previousSchema38,{"schemaVersion":38,"registryCommit":"e0ab1208b208bd0d045de071cdb9dec6b944719d","registryBlob":"065595850101f5586ef87b2ee4e9c659241d5742","policyDigest":"63aa1fbcc690006fb44bc56c092ea6ada186cd7496f3f48023ace0e2b835cfa1","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"}]});
  for(const fn of [x=>delete x.previousSchema38,x=>x.previousSchema38.registryBlob='0'.repeat(40),x=>x.previousSchema38.policyDigest='0'.repeat(64),x=>x.previousSchema38.manifestDigest='0'.repeat(64),x=>x.previousSchema38.supersededPins.pop(),x=>x.previousSchema38.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema38.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema38.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v37=structuredClone(v38);v37.schemaVersion=37;delete v37.previousSchema37;
  for(const {proofId,...p} of current.previousSchema37.supersededPins){
    const pins=v37.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"path":"tools/emitters.mjs","blob":"67feb3894f406001f669de1528875344806c586d","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v37),'dfc66b2c33cf0fbe119c32b2aa285c558f5174e1338546ff594e1e4b1f8b5dfd');
  assert.doesNotThrow(()=>assertVariantSchema37History(v37,current));
  assert.throws(()=>assertVariantSchema37History(current,current),/Historical schema-37/);
  assert.deepEqual(current.previousSchema37,{"schemaVersion":37,"registryCommit":"5619a3134bbc04c350a9013fb34b15e7c44bac22","registryBlob":"2ff921cf069379325043b598a6e8438d1e827ddf","policyDigest":"dfc66b2c33cf0fbe119c32b2aa285c558f5174e1338546ff594e1e4b1f8b5dfd","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"540649ecd9d826ddf23b603b1db26dafd43354e7","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}]});
  for(const fn of [x=>delete x.previousSchema37,x=>x.previousSchema37.registryBlob='0'.repeat(40),x=>x.previousSchema37.policyDigest='0'.repeat(64),x=>x.previousSchema37.manifestDigest='0'.repeat(64),x=>x.previousSchema37.supersededPins.pop(),x=>x.previousSchema37.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema37.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema37.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema37.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema37.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v36=structuredClone(v37);v36.schemaVersion=36;delete v36.previousSchema36;
  for(const {proofId,...p} of current.previousSchema36.supersededPins){
    const pins=v36.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v36),'2b4964efc3a1a3b1d3b9109b99a36be91a37a3306b2c8785c6d9bcf1b356c157');
  assert.doesNotThrow(()=>assertVariantSchema36History(v36,current));
  assert.throws(()=>assertVariantSchema36History(current,current),/Historical schema-36/);
  assert.deepEqual(current.previousSchema36,{"schemaVersion":36,"registryCommit":"8e220e516b574443eb2c329fec4302e2a648d45c","registryBlob":"1490dcf2f781844466a195e141c591c87c1c149e","policyDigest":"2b4964efc3a1a3b1d3b9109b99a36be91a37a3306b2c8785c6d9bcf1b356c157","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}]});
  for(const fn of [x=>delete x.previousSchema36,x=>x.previousSchema36.registryBlob='0'.repeat(40),x=>x.previousSchema36.policyDigest='0'.repeat(64),x=>x.previousSchema36.manifestDigest='0'.repeat(64),x=>x.previousSchema36.supersededPins.pop(),x=>x.previousSchema36.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema36.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema36.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v35=structuredClone(v36);v35.schemaVersion=35;delete v35.previousSchema35;
  for(const {proofId,...p} of current.previousSchema35.supersededPins){
    const pins=v35.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"},{"path":"tools/emitters.mjs","blob":"540649ecd9d826ddf23b603b1db26dafd43354e7","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v35),'459eca1f9e501955e57c8346101e8bd23530f0b93953e067e77460eaa428ffc3');
  assert.doesNotThrow(()=>assertVariantSchema35History(v35,current));
  assert.throws(()=>assertVariantSchema35History(current,current),/Historical schema-35/);
  assert.deepEqual(current.previousSchema35,{"schemaVersion":35,"registryCommit":"805d273952f4bc64512f4391968dee401aa34e1b","registryBlob":"7efdbbbc39355f37171bd3c15a5b438550ebd8e1","policyDigest":"459eca1f9e501955e57c8346101e8bd23530f0b93953e067e77460eaa428ffc3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"f8f800eff95f4f22e7f24ff99f61aaa97835591e","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}]});
  for(const fn of [x=>delete x.previousSchema35,x=>x.previousSchema35.registryBlob='0'.repeat(40),x=>x.previousSchema35.policyDigest='0'.repeat(64),x=>x.previousSchema35.manifestDigest='0'.repeat(64),x=>x.previousSchema35.supersededPins.pop(),x=>x.previousSchema35.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema35.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema35.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema35.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema35.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v34=structuredClone(v35);v34.schemaVersion=34;delete v34.previousSchema34;
  for(const {proofId,...p} of current.previousSchema34.supersededPins){
    const pins=v34.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v34),'62b2bb1aa22103b228cff6b8784c934901d2ca67f76a9812a430feaf9731a91c');
  assert.doesNotThrow(()=>assertVariantSchema34History(v34,current));
  assert.throws(()=>assertVariantSchema34History(current,current),/Historical schema-34/);
  assert.deepEqual(current.previousSchema34,{"schemaVersion":34,"registryCommit":"5d8431458a36e4dc850979fe3bef56b03c78139a","registryBlob":"4a64ab9afe71a9e84e1787172325e8d40fa56c92","policyDigest":"62b2bb1aa22103b228cff6b8784c934901d2ca67f76a9812a430feaf9731a91c","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}]});
  for(const fn of [x=>delete x.previousSchema34,x=>x.previousSchema34.registryBlob='0'.repeat(40),x=>x.previousSchema34.policyDigest='0'.repeat(64),x=>x.previousSchema34.manifestDigest='0'.repeat(64),x=>x.previousSchema34.supersededPins.pop(),x=>x.previousSchema34.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema34.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema34.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v33=structuredClone(v34);v33.schemaVersion=33;delete v33.previousSchema33;
  for(const {proofId,...p} of current.previousSchema33.supersededPins){
    const pins=v33.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"},{"path":"tools/emitters.mjs","blob":"f8f800eff95f4f22e7f24ff99f61aaa97835591e","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v33),'ed13ab3d251150bd9e76bee49809ae64e069fe27c420a466f628e095e3d556d3');
  assert.doesNotThrow(()=>assertVariantSchema33History(v33,current));
  assert.throws(()=>assertVariantSchema33History(current,current),/Historical schema-33/);
  assert.deepEqual(current.previousSchema33,{"schemaVersion":33,"registryCommit":"a4a7f55e0a3ddf41f43e4fb2143cf33a7da792d9","registryBlob":"01d4df0d62be39837e2094f8a81a6ea8d466e7fa","policyDigest":"ed13ab3d251150bd9e76bee49809ae64e069fe27c420a466f628e095e3d556d3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"dad9d6a8f347661ff7eb4da7f99b4d0d2d7eba41","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"}]});
  for(const fn of [x=>delete x.previousSchema33,x=>x.previousSchema33.registryBlob='0'.repeat(40),x=>x.previousSchema33.policyDigest='0'.repeat(64),x=>x.previousSchema33.manifestDigest='0'.repeat(64),x=>x.previousSchema33.supersededPins.pop(),x=>x.previousSchema33.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema33.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema33.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema33.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema33.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v32=structuredClone(v33);v32.schemaVersion=32;delete v32.previousSchema32;
  for(const {proofId,...p} of current.previousSchema32.supersededPins){
    const pins=v32.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"path":"tools/emitters.mjs","blob":"dad9d6a8f347661ff7eb4da7f99b4d0d2d7eba41","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v32),'7309ca6461e93eb0becd4ec0911f5c79160ebb0d337a275b4b9739a355747922');
  assert.doesNotThrow(()=>assertVariantSchema32History(v32,current));
  assert.throws(()=>assertVariantSchema32History(current,current),/Historical schema-32/);
  assert.deepEqual(current.previousSchema32,{"schemaVersion":32,"registryCommit":"62fc68d9d5f8bf121107f95cea4f6a9884db6628","registryBlob":"99fa54dffe7a355ffb5485aa52b3f92da72cbe9b","policyDigest":"7309ca6461e93eb0becd4ec0911f5c79160ebb0d337a275b4b9739a355747922","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"681b016bd9c813543772526ef1874493a9d8c4b1","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"}]});
  for(const fn of [x=>delete x.previousSchema32,x=>x.previousSchema32.registryBlob='0'.repeat(40),x=>x.previousSchema32.policyDigest='0'.repeat(64),x=>x.previousSchema32.manifestDigest='0'.repeat(64),x=>x.previousSchema32.supersededPins.pop(),x=>x.previousSchema32.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema32.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema32.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema32.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema32.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v31=structuredClone(v32);v31.schemaVersion=31;delete v31.previousSchema31;
  for(const {proofId,...p} of current.previousSchema31.supersededPins){
    const pins=v31.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"path":"tools/emitters.mjs","blob":"681b016bd9c813543772526ef1874493a9d8c4b1","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v31),'fac15584db87a10e6423b225a4fd2aa5b83586d8aeceace5f43ef52418c69b7f');
  assert.doesNotThrow(()=>assertVariantSchema31History(v31,current));
  assert.throws(()=>assertVariantSchema31History(current,current),/Historical schema-31/);
  assert.deepEqual(current.previousSchema31,{"schemaVersion":31,"registryCommit":"41619b7c67e78eb4cc1b3ab5e975d42f0ebc148c","registryBlob":"3df7264b779c9e815f32cf3184c115e851591a98","policyDigest":"fac15584db87a10e6423b225a4fd2aa5b83586d8aeceace5f43ef52418c69b7f","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"b281e92e5b57ebeb3ae0c9e9d250ab2954682f05","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"}]});
  for(const fn of [x=>delete x.previousSchema31,x=>x.previousSchema31.registryBlob='0'.repeat(40),x=>x.previousSchema31.policyDigest='0'.repeat(64),x=>x.previousSchema31.manifestDigest='0'.repeat(64),x=>x.previousSchema31.supersededPins.pop(),x=>x.previousSchema31.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema31.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema31.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema31.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema31.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v30=structuredClone(v31);v30.schemaVersion=30;delete v30.previousSchema30;
  for(const {proofId,...p} of current.previousSchema30.supersededPins){
    const pins=v30.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"path":"tools/emitters.mjs","blob":"b281e92e5b57ebeb3ae0c9e9d250ab2954682f05","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v30),'88b8ffc09317829fcaa38812927f718a62108fe5800e5d67212dadc529b4b0d8');
  assert.doesNotThrow(()=>assertVariantSchema30History(v30,current));
  assert.throws(()=>assertVariantSchema30History(current,current),/Historical schema-30/);
  assert.deepEqual(current.previousSchema30,{"schemaVersion":30,"registryCommit":"1db26be05311f59373ee6b520f79f4c862233643","registryBlob":"dc30741fd434d27779b3b63139c235531404a777","policyDigest":"88b8ffc09317829fcaa38812927f718a62108fe5800e5d67212dadc529b4b0d8","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"029fe70f6a7306cdfdabbb8e6ac224ea51112e8a","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"}]});
  for(const fn of [x=>delete x.previousSchema30,x=>x.previousSchema30.registryBlob='0'.repeat(40),x=>x.previousSchema30.policyDigest='0'.repeat(64),x=>x.previousSchema30.manifestDigest='0'.repeat(64),x=>x.previousSchema30.supersededPins.pop(),x=>x.previousSchema30.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema30.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema30.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema30.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema30.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v29=structuredClone(v30);v29.schemaVersion=29;delete v29.previousSchema29;
  for(const {proofId,...p} of current.previousSchema29.supersededPins){
    const pins=v29.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"path":"tools/emitters.mjs","blob":"029fe70f6a7306cdfdabbb8e6ac224ea51112e8a","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v29),'ba68d1b56a27f20618e675f2c9fa353d446688c957033958ae315d421af6b775');
  assert.doesNotThrow(()=>assertVariantSchema29History(v29,current));
  assert.throws(()=>assertVariantSchema29History(current,current),/Historical schema-29/);
  assert.deepEqual(current.previousSchema29,{"schemaVersion":29,"registryCommit":"ea1a806fbfc310dd7e9818d87c47cd3d7b917616","registryBlob":"0776a028547a651e2e6737edfe79a5d815dacb23","policyDigest":"ba68d1b56a27f20618e675f2c9fa353d446688c957033958ae315d421af6b775","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"e9af4eb3144f69defba64fc594b5aca1c6d336de","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"}]});
  for(const fn of [x=>delete x.previousSchema29,x=>x.previousSchema29.registryBlob='0'.repeat(40),x=>x.previousSchema29.policyDigest='0'.repeat(64),x=>x.previousSchema29.manifestDigest='0'.repeat(64),x=>x.previousSchema29.supersededPins.pop(),x=>x.previousSchema29.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema29.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema29.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema29.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema29.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v28=structuredClone(v29);v28.schemaVersion=28;delete v28.previousSchema28;
  for(const {proofId,...p} of current.previousSchema28.supersededPins){
    const pins=v28.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"path":"tools/emitters.mjs","blob":"e9af4eb3144f69defba64fc594b5aca1c6d336de","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v28),'ea93e1c273ab4e61c77b990ae6a00ee823b639955af02d3ff458e4312f0965b6');
  assert.doesNotThrow(()=>assertVariantSchema28History(v28,current));
  assert.throws(()=>assertVariantSchema28History(current,current),/Historical schema-28/);
  assert.deepEqual(current.previousSchema28,{"schemaVersion":28,"registryCommit":"b14950f01b731ce26b52db12e0223c5087eed129","registryBlob":"007c9102b40aac412e95e61dfb4db047404238a4","policyDigest":"ea93e1c273ab4e61c77b990ae6a00ee823b639955af02d3ff458e4312f0965b6","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"87d608c0b9dcf0aa0fc1a13502e4166c2ea49fbf","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"}]});
  for(const fn of [x=>delete x.previousSchema28,x=>x.previousSchema28.registryBlob='0'.repeat(40),x=>x.previousSchema28.policyDigest='0'.repeat(64),x=>x.previousSchema28.manifestDigest='0'.repeat(64),x=>x.previousSchema28.supersededPins.pop(),x=>x.previousSchema28.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema28.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema28.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema28.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema28.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v27=structuredClone(v28);v27.schemaVersion=27;delete v27.previousSchema27;
  for(const {proofId,...p} of current.previousSchema27.supersededPins){
    const pins=v27.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"path":"tools/emitters.mjs","blob":"87d608c0b9dcf0aa0fc1a13502e4166c2ea49fbf","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v27),'d3c6527a9ed07a1346f19c495e0a15c45c846824f6f0ab081d1fd3d37fea131e');
  assert.doesNotThrow(()=>assertVariantSchema27History(v27,current));
  assert.throws(()=>assertVariantSchema27History(current,current),/Historical schema-27/);
  assert.deepEqual(current.previousSchema27,{"schemaVersion":27,"registryCommit":"0f1c80344c28b43f4ce7bddf068eeea3ea5f8c11","registryBlob":"fb652a9911a55f036e7903e2e9f480c75c1e1d64","policyDigest":"d3c6527a9ed07a1346f19c495e0a15c45c846824f6f0ab081d1fd3d37fea131e","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"4c5a48f48a1c06d3d05aead25870c8005901df33","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}]});
  for(const fn of [x=>delete x.previousSchema27,x=>x.previousSchema27.registryBlob='0'.repeat(40),x=>x.previousSchema27.policyDigest='0'.repeat(64),x=>x.previousSchema27.manifestDigest='0'.repeat(64),x=>x.previousSchema27.supersededPins.pop(),x=>x.previousSchema27.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema27.supersededPins[1].originCommit='0'.repeat(40),x=>x.previousSchema27.supersededPins[2].blob='0'.repeat(40),x=>x.previousSchema27.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema27.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v26=structuredClone(v27);v26.schemaVersion=26;delete v26.previousSchema26;
  for(const {proofId,...p} of current.previousSchema26.supersededPins){
    const pins=v26.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v26),'ff364d2a8cfaf133ea6ad6280a0ca06dcabff20b2f498d6b997149b1fc0dfc94');
  assert.doesNotThrow(()=>assertVariantSchema26History(v26,current));
  assert.throws(()=>assertVariantSchema26History(current,current),/Historical schema-26/);
  assert.deepEqual(current.previousSchema26,{"schemaVersion":26,"registryCommit":"1b0af7fce2f4547d2f2c691402a11552c06865a6","registryBlob":"d0c39945a4d1e05ab644f7272aab8061ca9a44a5","policyDigest":"ff364d2a8cfaf133ea6ad6280a0ca06dcabff20b2f498d6b997149b1fc0dfc94","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"}]});
  for(const fn of [x=>delete x.previousSchema26,x=>x.previousSchema26.registryBlob='0'.repeat(40),x=>x.previousSchema26.policyDigest='0'.repeat(64),x=>x.previousSchema26.manifestDigest='0'.repeat(64),x=>x.previousSchema26.supersededPins.pop(),x=>x.previousSchema26.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema26.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema26.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v25=structuredClone(v26);v25.schemaVersion=25;delete v25.previousSchema25;
  for(const {proofId,...p} of current.previousSchema25.supersededPins){
    const pins=v25.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v25),'4368798d046a3617e8cca6a24e8a6c25caf65861a357cafbe373a451d8a7d497');
  assert.doesNotThrow(()=>assertVariantSchema25History(v25,current));
  assert.throws(()=>assertVariantSchema25History(current,current),/Historical schema-25/);
  assert.deepEqual(current.previousSchema25,{"schemaVersion":25,"registryCommit":"a2adc0e2a3900d80c5bc9684dc5eeb4c40924681","registryBlob":"38879a044a668a04d44c4325cedcd90fbd08aea8","policyDigest":"4368798d046a3617e8cca6a24e8a6c25caf65861a357cafbe373a451d8a7d497","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"}]});
  for(const fn of [x=>delete x.previousSchema25,x=>x.previousSchema25.registryBlob='0'.repeat(40),x=>x.previousSchema25.policyDigest='0'.repeat(64),x=>x.previousSchema25.manifestDigest='0'.repeat(64),x=>x.previousSchema25.supersededPins.pop(),x=>x.previousSchema25.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema25.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema25.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v24=structuredClone(v25);v24.schemaVersion=24;delete v24.previousSchema24;
  for(const {proofId,...p} of current.previousSchema24.supersededPins){
    const pins=v24.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v24),'156d4b8ecde18181f0e1592c2e97da2e54db8a288c1b47d9b9fe0cb027db935a');
  assert.doesNotThrow(()=>assertVariantSchema24History(v24,current));
  assert.throws(()=>assertVariantSchema24History(current,current),/Historical schema-24/);
  assert.deepEqual(current.previousSchema24,{"schemaVersion":24,"registryCommit":"139ef2e2b412870fc8bee01a6b0b1266c93a3879","registryBlob":"d1479bda2f9a318171e14c80e7e30222681e084d","policyDigest":"156d4b8ecde18181f0e1592c2e97da2e54db8a288c1b47d9b9fe0cb027db935a","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"}]});
  for(const fn of [x=>delete x.previousSchema24,x=>x.previousSchema24.registryBlob='0'.repeat(40),x=>x.previousSchema24.policyDigest='0'.repeat(64),x=>x.previousSchema24.manifestDigest='0'.repeat(64),x=>x.previousSchema24.supersededPins.pop(),x=>x.previousSchema24.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema24.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema24.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v23=structuredClone(v24);v23.schemaVersion=23;delete v23.previousSchema23;
  for(const {proofId,...p} of current.previousSchema23.supersededPins){
    const pins=v23.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v23),'a4d94d1f4539b4eee1bd579eda884ca6258214e51f3393a74a59eec350354821');
  assert.doesNotThrow(()=>assertVariantSchema23History(v23,current));
  assert.throws(()=>assertVariantSchema23History(current,current),/Historical schema-23/);
  assert.deepEqual(current.previousSchema23,{"schemaVersion":23,"registryCommit":"dc13f61df7bbb52d4eeb347ec37f58152b020926","registryBlob":"7c956069678e6da7ac280850cb11bd06262aff86","policyDigest":"a4d94d1f4539b4eee1bd579eda884ca6258214e51f3393a74a59eec350354821","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"}]});
  for(const fn of [x=>delete x.previousSchema23,x=>x.previousSchema23.registryBlob='0'.repeat(40),x=>x.previousSchema23.policyDigest='0'.repeat(64),x=>x.previousSchema23.manifestDigest='0'.repeat(64),x=>x.previousSchema23.supersededPins.pop(),x=>x.previousSchema23.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema23.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema23.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v22=structuredClone(v23);v22.schemaVersion=22;delete v22.previousSchema22;
  for(const {proofId,...p} of current.previousSchema22.supersededPins){
    const pins=v22.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v22),'b419ce5fed72c2a959d95cc03df86e747d0cdf50f411275ae4738d53f980e3cf');
  assert.doesNotThrow(()=>assertVariantSchema22History(v22,current));
  assert.throws(()=>assertVariantSchema22History(current,current),/Historical schema-22/);
  assert.deepEqual(current.previousSchema22,{"schemaVersion":22,"registryCommit":"107d5b51c6853ae3073e5d39a418ef19d7ae83e3","registryBlob":"a8401e6d0fd8a7fecf416d765a12c3215a8de772","policyDigest":"b419ce5fed72c2a959d95cc03df86e747d0cdf50f411275ae4738d53f980e3cf","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"}]});
  for(const fn of [x=>delete x.previousSchema22,x=>x.previousSchema22.registryBlob='0'.repeat(40),x=>x.previousSchema22.policyDigest='0'.repeat(64),x=>x.previousSchema22.manifestDigest='0'.repeat(64),x=>x.previousSchema22.supersededPins.pop(),x=>x.previousSchema22.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema22.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema22.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v21=structuredClone(v22);v21.schemaVersion=21;delete v21.previousSchema21;
  for(const {proofId,...p} of current.previousSchema21.supersededPins){
    const pins=v21.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v21),'59867a626de97a226da792522cdeafb6e40375d5df518c1cc71c6c2792ec04d2');
  assert.doesNotThrow(()=>assertVariantSchema21History(v21,current));
  assert.throws(()=>assertVariantSchema21History(current,current),/Historical schema-21/);
  assert.deepEqual(current.previousSchema21,{"schemaVersion":21,"registryCommit":"96decddd200d0292bfb550b1a943bcaf9b02da97","registryBlob":"c30ce81d299fd79a5631fbe4aea76c8f13569d26","policyDigest":"59867a626de97a226da792522cdeafb6e40375d5df518c1cc71c6c2792ec04d2","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"}]});
  for(const fn of [x=>delete x.previousSchema21,x=>x.previousSchema21.registryBlob='0'.repeat(40),x=>x.previousSchema21.policyDigest='0'.repeat(64),x=>x.previousSchema21.manifestDigest='0'.repeat(64),x=>x.previousSchema21.supersededPins.pop(),x=>x.previousSchema21.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema21.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema21.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v20=structuredClone(v21);v20.schemaVersion=20;delete v20.previousSchema20;
  for(const {proofId,...p} of current.previousSchema20.supersededPins){
    const pins=v20.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v20),'2743789a812b804fead59c1a94a3224c6084d181d8ed2d1e39e7683b03d1038d');
  assert.doesNotThrow(()=>assertVariantSchema20History(v20,current));
  assert.throws(()=>assertVariantSchema20History(current,current),/Historical schema-20/);
  assert.deepEqual(current.previousSchema20,{"schemaVersion":20,"registryCommit":"8a4b5f40fd61777a1e46d7147d7d8107ae017984","registryBlob":"6a34a07fd75d456e9b709733a3baf3f54c9cf291","policyDigest":"2743789a812b804fead59c1a94a3224c6084d181d8ed2d1e39e7683b03d1038d","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"}]});
  for(const fn of [x=>delete x.previousSchema20,x=>x.previousSchema20.registryBlob='0'.repeat(40),x=>x.previousSchema20.policyDigest='0'.repeat(64),x=>x.previousSchema20.manifestDigest='0'.repeat(64),x=>x.previousSchema20.supersededPins.pop(),x=>x.previousSchema20.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema20.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema20.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v19=structuredClone(v20);v19.schemaVersion=19;delete v19.previousSchema19;
  for(const {proofId,...p} of current.previousSchema19.supersededPins){
    const pins=v19.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v19),'d59c38a777377bc65d482cbd5ff22d6c57143cc8eeb738e4ce0cd53cce7c2095');
  assert.doesNotThrow(()=>assertVariantSchema19History(v19,current));
  assert.throws(()=>assertVariantSchema19History(current,current),/Historical schema-19/);
  assert.deepEqual(current.previousSchema19,{"schemaVersion":19,"registryCommit":"0b9809ebd1ede99b05fd1c27813305cac7bcc33a","registryBlob":"6a29dcd5d51eced9a78d0e54dd11d25001b24abf","policyDigest":"d59c38a777377bc65d482cbd5ff22d6c57143cc8eeb738e4ce0cd53cce7c2095","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"}]});
  for(const fn of [x=>delete x.previousSchema19,x=>x.previousSchema19.registryBlob='0'.repeat(40),x=>x.previousSchema19.policyDigest='0'.repeat(64),x=>x.previousSchema19.manifestDigest='0'.repeat(64),x=>x.previousSchema19.supersededPins.pop(),x=>x.previousSchema19.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema19.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema19.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v18=structuredClone(v19);v18.schemaVersion=18;delete v18.previousSchema18;
  for(const {proofId,...p} of current.previousSchema18.supersededPins){
    const pins=v18.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v18),'73a085b437d84c659f378a7eeaab285b58da26e396748673f52589cda2f510e4');
  assert.doesNotThrow(()=>assertVariantSchema18History(v18,current));
  assert.throws(()=>assertVariantSchema18History(current,current),/Historical schema-18/);
  assert.deepEqual(current.previousSchema18,{"schemaVersion":18,"registryCommit":"19fa33ec0ef7c317e4bf136e77c37562a0a8365b","registryBlob":"7b28dea9285d6b2bd89a9fdc6c3330d89ab37275","policyDigest":"73a085b437d84c659f378a7eeaab285b58da26e396748673f52589cda2f510e4","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"}]});
  for(const fn of [x=>delete x.previousSchema18,x=>x.previousSchema18.registryBlob='0'.repeat(40),x=>x.previousSchema18.policyDigest='0'.repeat(64),x=>x.previousSchema18.manifestDigest='0'.repeat(64),x=>x.previousSchema18.supersededPins.pop(),x=>x.previousSchema18.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema18.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema18.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v17=structuredClone(v18);v17.schemaVersion=17;delete v17.previousSchema17;
  for(const {proofId,...p} of current.previousSchema17.supersededPins){
    const pins=v17.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v17),'be202f4a6f79b785616be5fe7952fa6b150c16d78eb338bb4125ca9fc7ec7257');
  assert.doesNotThrow(()=>assertVariantSchema17History(v17,current));
  assert.throws(()=>assertVariantSchema17History(current,current),/Historical schema-17/);
  assert.deepEqual(current.previousSchema17,{"schemaVersion":17,"registryCommit":"8f867b007d093c884e94f4dc6a717c00d4186632","registryBlob":"0341d09e0ded3993719b0ffe8f0331045b6dafc8","policyDigest":"be202f4a6f79b785616be5fe7952fa6b150c16d78eb338bb4125ca9fc7ec7257","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}]});
  for(const fn of [x=>delete x.previousSchema17,x=>x.previousSchema17.registryBlob='0'.repeat(40),x=>x.previousSchema17.policyDigest='0'.repeat(64),x=>x.previousSchema17.manifestDigest='0'.repeat(64),x=>x.previousSchema17.supersededPins.pop(),x=>x.previousSchema17.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema17.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema17.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v16=structuredClone(v17);v16.schemaVersion=16;delete v16.previousSchema16;
  for(const {proofId,...p} of current.previousSchema16.supersededPins){
    const pins=v16.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"},{"path":"tools/emitters.mjs","blob":"4c5a48f48a1c06d3d05aead25870c8005901df33","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v16),'c7202a281e653645c1564ef6b9d78a7f01fe23bf9166529d9f27a3d96b4f115a');
  assert.doesNotThrow(()=>assertVariantSchema16History(v16,current));
  assert.throws(()=>assertVariantSchema16History(current,current),/Historical schema-16/);
  assert.deepEqual(current.previousSchema16,{"schemaVersion":16,"registryCommit":"b78d707cd604c16b90a207889b8fbd97c1e63621","registryBlob":"47088905ef12e9a9274bdb3bc4b3c6ea16bfb092","policyDigest":"c7202a281e653645c1564ef6b9d78a7f01fe23bf9166529d9f27a3d96b4f115a","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"610c807a82d221aec972c0a47f9c0df97b627a60","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"}]});
  for(const fn of [x=>delete x.previousSchema16,x=>x.previousSchema16.registryBlob='0'.repeat(40),x=>x.previousSchema16.policyDigest='0'.repeat(64),x=>x.previousSchema16.manifestDigest='0'.repeat(64),x=>x.previousSchema16.supersededPins.pop(),x=>x.previousSchema16.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema16.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema16.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v15=structuredClone(v16);v15.schemaVersion=15;delete v15.previousSchema15;
  for(const {proofId,...p} of current.previousSchema15.supersededPins){
    const pins=v15.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"path":"tools/emitters.mjs","blob":"610c807a82d221aec972c0a47f9c0df97b627a60","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v15),'08c07689715f4513442d604e4463362a6cf21d8c1a54f6244dda5ac89de69d10');
  assert.doesNotThrow(()=>assertVariantSchema15History(v15,current));
  assert.throws(()=>assertVariantSchema15History(current,current),/Historical schema-15/);
  assert.deepEqual(current.previousSchema15,{"schemaVersion":15,"registryCommit":"5622128f5469156ad97fbd40b4ccb24767fe7592","registryBlob":"62605f8757a66af9478cdc1845bd987192c1c9ae","policyDigest":"08c07689715f4513442d604e4463362a6cf21d8c1a54f6244dda5ac89de69d10","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"a714b47d9fc0ae73dd19b2e40372f54a93b01d56","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}]});
  for(const fn of [x=>delete x.previousSchema15,x=>x.previousSchema15.registryBlob='0'.repeat(40),x=>x.previousSchema15.policyDigest='0'.repeat(64),x=>x.previousSchema15.manifestDigest='0'.repeat(64),x=>x.previousSchema15.supersededPins.pop(),x=>x.previousSchema15.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema15.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema15.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v14=structuredClone(v15);v14.schemaVersion=14;delete v14.previousSchema14;
  for(const {proofId,...p} of current.previousSchema14.supersededPins){
    const pins=v14.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v14),'9118f480acc69e99238fea219c056de20e70782736e0feb2ac22e5c8f79574e0');
  assert.doesNotThrow(()=>assertVariantSchema14History(v14,current));
  assert.throws(()=>assertVariantSchema14History(current,current),/Historical schema-14/);
  assert.deepEqual(current.previousSchema14,{"schemaVersion":14,"registryCommit":"729ed6e9496278c5ac75280418dacae31ea3cb0e","registryBlob":"b5f79aa92685eccea75593bc2d158b06bead138a","policyDigest":"9118f480acc69e99238fea219c056de20e70782736e0feb2ac22e5c8f79574e0","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"}]});
  for(const fn of [x=>delete x.previousSchema14,x=>x.previousSchema14.registryBlob='0'.repeat(40),x=>x.previousSchema14.policyDigest='0'.repeat(64),x=>x.previousSchema14.manifestDigest='0'.repeat(64),x=>x.previousSchema14.supersededPins.pop(),x=>x.previousSchema14.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema14.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema14.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v13=structuredClone(v14);v13.schemaVersion=13;delete v13.previousSchema13;
  for(const {proofId,...p} of current.previousSchema13.supersededPins){
    const pins=v13.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v13),'a895709ed9227f15c5601815ef4f8539e8b35a5b5c851ecdc44f00ed0f493eae');
  assert.doesNotThrow(()=>assertVariantSchema13History(v13,current));
  assert.throws(()=>assertVariantSchema13History(current,current),/Historical schema-13/);
  assert.deepEqual(current.previousSchema13,{"schemaVersion":13,"registryCommit":"e0a46c5fefbcc1165f85061cd8057166ad7b7e27","registryBlob":"fdbe1a8d3d037af39d0a7a3302b2681f774b878f","policyDigest":"a895709ed9227f15c5601815ef4f8539e8b35a5b5c851ecdc44f00ed0f493eae","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}]});
  for(const fn of [x=>delete x.previousSchema13,x=>x.previousSchema13.registryBlob='0'.repeat(40),x=>x.previousSchema13.policyDigest='0'.repeat(64),x=>x.previousSchema13.manifestDigest='0'.repeat(64),x=>x.previousSchema13.supersededPins.pop(),x=>x.previousSchema13.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema13.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema13.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v12=structuredClone(v13);v12.schemaVersion=12;delete v12.previousSchema12;
  for(const {proofId,...p} of current.previousSchema12.supersededPins){
    const pins=v12.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"},{"path":"tools/emitters.mjs","blob":"a714b47d9fc0ae73dd19b2e40372f54a93b01d56","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v12),'fef9f17e271c612854f3a1749939fa88425746a8e76a24028894fa4916344fef');
  assert.doesNotThrow(()=>assertVariantSchema12History(v12,current));
  assert.throws(()=>assertVariantSchema12History(current,current),/Historical schema-12/);
  assert.deepEqual(current.previousSchema12,{"schemaVersion":12,"registryCommit":"ff43dace4988921648c86a34735c7aeb6ded3fd0","registryBlob":"92efbbc4654bfab6c8139f1edf3a3139ebc134d0","policyDigest":"fef9f17e271c612854f3a1749939fa88425746a8e76a24028894fa4916344fef","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"18dc917a87ab5b5ff9f10fb5ddae3a65a130cb7e","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"}]});
  for(const fn of [x=>delete x.previousSchema12,x=>x.previousSchema12.registryBlob='0'.repeat(40),x=>x.previousSchema12.policyDigest='0'.repeat(64),x=>x.previousSchema12.manifestDigest='0'.repeat(64),x=>x.previousSchema12.supersededPins.pop(),x=>x.previousSchema12.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema12.supersededPins[2].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema12.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v11=structuredClone(v12);v11.schemaVersion=11;delete v11.previousSchema11;
  for(const {proofId,...p} of current.previousSchema11.supersededPins){
    const pins=v11.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),[{"path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"path":"tools/emitters.mjs","blob":"18dc917a87ab5b5ff9f10fb5ddae3a65a130cb7e","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"}].find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v11),'23ec3b6a0f1273de5adf91d3c8b7b6a16679fcc032cd850813a6e93ae7f6766f');
  assert.doesNotThrow(()=>assertVariantSchema11History(v11,current));
  assert.throws(()=>assertVariantSchema11History(current,current),/Historical schema-11/);
  assert.deepEqual(current.previousSchema11,{"schemaVersion":11,"registryCommit":"ac1b8a9ea4f3a0825196609316f3735d40fb3201","registryBlob":"9b14e59815024e093198871e0010a97947c7a440","policyDigest":"23ec3b6a0f1273de5adf91d3c8b7b6a16679fcc032cd850813a6e93ae7f6766f","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"2287a549fd04f57cdbf53352d9af297cea794e07","originCommit":"5feeda877861cc763c40b32403ebe081d2b0f95b"}]});
  for(const fn of [x=>delete x.previousSchema11,x=>x.previousSchema11.registryBlob='0'.repeat(40),x=>x.previousSchema11.policyDigest='0'.repeat(64),x=>x.previousSchema11.manifestDigest='0'.repeat(64),x=>x.previousSchema11.supersededPins.pop(),x=>x.previousSchema11.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema11.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema11.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v10=structuredClone(v11);v10.schemaVersion=10;delete v10.previousSchema10;
  for(const {proofId,...p} of current.previousSchema10.supersededPins){
    const pins=v10.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v10),'8a5f4ccb478cbf4f666289275fdf9072f92f8fc88775fb6284a4dd2623fd04cd');
  assert.doesNotThrow(()=>assertVariantSchema10History(v10,current));
  assert.throws(()=>assertVariantSchema10History(current,current),/Historical schema-10/);
  assert.deepEqual(current.previousSchema10,{"schemaVersion":10,"registryCommit":"48a5037392280fcf65092bed99abe6b116faae7b","registryBlob":"e66b06db088c06902d0b8940bf0aa8bdcc78841e","policyDigest":"8a5f4ccb478cbf4f666289275fdf9072f92f8fc88775fb6284a4dd2623fd04cd","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"}]});
  for(const fn of [x=>delete x.previousSchema10,x=>x.previousSchema10.registryBlob='0'.repeat(40),x=>x.previousSchema10.policyDigest='0'.repeat(64),x=>x.previousSchema10.manifestDigest='0'.repeat(64),x=>x.previousSchema10.supersededPins.pop(),x=>x.previousSchema10.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema10.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema10.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v9=structuredClone(v10);v9.schemaVersion=9;delete v9.previousSchema9;
  for(const {proofId,...p} of current.previousSchema9.supersededPins){
    const pins=v9.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/emitters.mjs","blob":"2287a549fd04f57cdbf53352d9af297cea794e07","originCommit":"5feeda877861cc763c40b32403ebe081d2b0f95b"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v9),'ca4bbf0f1f8d750a3bef5bb090ac7e30841313c46feea365b1d5cb136407c283');
  assert.doesNotThrow(()=>assertVariantSchema9History(v9,current));
  assert.throws(()=>assertVariantSchema9History(current,current),/Historical schema-9/);
  assert.deepEqual(current.previousSchema9,{"schemaVersion":9,"registryCommit":"ccbacf50becd64078f033dde71103edbbf72b17c","registryBlob":"023593b193cc2deae6fae326f6fb31cd5071f5d6","policyDigest":"ca4bbf0f1f8d750a3bef5bb090ac7e30841313c46feea365b1d5cb136407c283","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"d9f3049b2faa221a69d24bfb00b82934524ad9fc","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}]});
  for(const fn of [x=>delete x.previousSchema9,x=>x.previousSchema9.registryBlob='0'.repeat(40),x=>x.previousSchema9.policyDigest='0'.repeat(64),x=>x.previousSchema9.manifestDigest='0'.repeat(64),x=>x.previousSchema9.supersededPins.pop(),x=>x.previousSchema9.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema9.supersededPins[0].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema9.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v8=structuredClone(v9);v8.schemaVersion=8;delete v8.previousSchema8;
  for(const {proofId,...p} of current.previousSchema8.supersededPins){
    const pins=v8.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v8),'59dac8d1cd40ef438455b717fb0ab29afc09df30fb8fffd3f0afa29699805cd3');
  assert.doesNotThrow(()=>assertVariantSchema8History(v8,current));
  assert.throws(()=>assertVariantSchema8History(current,current),/Historical schema-8/);
  assert.deepEqual(current.previousSchema8,{"schemaVersion":8,"registryCommit":"03e5ccff6b72c4029b9ad1e11f7fd51ac3ee2a69","registryBlob":"ed085f48b81bc0fbb31ce312be1c7476f974ce45","policyDigest":"59dac8d1cd40ef438455b717fb0ab29afc09df30fb8fffd3f0afa29699805cd3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}]});
  for(const fn of [x=>delete x.previousSchema8,x=>x.previousSchema8.registryBlob='0'.repeat(40),x=>x.previousSchema8.policyDigest='0'.repeat(64),x=>x.previousSchema8.manifestDigest='0'.repeat(64),x=>x.previousSchema8.supersededPins.pop(),x=>x.previousSchema8.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema8.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema8.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v7=structuredClone(v8);v7.schemaVersion=7;delete v7.previousSchema7;
  const successors=[{"path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"},{"path":"tools/emitters.mjs","blob":"d9f3049b2faa221a69d24bfb00b82934524ad9fc","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}];
  for(const {proofId,...p} of current.previousSchema7.supersededPins){
    const pins=v7.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),successors.find(x=>x.path===p.path));
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v7),'be2ad8dab6d2cb308c27a35f3a9e76c8a10fa9889ef71ac4afae5e367aaa86da');
  assert.doesNotThrow(()=>assertVariantSchema7History(v7,current));
  assert.throws(()=>assertVariantSchema7History(current,current),/Historical schema-7/);
  assert.deepEqual(current.previousSchema7,{"schemaVersion":7,"registryCommit":"8b0b80d575ce063322faca999e0e5a89b3f243d3","registryBlob":"0660836d5dbd7d5de2e22b520c5ee183a96fc411","policyDigest":"be2ad8dab6d2cb308c27a35f3a9e76c8a10fa9889ef71ac4afae5e367aaa86da","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"8e0fadef594fcf74ecad9470db11e52ffa80834b","originCommit":"451d530fe5ab56ac1446e4ecdf325e3dbb054c8c"}]});
  for(const fn of [x=>delete x.previousSchema7,x=>x.previousSchema7.registryBlob='0'.repeat(40),x=>x.previousSchema7.policyDigest='0'.repeat(64),x=>x.previousSchema7.manifestDigest='0'.repeat(64),x=>x.previousSchema7.supersededPins.pop(),x=>x.previousSchema7.supersededPins[0].blob='0'.repeat(40),x=>x.previousSchema7.supersededPins[1].originCommit='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const {proofId,path} of current.previousSchema7.supersededPins)for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===proofId).helperPins.find(p=>p.path===path)[field]='0'.repeat(40);});
  const v6=structuredClone(v7);v6.schemaVersion=6;delete v6.previousSchema6;
  for(const {proofId,...p} of current.previousSchema6.supersededPins){
    const pins=v6.mappings.find(m=>m.id===proofId).helperPins;
    assert.deepEqual(pins.find(x=>x.path===p.path),{"path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"});
    pins[pins.findIndex(x=>x.path===p.path)]=p;
  }
  assert.equal(variantDigest(v6),'66f2371db92fad53533e17102e8ceec24fe97c41f2b4e05863192b2279f21fee');
  assert.doesNotThrow(()=>assertVariantSchema6History(v6,current));
  assert.throws(()=>assertVariantSchema6History(current,current),/Historical schema-6/);
  assert.deepEqual(current.previousSchema6,{"schemaVersion":6,"registryCommit":"ed7f2f5940579c549f02eaed97e600179b5953f1","registryBlob":"e4f6fd025aaefe6da6899c1960b60733edf613e4","policyDigest":"66f2371db92fad53533e17102e8ceec24fe97c41f2b4e05863192b2279f21fee","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ee496730a7261d795568b7fcb7ffb51b2d383a04"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ee496730a7261d795568b7fcb7ffb51b2d383a04"}]});
  for(const fn of [x=>delete x.previousSchema6,x=>x.previousSchema6.registryBlob='0'.repeat(40),x=>x.previousSchema6.policyDigest='0'.repeat(64),x=>x.previousSchema6.manifestDigest='0'.repeat(64),x=>x.previousSchema6.supersededPins.pop(),x=>x.previousSchema6.supersededPins[0].blob='0'.repeat(40)])mutate(data=>fn(data.registry));
  for(const id of ['callable-self','trivia-line-gap'])for(const field of ['blob','originCommit'])mutate(data=>{data.registry.mappings.find(m=>m.id===id).helperPins.find(p=>p.path==='tools/bidirectional/index.mjs')[field]='0'.repeat(40);});
  const r=structuredClone(v6);r.schemaVersion=5;delete r.previousSchema5;for(const {scope,proofId,...p} of current.previousSchema5.supersededPins){const pins=scope==="shared"?r.sharedPins:r.mappings.find(m=>m.id===proofId).helperPins;pins[pins.findIndex(x=>x.path===p.path)]=p;}assert.doesNotThrow(()=>assertVariantSchema5History(r,current));assert.throws(()=>assertVariantSchema5History(current,current),/Historical schema-5/);const p=r.previousPolicy,m=r.mappings.find(m=>m.id==='trivia-line-gap');
  assert.equal(r.schemaVersion,5);assert.equal(r.baselineCommit,'5c8aecc272fba257a66cbf3d785cd5052b5b211d');assert.equal(p.registryBlob,'a04c2ae1cc7c1942ad27a6372ec6ab29dbd55eb9');assert.equal(p.policyDigest,'a528877302060cfecb2c253fa0a26ebebcefa432eb2c0bab27ff8fee68f9d590');
  const emitter=m.helperPins.find(x=>x.path==='tools/emitters.mjs'),leaf=m.helperPins.find(x=>x.path==='tools/bidirectional/ts-type-spelling.mjs');
  assert.deepEqual(emitter,{path:'tools/emitters.mjs',blob:'8e0fadef594fcf74ecad9470db11e52ffa80834b',originCommit:'451d530fe5ab56ac1446e4ecdf325e3dbb054c8c'});
  assert.deepEqual(leaf,{path:'tools/bidirectional/ts-type-spelling.mjs',blob:'a4f97ba2be3bcaa7e735472d6c4995e6359a74dc',originCommit:'abbf9c6a81c8e77b5c56ba722e28ac902aeb81da'});
  const runner=r.sharedPins.find(x=>x.path==='tools/ts_feature_receipts.mjs');
  assert.deepEqual(runner,{path:'tools/ts_feature_receipts.mjs',blob:'29b32532db253401bf475b52a09a070935c241e6',originCommit:'03da9254f7cb2231ccfb886dc58f5144bb60264e'});
  const h=r.previousSchema2;assert.equal(h.registryCommit,'5f1cada57b7b0f75a64ede00e1d23b7de8944e01');assert.equal(h.registryBlob,'80e8321b9f5e9b5e9819b6e1e78ef1c8ffc83b0a');assert.equal(h.policyDigest,'9bca51ee9fa53a71fc9d2ec9a687de0d6e9f3b21000a178727322cf4b9d24d7e');
  assert.equal(variantHistoricalPins().length,199);assert.ok(variantHistoricalPins().every(Object.isFrozen));
  const v4=structuredClone(r);v4.schemaVersion=4;delete v4.previousSchema4;
  v4.sharedPins[v4.sharedPins.findIndex(p=>p.path===runner.path)]={path:runner.path,blob:'90a3378daa045e52d6a2b5dfe86cf6deb23c2c7c',originCommit:'bb7b9268132c248590a096328b4f418701f3f26e'};
  const v4m=v4.mappings.find(m=>m.id==='trivia-line-gap');v4m.helperPins[v4m.helperPins.findIndex(p=>p.path===emitter.path)]={path:emitter.path,blob:'d18b576845b659618f16a69d2ef8a72f0dbc453a',originCommit:'63dd5d7a87182cf2dd9bc5a60b6d72ad4212f549'};
  assert.doesNotThrow(()=>assertVariantSchema4History(v4,current));assert.throws(()=>assertVariantSchema4History(current,current),/Historical schema-4/);
  for(const fn of [x=>delete x.previousSchema4,x=>x.previousSchema4.registryBlob='0'.repeat(40),x=>x.previousSchema4.manifestDigest='0'.repeat(64),x=>x.previousSchema4.supersededPins.pop(),x=>x.sharedPins[x.sharedPins.findIndex(p=>p.path===runner.path)]=v4.sharedPins.find(p=>p.path===runner.path),x=>{const q=x.mappings.find(m=>m.id==='trivia-line-gap');q.helperPins[q.helperPins.findIndex(p=>p.path===emitter.path)]=v4m.helperPins.find(p=>p.path===emitter.path);},x=>x.mappings.find(m=>m.id==='trivia-line-gap').axis='nativeAst'])mutate(data=>fn(data.registry));
  const v3=structuredClone(v4);v3.schemaVersion=3;delete v3.previousSchema3;v3.mappings.find(m=>m.id==='callable-self').fixture={"path":"test/api/p0-authored-callable-proof.test.mjs","blob":"816256e27f7ac3ed5f8ae2c7616fdfcb14018176"};
  assert.doesNotThrow(()=>assertVariantSchema3History(v3,current));assert.throws(()=>assertVariantSchema3History(current,current),/Historical schema-3/);
  assert.deepEqual(r.mappings.find(m=>m.id==='callable-self').fixture,{"path":"test/api/p0-authored-callable-proof.test.mjs","blob":"8078d7a010b2a81557818e6cc5d2efe11f870891","originCommit":"80a7e1ba233ad95d7da6ea89222fcc79c7541f35"});
  for(const fn of [x=>delete x.previousSchema3,x=>x.previousSchema3.registryBlob='0'.repeat(40),x=>x.previousSchema3.supersededFixture.blob='0'.repeat(40),x=>x.mappings.find(m=>m.id==='callable-self').fixture=v3.mappings.find(m=>m.id==='callable-self').fixture,x=>x.mappings.find(m=>m.id==='callable-self').axis='nativeAst'])mutate(data=>fn(data.registry));
  const v2=structuredClone(v3);v2.schemaVersion=2;delete v2.previousSchema2;v2.sharedPins[v2.sharedPins.findIndex(p=>p.path===runner.path)]={path:runner.path,blob:'daa29eea13e4c3425cea83788f653dbdd34149e8'};const v2m=v2.mappings.find(x=>x.id===m.id);v2m.helperPins[v2m.helperPins.findIndex(p=>p.path===leaf.path)]={path:leaf.path,blob:'e0842d3211c9895e768bda8d13526588ef3c31d0',originCommit:'63dd5d7a87182cf2dd9bc5a60b6d72ad4212f549'};
  assert.doesNotThrow(()=>assertVariantSchema2History(v2,current));assert.throws(()=>assertVariantSchema2History(current,current),/Historical schema-2/);
  const previous=structuredClone(v2);previous.schemaVersion=1;delete previous.previousPolicy;const old=previous.mappings.find(m=>m.id==='trivia-line-gap');old.helperPins.splice(old.helperPins.findIndex(x=>x.path==='tools/emitters.mjs'),2,{path:'tools/emitters.mjs',blob:'b0da4abe17a144bdc03c3cbecd0b570d343dcc04'});
  assert.doesNotThrow(()=>assertVariantSuccessorHistory(previous,current));
  const stale=structuredClone(previous);stale.mappings.find(m=>m.id==='trivia-line-gap').helperPins.find(x=>x.path==='tools/emitters.mjs').blob=emitter.blob;assert.throws(()=>assertVariantSuccessorHistory(stale,current),/Historical variant policy differs/);
  for(const fn of [x=>delete x.previousSchema2,x=>x.previousSchema2.registryBlob="0".repeat(40),x=>x.previousSchema2.policyDigest="0".repeat(64),x=>x.previousSchema2.manifestDigest="0".repeat(64),x=>x.previousSchema2.supersededPins.pop(),x=>x.sharedPins.find(p=>p.path===runner.path).blob=v2.sharedPins.find(p=>p.path===runner.path).blob,x=>x.sharedPins.find(p=>p.path===runner.path).originCommit=r.baselineCommit,x=>x.mappings.find(m=>m.id==="trivia-line-gap").helperPins.find(p=>p.path===leaf.path).originCommit=v2m.helperPins.find(p=>p.path===leaf.path).originCommit,x=>delete x.previousPolicy,x=>x.previousPolicy.supersededHelper.blob=emitter.blob,x=>x.previousPolicy.registryBlob='0'.repeat(40),x=>x.mappings.find(m=>m.id==='trivia-line-gap').helperPins.splice(m.helperPins.findIndex(p=>p.path===leaf.path),1),x=>x.mappings.find(m=>m.id==='trivia-line-gap').helperPins.find(p=>p.path===emitter.path).originCommit=r.baselineCommit,x=>x.mappings.find(m=>m.id==='trivia-line-gap').helperPins.find(p=>p.path===emitter.path).blob=p.supersededHelper.blob,x=>x.mappings[0].helperPins[0].originCommit=emitter.originCommit])mutate(data=>fn(data.registry));
});
test('companion mandatory scope, NA and profile drift reject while ordinary matrix evidence-only growth is accepted',()=>{
  mutate(x=>x.p0.cases[0].variants[0].assertions='anything');
  mutate(x=>x.p0.cases.find(c=>c.id==='MOD-03.cycles').axes.runtimeSemantics={status:'not_applicable',reason:'negative_no_runtime_target',rationale:'waived'});
  mutate(x=>x.profile.variants[0].oracle='anything');mutate(x=>x.profile.variants.pop());mutate(x=>x.concepts.policy.untrusted=true);mutate(x=>x.matrix.profile.target='ES2015');
  const x=structuredClone(input);const c=x.matrix.cases.find(c=>c.evidence.length);c.notes+=' Additional observational evidence notes only.';
  assert.deepEqual(validateVariantRegistry(x),[]);assert.deepEqual(reportVariantRegistry(x),reportVariantRegistry(input));
});
test('selector rejects arbitrary or duplicate IDs and invalid candidate SHA before any test execution',()=>{
  const run=args=>main(args,{out:()=>assert.fail('unexpected output'),err:()=>{}});
  assert.equal(run(['run','HEAD','cycle-live']),1);assert.equal(run(['run',input.registry.baselineCommit,'../../file']),1);assert.equal(run(['run',input.registry.baselineCommit,'cycle-live','cycle-live']),1);
});
test('literal named TAP is not evidence when skipped, missing, failed, tampered, or just a different digest',()=>{
  const m=input.registry.mappings[0],n=m.test;
  const stdout=`TAP version 13\n# Subtest: ${n}\nok 1 - ${n}\n  ---\n  duration_ms: 1\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 2\n`;
  const r={status:0,stdout,stderr:''};
  // Pin covers every non-duration output byte; a plausible handcrafted TAP
  // does not acquire a valid historical execution or external attestation.
  for(const changed of [{...r,status:1},{...r,stdout:stdout.replace('ok 1 - ','not ok 1 - ')},{...r,stdout:stdout.replace('# skipped 0','# skipped 1')},{...r,stdout:stdout.replace('# tests 1','# tests 0')},{...r,stdout:stdout.replace('1..1','1..0')},{...r,stdout:stdout.replace(n,'wrong')},{...r,stderr:'warning'},{...r,stdout:stdout+'# extra\n'}])assert.throws(()=>checkedVariantRun(changed,m));
});
