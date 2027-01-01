import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validateObligations} from './ts_p0_obligations.mjs';
import {readInventory,validateInventory} from './language-feature-inventory.mjs';
import {selectMapping,parseRun,manifest,manifest11,manifest12,manifest13,manifest14,manifest15,manifest16,manifest17,MANIFEST_VERSION} from './ts_feature_receipts.mjs';
import {readHistoricalFacts,historicalSha} from './ts_matrix_git_facts.mjs';

// Fixed phase-1 mapping policy. Catalog contents are never interpreted as an
// executable selector unless they match this complete reviewed version pin.
// This is an integrity/version guard, NOT an independent trust anchor.
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const REGISTRY='docs/planning/typescript-variant-evidence.json';
const P0='docs/planning/typescript-p0-obligations.json';
const BASE='5c8aecc272fba257a66cbf3d785cd5052b5b211d';
const POLICY='f3d606aead79bd8d9d6422edca5ebbcaaa4e23a7fa6624b6498368a37502ffbe';
const SCHEMA58_POLICY='0d62404e588ff5177195ba1390faab21eebb72b7775208f53e44f02b29590cb9';
const SCHEMA57_POLICY='299c47836bb3c33a001b009d676929701f6fdb3f94c43cd0fcc0c21b457293c0';
const SCHEMA56_POLICY='562637f179aef9fe6fbfba76c6483948782c025311337c23293d6b0cf83dd8ea';
const SCHEMA55_POLICY='3b9f081f1472613e69463218a158b7747ba76dcbefc7fca31fb05e3b16296a61';
const SCHEMA54_POLICY='2a6a66302444a6bd852a270a2c33abc36ba5b7d728b958bc72866b56dba64e2b';
const SCHEMA53_POLICY='d6a8b000d6a482359a94b1219aa6d9e44187e83a3185910912dd9a8ae0da8da0';
const SCHEMA52_POLICY='f247d582037267058d25a4f0df3e9261a075c2fa1a4358925484d23ce281efbc';
const SCHEMA51_POLICY='13cd736b053f6696e8d7389b664533f3f18b22893cf6accd4340cdb57076eacf';
const SCHEMA50_POLICY='1efb8dc326a3c02a776569ae16314e8555b8f5a3073b9272afe40f04b491851c';
const SCHEMA49_POLICY='6ac767b2eeb813e8f1eac68c4418e47d48df7d2aa66c748df5188b0ec71a000d';
const SCHEMA48_POLICY='5163b23db544e2cc4a087237f96a6f11b7535c43083f19ad03cc176b219d7075';
const SCHEMA47_POLICY='010500fa6ab60532544272eca9a2e1d1f944d8a7c28ba0180dcc81ee5e241c91';
const SCHEMA46_POLICY='0c5309f9f65e14751650ab74803b0beb23b4e74df64340aea0159b6b36ac9dcc';
const SCHEMA45_POLICY='52524ff4108979d0f8869595a3b1d13efebf41c916baaa87a28000109848aa5c';
const SCHEMA44_POLICY='9455e3e0a9c14028482511eed145d005e594ec59134de74e60058f549d6f38df';
const SCHEMA43_POLICY='e36ac91fe44bc4b266a76754a3fcc8e07bb5ba9566f0d4fd4f5126144f22cfb1';
const SCHEMA42_POLICY='628b302014c749467e782efb6548a486d9aca9b0204f13c9ad7417b791b139bf';
const SCHEMA41_POLICY='26d4d27f5fb2151a513c23299881625220e5f7b471c3b79cc2047f2b6d24502d';
const SCHEMA40_POLICY='e4aadec5fef3070c69d39c28b1ced7b83d5efb8b3ae81f9ca27ba77c4c9a5606';
const SCHEMA39_POLICY='369fdeb63291593247614d87d2189052892cd45b09c39896d20ea169d4796e9b';
const SCHEMA38_POLICY='63aa1fbcc690006fb44bc56c092ea6ada186cd7496f3f48023ace0e2b835cfa1';
const SCHEMA37_POLICY='dfc66b2c33cf0fbe119c32b2aa285c558f5174e1338546ff594e1e4b1f8b5dfd';
const SCHEMA36_POLICY='2b4964efc3a1a3b1d3b9109b99a36be91a37a3306b2c8785c6d9bcf1b356c157';
const SCHEMA35_POLICY='459eca1f9e501955e57c8346101e8bd23530f0b93953e067e77460eaa428ffc3';
const SCHEMA34_POLICY='62b2bb1aa22103b228cff6b8784c934901d2ca67f76a9812a430feaf9731a91c';
const SCHEMA33_POLICY='ed13ab3d251150bd9e76bee49809ae64e069fe27c420a466f628e095e3d556d3';
const SCHEMA32_POLICY='7309ca6461e93eb0becd4ec0911f5c79160ebb0d337a275b4b9739a355747922';
const SCHEMA31_POLICY='fac15584db87a10e6423b225a4fd2aa5b83586d8aeceace5f43ef52418c69b7f';
const SCHEMA30_POLICY='88b8ffc09317829fcaa38812927f718a62108fe5800e5d67212dadc529b4b0d8';
const SCHEMA29_POLICY='ba68d1b56a27f20618e675f2c9fa353d446688c957033958ae315d421af6b775';
const SCHEMA28_POLICY='ea93e1c273ab4e61c77b990ae6a00ee823b639955af02d3ff458e4312f0965b6';
const SCHEMA27_POLICY='d3c6527a9ed07a1346f19c495e0a15c45c846824f6f0ab081d1fd3d37fea131e';
const SCHEMA26_POLICY='ff364d2a8cfaf133ea6ad6280a0ca06dcabff20b2f498d6b997149b1fc0dfc94';
const SCHEMA25_POLICY='4368798d046a3617e8cca6a24e8a6c25caf65861a357cafbe373a451d8a7d497';
const SCHEMA24_POLICY='156d4b8ecde18181f0e1592c2e97da2e54db8a288c1b47d9b9fe0cb027db935a';
const SCHEMA23_POLICY='a4d94d1f4539b4eee1bd579eda884ca6258214e51f3393a74a59eec350354821';
const SCHEMA22_POLICY='b419ce5fed72c2a959d95cc03df86e747d0cdf50f411275ae4738d53f980e3cf';
const SCHEMA21_POLICY='59867a626de97a226da792522cdeafb6e40375d5df518c1cc71c6c2792ec04d2';
const SCHEMA20_POLICY='2743789a812b804fead59c1a94a3224c6084d181d8ed2d1e39e7683b03d1038d';
const SCHEMA19_POLICY='d59c38a777377bc65d482cbd5ff22d6c57143cc8eeb738e4ce0cd53cce7c2095';
const SCHEMA18_POLICY='73a085b437d84c659f378a7eeaab285b58da26e396748673f52589cda2f510e4';
const SCHEMA17_POLICY='be202f4a6f79b785616be5fe7952fa6b150c16d78eb338bb4125ca9fc7ec7257';
const SCHEMA16_POLICY='c7202a281e653645c1564ef6b9d78a7f01fe23bf9166529d9f27a3d96b4f115a';
const SCHEMA15_POLICY='08c07689715f4513442d604e4463362a6cf21d8c1a54f6244dda5ac89de69d10';
const SCHEMA14_POLICY='9118f480acc69e99238fea219c056de20e70782736e0feb2ac22e5c8f79574e0';
const SCHEMA13_POLICY='a895709ed9227f15c5601815ef4f8539e8b35a5b5c851ecdc44f00ed0f493eae';
const SCHEMA12_POLICY='fef9f17e271c612854f3a1749939fa88425746a8e76a24028894fa4916344fef';
const SCHEMA11_POLICY='23ec3b6a0f1273de5adf91d3c8b7b6a16679fcc032cd850813a6e93ae7f6766f';
const SCHEMA10_POLICY='8a5f4ccb478cbf4f666289275fdf9072f92f8fc88775fb6284a4dd2623fd04cd';
const SCHEMA9_POLICY='ca4bbf0f1f8d750a3bef5bb090ac7e30841313c46feea365b1d5cb136407c283';
const SCHEMA8_POLICY='59dac8d1cd40ef438455b717fb0ab29afc09df30fb8fffd3f0afa29699805cd3';
const SCHEMA7_POLICY='be2ad8dab6d2cb308c27a35f3a9e76c8a10fa9889ef71ac4afae5e367aaa86da';
const SCHEMA6_POLICY='66f2371db92fad53533e17102e8ceec24fe97c41f2b4e05863192b2279f21fee';
const SCHEMA5_POLICY='0dfd9ffc4992016114147955eb953ee19e1a950b8a3abeb0039df8b8bbea5592';
const SCHEMA4_POLICY='8443359e5a1a35b56b793655b310b106384bcdba9dd0e094913de2c964ba3c29';
const SCHEMA3_POLICY='953c544c602c59334f738e0e9b207c684f85cba407ec9b606e93fa508246dba0';
const SCHEMA2_POLICY='9bca51ee9fa53a71fc9d2ec9a687de0d6e9f3b21000a178727322cf4b9d24d7e';
// Reviewed ownership-only helper successor; the original schema-1 registry
// and its emitter blob remain auditable at their exact historical commits.
const PREVIOUS_POLICY='a528877302060cfecb2c253fa0a26ebebcefa432eb2c0bab27ff8fee68f9d590';
const PREVIOUS_REGISTRY_COMMIT='e8b8686fee540ceba2aad64cf7087d963bec4119';
const PREVIOUS_REGISTRY_BLOB='a04c2ae1cc7c1942ad27a6372ec6ab29dbd55eb9';
const HELPER_ORIGIN='63dd5d7a87182cf2dd9bc5a60b6d72ad4212f549';
const OLD_EMITTER=Object.freeze({path:'tools/emitters.mjs',blob:'b0da4abe17a144bdc03c3cbecd0b570d343dcc04'});
const SUCCESSOR_HELPERS=Object.freeze([{path:'tools/emitters.mjs',blob:'d18b576845b659618f16a69d2ef8a72f0dbc453a',originCommit:HELPER_ORIGIN},{path:'tools/bidirectional/ts-type-spelling.mjs',blob:'e0842d3211c9895e768bda8d13526588ef3c31d0',originCommit:HELPER_ORIGIN}].map(Object.freeze));
// Explicit schema-3 successor: only the current shared receipt runner and
// native type-spelling helper change. Both older policy versions and their
// immutable historical inputs are independently checked.
const SCHEMA2_REGISTRY_COMMIT='5f1cada57b7b0f75a64ede00e1d23b7de8944e01';
const SCHEMA2_REGISTRY_BLOB='80e8321b9f5e9b5e9819b6e1e78ef1c8ffc83b0a';
const SCHEMA2_RUNNER=Object.freeze({"path":"tools/ts_feature_receipts.mjs","blob":"daa29eea13e4c3425cea83788f653dbdd34149e8"});
const SCHEMA2_TYPE_LEAF=SUCCESSOR_HELPERS[1];
const CURRENT_RUNNER=Object.freeze({"path":"tools/ts_feature_receipts.mjs","blob":"90a3378daa045e52d6a2b5dfe86cf6deb23c2c7c","originCommit":"bb7b9268132c248590a096328b4f418701f3f26e"});
const CURRENT_TYPE_LEAF=Object.freeze({"path":"tools/bidirectional/ts-type-spelling.mjs","blob":"a4f97ba2be3bcaa7e735472d6c4995e6359a74dc","originCommit":"abbf9c6a81c8e77b5c56ba722e28ac902aeb81da"});
const OLD_CALLABLE=Object.freeze({"path":"test/api/p0-authored-callable-proof.test.mjs","blob":"816256e27f7ac3ed5f8ae2c7616fdfcb14018176"});
const CURRENT_CALLABLE=Object.freeze({"path":"test/api/p0-authored-callable-proof.test.mjs","blob":"8078d7a010b2a81557818e6cc5d2efe11f870891","originCommit":"80a7e1ba233ad95d7da6ea89222fcc79c7541f35"});
const SCHEMA3_HISTORY=Object.freeze({"schemaVersion":3,"registryCommit":"e7adc9d340ec9f2f696a9d710a4092d4015f0a13","registryBlob":"c9a1e4bf074fe33c7ba00351b29b2686ac454656","policyDigest":"953c544c602c59334f738e0e9b207c684f85cba407ec9b606e93fa508246dba0","supersededFixture":{"proofId":"callable-self","path":"test/api/p0-authored-callable-proof.test.mjs","blob":"816256e27f7ac3ed5f8ae2c7616fdfcb14018176","originCommit":"5c8aecc272fba257a66cbf3d785cd5052b5b211d"}});
const CONSTRUCTION_EMITTER=Object.freeze({"path":"tools/emitters.mjs","blob":"8e0fadef594fcf74ecad9470db11e52ffa80834b","originCommit":"451d530fe5ab56ac1446e4ecdf325e3dbb054c8c"});
const CONSTRUCTION_RUNNER=Object.freeze({"path":"tools/ts_feature_receipts.mjs","blob":"29b32532db253401bf475b52a09a070935c241e6","originCommit":"03da9254f7cb2231ccfb886dc58f5144bb60264e"});
const SCHEMA4_HISTORY=Object.freeze({"schemaVersion":4,"registryCommit":"ce984694a82eba9ff3ef78917f9229e4e653f911","registryBlob":"ccbf00a65609209dd95a012dbf58a97aefc982e9","policyDigest":"8443359e5a1a35b56b793655b310b106384bcdba9dd0e094913de2c964ba3c29","manifestVersion":12,"manifestDigest":"c4d1d6f28a58a81ff623e4039b347c14cd5c23a9749887477c24e6da1308d093","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"90a3378daa045e52d6a2b5dfe86cf6deb23c2c7c","originCommit":"bb7b9268132c248590a096328b4f418701f3f26e"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"d18b576845b659618f16a69d2ef8a72f0dbc453a","originCommit":"63dd5d7a87182cf2dd9bc5a60b6d72ad4212f549"}]});
const SCHEMA5_HISTORY=Object.freeze({"schemaVersion":5,"registryCommit":"ea4a9a666dab562cf4a4e2bfbf4ce641ce56baa1","registryBlob":"1ebf1f104b329d90288d735b30f5675a67e947b6","policyDigest":"0dfd9ffc4992016114147955eb953ee19e1a950b8a3abeb0039df8b8bbea5592","manifestVersion":13,"manifestDigest":"75dccd52fd71ac4deb6c3c9254fa9f56dfb380ba733b50d9abd47f9ff390d49b","supersededPins":[{"scope":"shared","path":"package.json","blob":"9652061e89f42d9572a71887beb12b70bda01e17"},{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"29b32532db253401bf475b52a09a070935c241e6","originCommit":"03da9254f7cb2231ccfb886dc58f5144bb60264e"},{"proofId":"cycle-live","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"cycle-eager-tdz","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"cycle-project","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"host-decoy","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"callable-self","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"trivia-line-gap","path":"api/typescript.mjs","blob":"6671773bf9b84c22e59a3610f43d3ba4aa7c2b0a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/ts-type-spelling.mjs","blob":"a4f97ba2be3bcaa7e735472d6c4995e6359a74dc","originCommit":"abbf9c6a81c8e77b5c56ba722e28ac902aeb81da"}]});
const SCHEMA6_PINS=Object.freeze([{"path":"package.json","blob":"dac4e76047a574049fef7aa2b2f83e47c43d1105","originCommit":"a74721712b8992076bceb8a5fdb866d701a3e336"},{"path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"path":"tools/ts_feature_receipts.mjs","blob":"e55c0eb9f861f4464e7b78d79b29643c64bcf83f","originCommit":"df444c79829428ddac0792f85b552a57feda2512"},{"path":"tools/bidirectional/ts-type-spelling.mjs","blob":"50cc872b8958b19c9b933fee4174d622b6dff2fe","originCommit":"b25370efc9f3d58d5832a40f3bea292625c558d6"}].map(Object.freeze));
const SCHEMA6_HISTORY=Object.freeze({"schemaVersion":6,"registryCommit":"ed7f2f5940579c549f02eaed97e600179b5953f1","registryBlob":"e4f6fd025aaefe6da6899c1960b60733edf613e4","policyDigest":"66f2371db92fad53533e17102e8ceec24fe97c41f2b4e05863192b2279f21fee","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ee496730a7261d795568b7fcb7ffb51b2d383a04"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ee496730a7261d795568b7fcb7ffb51b2d383a04"}]});
const SCHEMA7_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"}].map(Object.freeze));
const SCHEMA7_HISTORY=Object.freeze({"schemaVersion":7,"registryCommit":"8b0b80d575ce063322faca999e0e5a89b3f243d3","registryBlob":"0660836d5dbd7d5de2e22b520c5ee183a96fc411","policyDigest":"be2ad8dab6d2cb308c27a35f3a9e76c8a10fa9889ef71ac4afae5e367aaa86da","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"448f1b506eac3e3a90dd475333a11b0ec19de022","originCommit":"83d535f33e965afebab4acea4368623de69576d5"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"8e0fadef594fcf74ecad9470db11e52ffa80834b","originCommit":"451d530fe5ab56ac1446e4ecdf325e3dbb054c8c"}]});
const SCHEMA8_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"},{"path":"tools/emitters.mjs","blob":"d9f3049b2faa221a69d24bfb00b82934524ad9fc","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}].map(Object.freeze));
const SCHEMA8_HISTORY=Object.freeze({"schemaVersion":8,"registryCommit":"03e5ccff6b72c4029b9ad1e11f7fd51ac3ee2a69","registryBlob":"ed085f48b81bc0fbb31ce312be1c7476f974ce45","policyDigest":"59dac8d1cd40ef438455b717fb0ab29afc09df30fb8fffd3f0afa29699805cd3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a3085805caf1f4211c9851478f2f8301b881b365","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}]});
const SCHEMA9_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"}].map(Object.freeze));
const SCHEMA9_HISTORY=Object.freeze({"schemaVersion":9,"registryCommit":"ccbacf50becd64078f033dde71103edbbf72b17c","registryBlob":"023593b193cc2deae6fae326f6fb31cd5071f5d6","policyDigest":"ca4bbf0f1f8d750a3bef5bb090ac7e30841313c46feea365b1d5cb136407c283","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"d9f3049b2faa221a69d24bfb00b82934524ad9fc","originCommit":"9f45c976e3eaddb650009e3bf8cf0b3a45dbecac"}]});
const SCHEMA10_PINS=Object.freeze([{"path":"tools/emitters.mjs","blob":"2287a549fd04f57cdbf53352d9af297cea794e07","originCommit":"5feeda877861cc763c40b32403ebe081d2b0f95b"}].map(Object.freeze));
const SCHEMA10_HISTORY=Object.freeze({"schemaVersion":10,"registryCommit":"48a5037392280fcf65092bed99abe6b116faae7b","registryBlob":"e66b06db088c06902d0b8940bf0aa8bdcc78841e","policyDigest":"8a5f4ccb478cbf4f666289275fdf9072f92f8fc88775fb6284a4dd2623fd04cd","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"b934be14d7dd9afd70609417fc2eaafb988f396f","originCommit":"a4fc2345da9cd8c2fec17cb17792d0c7057476b5"}]});
const SCHEMA11_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"}].map(Object.freeze));
const SCHEMA11_HISTORY=Object.freeze({"schemaVersion":11,"registryCommit":"ac1b8a9ea4f3a0825196609316f3735d40fb3201","registryBlob":"9b14e59815024e093198871e0010a97947c7a440","policyDigest":"23ec3b6a0f1273de5adf91d3c8b7b6a16679fcc032cd850813a6e93ae7f6766f","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8cc807965fe5344f2e9237f2429b9ecd24ddd11b","originCommit":"fb4b54dfac050df865a52f52c95735b8def29c02"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"2287a549fd04f57cdbf53352d9af297cea794e07","originCommit":"5feeda877861cc763c40b32403ebe081d2b0f95b"}]});
const SCHEMA12_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"path":"tools/emitters.mjs","blob":"18dc917a87ab5b5ff9f10fb5ddae3a65a130cb7e","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"}].map(Object.freeze));
const SCHEMA12_HISTORY=Object.freeze({"schemaVersion":12,"registryCommit":"ff43dace4988921648c86a34735c7aeb6ded3fd0","registryBlob":"92efbbc4654bfab6c8139f1edf3a3139ebc134d0","policyDigest":"fef9f17e271c612854f3a1749939fa88425746a8e76a24028894fa4916344fef","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8fc1e283b12386772b33e6e82d36531ecc36d2e1","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"18dc917a87ab5b5ff9f10fb5ddae3a65a130cb7e","originCommit":"3cc021ccbb80c9b9324b4ae72fe81998c9b1c3a0"}]});
const SCHEMA13_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"},{"path":"tools/emitters.mjs","blob":"a714b47d9fc0ae73dd19b2e40372f54a93b01d56","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}].map(Object.freeze));
const SCHEMA13_HISTORY=Object.freeze({"schemaVersion":13,"registryCommit":"e0a46c5fefbcc1165f85061cd8057166ad7b7e27","registryBlob":"fdbe1a8d3d037af39d0a7a3302b2681f774b878f","policyDigest":"a895709ed9227f15c5601815ef4f8539e8b35a5b5c851ecdc44f00ed0f493eae","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"950169b24389eb5f06d132020704e4e8da7c5153","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}]});
const SCHEMA14_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"}].map(Object.freeze));
const SCHEMA14_HISTORY=Object.freeze({"schemaVersion":14,"registryCommit":"729ed6e9496278c5ac75280418dacae31ea3cb0e","registryBlob":"b5f79aa92685eccea75593bc2d158b06bead138a","policyDigest":"9118f480acc69e99238fea219c056de20e70782736e0feb2ac22e5c8f79574e0","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"93bd14749aab30217d5761fb1f2ec6ce2688a0f2","originCommit":"a640462d27e1999ca053558bafafdee885849a3c"}]});
const SCHEMA15_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"}].map(Object.freeze));
const SCHEMA15_HISTORY=Object.freeze({"schemaVersion":15,"registryCommit":"5622128f5469156ad97fbd40b4ccb24767fe7592","registryBlob":"62605f8757a66af9478cdc1845bd987192c1c9ae","policyDigest":"08c07689715f4513442d604e4463362a6cf21d8c1a54f6244dda5ac89de69d10","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ee1a64f098bd46de58b620cd89f48a69239f35a4","originCommit":"5e26d9ecbb3df323630521bb287e2863e7f72465"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"a714b47d9fc0ae73dd19b2e40372f54a93b01d56","originCommit":"fcc40a12a843596e22e6977ee6982584bea23a95"}]});
const SCHEMA16_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"path":"tools/emitters.mjs","blob":"610c807a82d221aec972c0a47f9c0df97b627a60","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"}].map(Object.freeze));
const SCHEMA16_HISTORY=Object.freeze({"schemaVersion":16,"registryCommit":"b78d707cd604c16b90a207889b8fbd97c1e63621","registryBlob":"47088905ef12e9a9274bdb3bc4b3c6ea16bfb092","policyDigest":"c7202a281e653645c1564ef6b9d78a7f01fe23bf9166529d9f27a3d96b4f115a","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"998b719e89ac5e7e33f4ca39f03cf5a23d7d05d5","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"610c807a82d221aec972c0a47f9c0df97b627a60","originCommit":"af0f18a8390e3442acbe5b150879935113d08144"}]});
const SCHEMA17_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"},{"path":"tools/emitters.mjs","blob":"4c5a48f48a1c06d3d05aead25870c8005901df33","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}].map(Object.freeze));
const SCHEMA17_HISTORY=Object.freeze({"schemaVersion":17,"registryCommit":"8f867b007d093c884e94f4dc6a717c00d4186632","registryBlob":"0341d09e0ded3993719b0ffe8f0331045b6dafc8","policyDigest":"be202f4a6f79b785616be5fe7952fa6b150c16d78eb338bb4125ca9fc7ec7257","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a716dc47af7b55d52666c46f30e5d4dd91dbce9c","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}]});
const SCHEMA18_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"}].map(Object.freeze));
const SCHEMA18_HISTORY=Object.freeze({"schemaVersion":18,"registryCommit":"19fa33ec0ef7c317e4bf136e77c37562a0a8365b","registryBlob":"7b28dea9285d6b2bd89a9fdc6c3330d89ab37275","policyDigest":"73a085b437d84c659f378a7eeaab285b58da26e396748673f52589cda2f510e4","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ae8a9058e5b8ce3fbbcca2dd7a56fc9fbec95972","originCommit":"9899f247bd4a6e88f1849bc1d9b7eaad1ff0cc5a"}]});
const SCHEMA19_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"}].map(Object.freeze));
const SCHEMA19_HISTORY=Object.freeze({"schemaVersion":19,"registryCommit":"0b9809ebd1ede99b05fd1c27813305cac7bcc33a","registryBlob":"6a29dcd5d51eced9a78d0e54dd11d25001b24abf","policyDigest":"d59c38a777377bc65d482cbd5ff22d6c57143cc8eeb738e4ce0cd53cce7c2095","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c61f471872729fbf000c600efc83730a101add98","originCommit":"4421a48ea1f42205bbae5c832d51c840740b8cf7"}]});
const SCHEMA20_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"}].map(Object.freeze));
const SCHEMA20_HISTORY=Object.freeze({"schemaVersion":20,"registryCommit":"8a4b5f40fd61777a1e46d7147d7d8107ae017984","registryBlob":"6a34a07fd75d456e9b709733a3baf3f54c9cf291","policyDigest":"2743789a812b804fead59c1a94a3224c6084d181d8ed2d1e39e7683b03d1038d","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a2f32f8c14915c34e58d6e1513dded11cc4a9a68","originCommit":"50f40d7c73d903f378a4a853afec0d68fef254c8"}]});
const SCHEMA21_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"}].map(Object.freeze));
const SCHEMA21_HISTORY=Object.freeze({"schemaVersion":21,"registryCommit":"96decddd200d0292bfb550b1a943bcaf9b02da97","registryBlob":"c30ce81d299fd79a5631fbe4aea76c8f13569d26","policyDigest":"59867a626de97a226da792522cdeafb6e40375d5df518c1cc71c6c2792ec04d2","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6bc18d3569a3979ebcda0e28b60e23edefcc430a","originCommit":"cbb516a530245c6023a5de426376733d08605fc3"}]});
const SCHEMA22_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"}].map(Object.freeze));
const SCHEMA22_HISTORY=Object.freeze({"schemaVersion":22,"registryCommit":"107d5b51c6853ae3073e5d39a418ef19d7ae83e3","registryBlob":"a8401e6d0fd8a7fecf416d765a12c3215a8de772","policyDigest":"b419ce5fed72c2a959d95cc03df86e747d0cdf50f411275ae4738d53f980e3cf","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a5194c6992a618f1f9bed92fce1fad4117fc90e7","originCommit":"143998166473bc07ad3c493f3cd9642a9cff4793"}]});
const SCHEMA23_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"}].map(Object.freeze));
const SCHEMA23_HISTORY=Object.freeze({"schemaVersion":23,"registryCommit":"dc13f61df7bbb52d4eeb347ec37f58152b020926","registryBlob":"7c956069678e6da7ac280850cb11bd06262aff86","policyDigest":"a4d94d1f4539b4eee1bd579eda884ca6258214e51f3393a74a59eec350354821","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"22053ff806e2a1ac6d7e644238c8e0d92d898340","originCommit":"cd668a469ab779f73e889d80f71232c8e77b19b4"}]});
const SCHEMA24_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"}].map(Object.freeze));
const SCHEMA24_HISTORY=Object.freeze({"schemaVersion":24,"registryCommit":"139ef2e2b412870fc8bee01a6b0b1266c93a3879","registryBlob":"d1479bda2f9a318171e14c80e7e30222681e084d","policyDigest":"156d4b8ecde18181f0e1592c2e97da2e54db8a288c1b47d9b9fe0cb027db935a","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"49e9cc32f35be1f75bd7b81455bf455ce183e1fa","originCommit":"aa0d39aa109a29446e51fd98ab3d4e123932e51f"}]});
const SCHEMA25_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"}].map(Object.freeze));
const SCHEMA25_HISTORY=Object.freeze({"schemaVersion":25,"registryCommit":"a2adc0e2a3900d80c5bc9684dc5eeb4c40924681","registryBlob":"38879a044a668a04d44c4325cedcd90fbd08aea8","policyDigest":"4368798d046a3617e8cca6a24e8a6c25caf65861a357cafbe373a451d8a7d497","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6f420a73705433bd3104823325f911cf4e87703c","originCommit":"c8fc7b9ce692929b85fd8bcb3d0a2a1500008664"}]});
const SCHEMA26_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"}].map(Object.freeze));
const SCHEMA26_HISTORY=Object.freeze({"schemaVersion":26,"registryCommit":"1b0af7fce2f4547d2f2c691402a11552c06865a6","registryBlob":"d0c39945a4d1e05ab644f7272aab8061ca9a44a5","policyDigest":"ff364d2a8cfaf133ea6ad6280a0ca06dcabff20b2f498d6b997149b1fc0dfc94","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c39306dfa7cde000443777d722c271c08a8a8db3","originCommit":"0d6a8f87c8e450bbf6bd168ab1b5377649ea7bd0"}]});
const SCHEMA27_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"}].map(Object.freeze));
const SCHEMA27_HISTORY=Object.freeze({"schemaVersion":27,"registryCommit":"0f1c80344c28b43f4ce7bddf068eeea3ea5f8c11","registryBlob":"fb652a9911a55f036e7903e2e9f480c75c1e1d64","policyDigest":"d3c6527a9ed07a1346f19c495e0a15c45c846824f6f0ab081d1fd3d37fea131e","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"4b41e0c8fc33bf4591b47bbdbffe19307f31b5af","originCommit":"f577b7b2dec1998d7f5f6fd050e779dd3eb00c9a"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"4c5a48f48a1c06d3d05aead25870c8005901df33","originCommit":"8443832dfef4cad31973ccba000ccfba7711260a"}]});
const SCHEMA28_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"path":"tools/emitters.mjs","blob":"87d608c0b9dcf0aa0fc1a13502e4166c2ea49fbf","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"}].map(Object.freeze));
const SCHEMA28_HISTORY=Object.freeze({"schemaVersion":28,"registryCommit":"b14950f01b731ce26b52db12e0223c5087eed129","registryBlob":"007c9102b40aac412e95e61dfb4db047404238a4","policyDigest":"ea93e1c273ab4e61c77b990ae6a00ee823b639955af02d3ff458e4312f0965b6","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ab28521be76235dc2d2aaa9456df3e8452cad206","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"87d608c0b9dcf0aa0fc1a13502e4166c2ea49fbf","originCommit":"cff46011b5f87c8835999e4e23bd06e417d68168"}]});
const SCHEMA29_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"path":"tools/emitters.mjs","blob":"e9af4eb3144f69defba64fc594b5aca1c6d336de","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"}].map(Object.freeze));
const SCHEMA29_HISTORY=Object.freeze({"schemaVersion":29,"registryCommit":"ea1a806fbfc310dd7e9818d87c47cd3d7b917616","registryBlob":"0776a028547a651e2e6737edfe79a5d815dacb23","policyDigest":"ba68d1b56a27f20618e675f2c9fa353d446688c957033958ae315d421af6b775","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"819d8ed64ebe23770697d74689503cf302276620","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"e9af4eb3144f69defba64fc594b5aca1c6d336de","originCommit":"3e9203b61f09ebb91fcd2dd59c64e2c4a8a51151"}]});
const SCHEMA30_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"path":"tools/emitters.mjs","blob":"029fe70f6a7306cdfdabbb8e6ac224ea51112e8a","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"}].map(Object.freeze));
const SCHEMA30_HISTORY=Object.freeze({"schemaVersion":30,"registryCommit":"1db26be05311f59373ee6b520f79f4c862233643","registryBlob":"dc30741fd434d27779b3b63139c235531404a777","policyDigest":"88b8ffc09317829fcaa38812927f718a62108fe5800e5d67212dadc529b4b0d8","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"b08768a39f303c5956df3725ba3252702967a61e","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"029fe70f6a7306cdfdabbb8e6ac224ea51112e8a","originCommit":"60eea96cd8d4c7ea975151428f5a718d91cbc70a"}]});
const SCHEMA31_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"path":"tools/emitters.mjs","blob":"b281e92e5b57ebeb3ae0c9e9d250ab2954682f05","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"}].map(Object.freeze));
const SCHEMA31_HISTORY=Object.freeze({"schemaVersion":31,"registryCommit":"41619b7c67e78eb4cc1b3ab5e975d42f0ebc148c","registryBlob":"3df7264b779c9e815f32cf3184c115e851591a98","policyDigest":"fac15584db87a10e6423b225a4fd2aa5b83586d8aeceace5f43ef52418c69b7f","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"a9ffc8dddf3378217a4ab121beb808e16c5db5b7","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"b281e92e5b57ebeb3ae0c9e9d250ab2954682f05","originCommit":"f9cbb2b9d3cf2b0878b9619c5438a6e9bb2b773f"}]});
const SCHEMA32_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"path":"tools/emitters.mjs","blob":"681b016bd9c813543772526ef1874493a9d8c4b1","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"}].map(Object.freeze));
const SCHEMA32_HISTORY=Object.freeze({"schemaVersion":32,"registryCommit":"62fc68d9d5f8bf121107f95cea4f6a9884db6628","registryBlob":"99fa54dffe7a355ffb5485aa52b3f92da72cbe9b","policyDigest":"7309ca6461e93eb0becd4ec0911f5c79160ebb0d337a275b4b9739a355747922","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"ffb14c225cbca85ac048b032103ac1ab686014b3","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"681b016bd9c813543772526ef1874493a9d8c4b1","originCommit":"9e98ae93d0d15abf5dfa291fb33e6bbb978990c5"}]});
const SCHEMA33_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"path":"tools/emitters.mjs","blob":"dad9d6a8f347661ff7eb4da7f99b4d0d2d7eba41","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"}].map(Object.freeze));
const SCHEMA33_HISTORY=Object.freeze({"schemaVersion":33,"registryCommit":"a4a7f55e0a3ddf41f43e4fb2143cf33a7da792d9","registryBlob":"01d4df0d62be39837e2094f8a81a6ea8d466e7fa","policyDigest":"ed13ab3d251150bd9e76bee49809ae64e069fe27c420a466f628e095e3d556d3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c427ca2b74a3c92963795540cca47b13c03a6e73","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"dad9d6a8f347661ff7eb4da7f99b4d0d2d7eba41","originCommit":"e38cf3ff712e5296839c15ec50f54f009838436d"}]});
const SCHEMA34_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"},{"path":"tools/emitters.mjs","blob":"f8f800eff95f4f22e7f24ff99f61aaa97835591e","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}].map(Object.freeze));
const SCHEMA34_HISTORY=Object.freeze({"schemaVersion":34,"registryCommit":"5d8431458a36e4dc850979fe3bef56b03c78139a","registryBlob":"4a64ab9afe71a9e84e1787172325e8d40fa56c92","policyDigest":"62b2bb1aa22103b228cff6b8784c934901d2ca67f76a9812a430feaf9731a91c","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"5c8430277006a25fc7f486a96bbbd5f0a1ba6bb7","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}]});
const SCHEMA35_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"}].map(Object.freeze));
const SCHEMA35_HISTORY=Object.freeze({"schemaVersion":35,"registryCommit":"805d273952f4bc64512f4391968dee401aa34e1b","registryBlob":"7efdbbbc39355f37171bd3c15a5b438550ebd8e1","policyDigest":"459eca1f9e501955e57c8346101e8bd23530f0b93953e067e77460eaa428ffc3","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c2a2b6d4fc9814e3464b9f915df423e412c0f691","originCommit":"0f440ea6720d2bd1e9d3adcea3cdda03238e2c19"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"f8f800eff95f4f22e7f24ff99f61aaa97835591e","originCommit":"efe904e487d8c285d3784fa6cdfedc61d02b8f56"}]});
const SCHEMA36_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"},{"path":"tools/emitters.mjs","blob":"540649ecd9d826ddf23b603b1db26dafd43354e7","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}].map(Object.freeze));
const SCHEMA36_HISTORY=Object.freeze({"schemaVersion":36,"registryCommit":"8e220e516b574443eb2c329fec4302e2a648d45c","registryBlob":"1490dcf2f781844466a195e141c591c87c1c149e","policyDigest":"2b4964efc3a1a3b1d3b9109b99a36be91a37a3306b2c8785c6d9bcf1b356c157","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"6de76cc4a377c84e1ebbf545674e97287a328d2d","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}]});
const SCHEMA37_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"}].map(Object.freeze));
const SCHEMA37_HISTORY=Object.freeze({"schemaVersion":37,"registryCommit":"5619a3134bbc04c350a9013fb34b15e7c44bac22","registryBlob":"2ff921cf069379325043b598a6e8438d1e827ddf","policyDigest":"dfc66b2c33cf0fbe119c32b2aa285c558f5174e1338546ff594e1e4b1f8b5dfd","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"8c178b8d5b62df0f756137a2a4716b419a34e2fc","originCommit":"be5f20cd10b627d1fc482625ae87dcd16ba61431"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"540649ecd9d826ddf23b603b1db26dafd43354e7","originCommit":"f7db6a4cfa5e08d86af587874b0d2cfb87c09182"}]});
const SCHEMA38_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"path":"tools/emitters.mjs","blob":"67feb3894f406001f669de1528875344806c586d","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"}].map(Object.freeze));
const SCHEMA38_HISTORY=Object.freeze({"schemaVersion":38,"registryCommit":"e0ab1208b208bd0d045de071cdb9dec6b944719d","registryBlob":"065595850101f5586ef87b2ee4e9c659241d5742","policyDigest":"63aa1fbcc690006fb44bc56c092ea6ada186cd7496f3f48023ace0e2b835cfa1","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"90e3850b2147736439df271b86d35d7d06eb0a06","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"}]});
const SCHEMA39_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"}].map(Object.freeze));
const SCHEMA39_HISTORY=Object.freeze({"schemaVersion":39,"registryCommit":"046d113b47d6e0daf91f000067fccdc74d215334","registryBlob":"31712f8411f6bfdf86b4bf0e7896206499cdc169","policyDigest":"369fdeb63291593247614d87d2189052892cd45b09c39896d20ea169d4796e9b","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"e12ac6ce6fa5725697e302c27242445d256bfd61","originCommit":"41186e2365f54f43a52c1662eb881dfc09abcf04"}]});
const SCHEMA40_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"}].map(Object.freeze));
const SCHEMA40_HISTORY=Object.freeze({"schemaVersion":40,"registryCommit":"3549b6ed8bd242721212be49604387aca570259b","registryBlob":"89fc94dbf596026d052a2ebe7bbfafeacbc776b9","policyDigest":"e4aadec5fef3070c69d39c28b1ced7b83d5efb8b3ae81f9ca27ba77c4c9a5606","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"70f602f66e6e2620a34d5b40a1a10e534f94f0de","originCommit":"23d44c6b43c2b01378e588281fd4cfce2060ddc7"}]});
const SCHEMA41_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"}].map(Object.freeze));
const SCHEMA41_HISTORY=Object.freeze({"schemaVersion":41,"registryCommit":"29f99a4def6a3dcc6ada54706d8e4ac6f7ea28c1","registryBlob":"33fc714d87a710811bdd8cf4598e57bbd8d69d11","policyDigest":"26d4d27f5fb2151a513c23299881625220e5f7b471c3b79cc2047f2b6d24502d","manifestVersion":14,"manifestDigest":"2ff7c8c8897f27bbdafff2653e95d0f13ef4845907647ec1b16ded3ffd990803","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"e55c0eb9f861f4464e7b78d79b29643c64bcf83f","originCommit":"df444c79829428ddac0792f85b552a57feda2512"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"6415ff5a903b7ada96c4d42a706e8a7468291c82"},{"proofId":"trivia-line-gap","path":"tools/ts_project_gate.mjs","blob":"5e731737c53a01ebc5ccac77959abb1ec9aa5954"}]});
const SCHEMA42_PINS=Object.freeze([{"path":"tools/ts_feature_receipts.mjs","blob":"fad3017104de389b79ad47b99aa1aaeaf7da853d","originCommit":"d0faca6f0bc2e5ec4f2a7d3a8464b4aa6b755e8f"},{"path":"tools/bidirectional/dsl.mjs","blob":"e4c87cff9bfb86e42a3ad207daaca35ab4e2b7b6","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"},{"path":"tools/ts_project_gate.mjs","blob":"fb7d0d8aca97296814a4cd83e3bc098d12692c94","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}].map(Object.freeze));
const SCHEMA42_HISTORY=Object.freeze({"schemaVersion":42,"registryCommit":"3b0a9e920bc4b22f0eb1a04fdbfe715629982184","registryBlob":"5bc77c47078efe94a759f2979e67801e15a948c3","policyDigest":"628b302014c749467e782efb6548a486d9aca9b0204f13c9ad7417b791b139bf","manifestVersion":15,"manifestDigest":"84df912934ee44a38fdf4d74caa65029b1fb4319993c781e94f07a306151e62a","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"fad3017104de389b79ad47b99aa1aaeaf7da853d","originCommit":"d0faca6f0bc2e5ec4f2a7d3a8464b4aa6b755e8f"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"67feb3894f406001f669de1528875344806c586d","originCommit":"71296182e261622a7fc3834f6c806d1b3528aec6"},{"proofId":"trivia-line-gap","path":"tools/ts_project_gate.mjs","blob":"fb7d0d8aca97296814a4cd83e3bc098d12692c94","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}]});
const SCHEMA43_PINS=Object.freeze([{"path":"tools/ts_feature_receipts.mjs","blob":"03a20c52857a545d191e8a9e488bd93211ffdb43","originCommit":"0642a1c19bc6816d4158a63633143f6e9e975b17"},{"path":"tools/emitters.mjs","blob":"96c1b5d2c06f7c82a54e7153ad18a07c51d85537","originCommit":"95825c795344115d104e7d2f787524ef938101d3"},{"path":"tools/ts_project_gate.mjs","blob":"f6ca7ab80e9e1f3b6ae2ffb3d835b6adb90f7c6a","originCommit":"95825c795344115d104e7d2f787524ef938101d3"}].map(Object.freeze));
const SCHEMA43_HISTORY=Object.freeze({"schemaVersion":43,"registryCommit":"6253deaf89bbbf75b62a99687eb450be59a9f3bb","registryBlob":"33acb765a278419a1a0c01bd690a8b6d81161632","policyDigest":"e36ac91fe44bc4b266a76754a3fcc8e07bb5ba9566f0d4fd4f5126144f22cfb1","manifestVersion":16,"manifestDigest":"ffb453e264770922a8f7d535ff3fd79bd0979ba9efb09fd679bfaa0d4f6192cd","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"03a20c52857a545d191e8a9e488bd93211ffdb43","originCommit":"0642a1c19bc6816d4158a63633143f6e9e975b17"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"96c1b5d2c06f7c82a54e7153ad18a07c51d85537","originCommit":"95825c795344115d104e7d2f787524ef938101d3"}]});
const SCHEMA44_PINS=Object.freeze([{"path":"tools/ts_feature_receipts.mjs","blob":"2a41c3ff71211a3caf4570e5aa2cd53af6f54327","originCommit":"64d75176119aebbb566fa6c9ba7b7e841ef178e0"},{"path":"tools/emitters.mjs","blob":"a3079d3c7c65f4f01da7fb975f1861b7e7824bf3","originCommit":"b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78"}].map(Object.freeze));
const SCHEMA44_HISTORY=Object.freeze({"schemaVersion":44,"registryCommit":"2cfaca208f49572882cadbc7e7744ae5549de1a1","registryBlob":"95a4acc07b788842741cd09721e9552a441d3e41","policyDigest":"9455e3e0a9c14028482511eed145d005e594ec59134de74e60058f549d6f38df","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"a3079d3c7c65f4f01da7fb975f1861b7e7824bf3","originCommit":"b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78"}]});
const SCHEMA45_PINS=Object.freeze([{"path":"tools/emitters.mjs","blob":"4db4644922e623e47c7adbc6144aafeaf9aa9ea7","originCommit":"096196b25998802147c4d16326e3497194d44e7f"}].map(Object.freeze));
const SCHEMA45_HISTORY=Object.freeze({"schemaVersion":45,"registryCommit":"a522c5d84c886ca20eaabf5fe6e371e49e4b0d48","registryBlob":"8ff14465a59b0e78d0deee5f8341bd83f25bb683","policyDigest":"52524ff4108979d0f8869595a3b1d13efebf41c916baaa87a28000109848aa5c","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"4db4644922e623e47c7adbc6144aafeaf9aa9ea7","originCommit":"096196b25998802147c4d16326e3497194d44e7f"}]});
const SCHEMA46_PINS=Object.freeze([{"path":"tools/emitters.mjs","blob":"f2402f7c2c69a83cef7f4b2e88831f0da7951d37","originCommit":"32fa0fa51519ef1ee7171c62e2e27bfb14701eea"}].map(Object.freeze));
const SCHEMA46_HISTORY=Object.freeze({"schemaVersion":46,"registryCommit":"dcda5f830aee3f238fcdcdc0fbb08761375cdc2e","registryBlob":"b5ee7cdc6e1afc17fefc1219dc9ca3b7e02fac22","policyDigest":"0c5309f9f65e14751650ab74803b0beb23b4e74df64340aea0159b6b36ac9dcc","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"f2402f7c2c69a83cef7f4b2e88831f0da7951d37","originCommit":"32fa0fa51519ef1ee7171c62e2e27bfb14701eea"}]});
const SCHEMA47_PINS=Object.freeze([{"path":"tools/emitters.mjs","blob":"56a514afe5a2631b60311d029d07ed0f8870564d","originCommit":"7494023d8b81676f20d3723ed15e08562fe43419"}].map(Object.freeze));
const SCHEMA47_HISTORY=Object.freeze({"schemaVersion":47,"registryCommit":"2299eed25510d9168064798743598fd1c0b89de8","registryBlob":"348a82514d7c2d758080d904f78bb3d19857ad16","policyDigest":"010500fa6ab60532544272eca9a2e1d1f944d8a7c28ba0180dcc81ee5e241c91","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"e4c87cff9bfb86e42a3ad207daaca35ab4e2b7b6","originCommit":"ac0aa78dfbcfb86a3515116310722c2e8bfe3297"}]});
const SCHEMA48_PINS=Object.freeze([{"path":"tools/bidirectional/dsl.mjs","blob":"124eb878ca060e9529953ece00d74f4a74d09771","originCommit":"db157b2f4f68e5fcb120f04691c982d6d703a517"}].map(Object.freeze));
const SCHEMA48_HISTORY=Object.freeze({"schemaVersion":48,"registryCommit":"5adc248d073543074e015bc54b90f92f1bdb801d","registryBlob":"04b650116abd65043a81b42aa4dc0f9a8e63f990","policyDigest":"5163b23db544e2cc4a087237f96a6f11b7535c43083f19ad03cc176b219d7075","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"124eb878ca060e9529953ece00d74f4a74d09771","originCommit":"db157b2f4f68e5fcb120f04691c982d6d703a517"}]});
const SCHEMA49_PINS=Object.freeze([{"path":"tools/bidirectional/dsl.mjs","blob":"855a751f315d4291d27554a3dee915b740c25edb","originCommit":"48a31a67c3a910b393b30791b684becde5791106"}].map(Object.freeze));
const SCHEMA49_HISTORY=Object.freeze({"schemaVersion":49,"registryCommit":"da143bbbf6718b391cbd584336783bdf81e6c09c","registryBlob":"4a07f0ff71a9e2d3ff1745a27e91a64143c39f8c","policyDigest":"6ac767b2eeb813e8f1eac68c4418e47d48df7d2aa66c748df5188b0ec71a000d","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"855a751f315d4291d27554a3dee915b740c25edb","originCommit":"48a31a67c3a910b393b30791b684becde5791106"}]});
const SCHEMA50_PINS=Object.freeze([{"path":"tools/bidirectional/dsl.mjs","blob":"e091044fdf6a347e8315a73801eb23739e8ec58f","originCommit":"97a55aae3ec6003645e5e7c58bed5c5e625b9cf8"}].map(Object.freeze));
const SCHEMA50_HISTORY=Object.freeze({"schemaVersion":50,"registryCommit":"927a046e51b3bcb4838ebf42ecd229658339d792","registryBlob":"b0f1e7c74219e5f1d69ddb5e0299401d106961e9","policyDigest":"1efb8dc326a3c02a776569ae16314e8555b8f5a3073b9272afe40f04b491851c","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"f0c76b890934aae4fe60ef959bf0be40a4770a15","originCommit":"2b539c132b62c0539e8ef19fefc22d20855c569b"}]});
const SCHEMA51_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"}].map(Object.freeze));
const SCHEMA51_HISTORY=Object.freeze({"schemaVersion":51,"registryCommit":"b092fbba203fd166002bdfe69575603608ead12a","registryBlob":"da2397b1274e8cb9a6c9e2d2736d6391ef25593f","policyDigest":"13cd736b053f6696e8d7389b664533f3f18b22893cf6accd4340cdb57076eacf","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"406d66eae6bc9ab9ffe92be6cc3548578e26d951","originCommit":"f3e37f6e6c57f22308963c89f6e755ff43d92f6f"}]});
const SCHEMA52_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"}].map(Object.freeze));
const SCHEMA52_HISTORY=Object.freeze({"schemaVersion":52,"registryCommit":"8e20aca55bdf141110b79e0b3c94d8813d20855f","registryBlob":"bf230f3b8c68ec0122e3e38d235e8cbbe1123dea","policyDigest":"f247d582037267058d25a4f0df3e9261a075c2fa1a4358925484d23ce281efbc","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"77635a09b11b34f8a58a4ab8abe6726d9882d0f5","originCommit":"7d9e7f6e7748765b12d0e513a23e5752b6a92846"}]});
const SCHEMA53_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"}].map(Object.freeze));
const SCHEMA53_HISTORY=Object.freeze({"schemaVersion":53,"registryCommit":"c840bd2d50068b8ea64372518c0ec8e3aa5169b9","registryBlob":"2c61442dca7643a65487e5533275c24526950f2b","policyDigest":"d6a8b000d6a482359a94b1219aa6d9e44187e83a3185910912dd9a8ae0da8da0","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c109e6126be86e45484d8652fa497e6a35627dd8","originCommit":"39146d7a27fa4380c23063c2cffa95b86d8645d0"}]});
const SCHEMA54_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"}].map(Object.freeze));
const SCHEMA54_HISTORY=Object.freeze({"schemaVersion":54,"registryCommit":"791fe367d424e54a8dc636d05987d53f10617cb5","registryBlob":"b0954dab2650a950c42e8ca8ef2c5f2d0719860b","policyDigest":"2a6a66302444a6bd852a270a2c33abc36ba5b7d728b958bc72866b56dba64e2b","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"d67524441d242f67cd2e8a4160f95b4d4ad8f509","originCommit":"cf966100907b258e9645d4c2ffba4c1eee8f3dba"}]});
const SCHEMA55_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"}].map(Object.freeze));
const SCHEMA55_HISTORY=Object.freeze({"schemaVersion":55,"registryCommit":"43e006430a8d5dc40a56163d9c9eb94bf6bbc7e8","registryBlob":"f6a85d0dd7e840137870305af73a122e428fa0f8","policyDigest":"3b9f081f1472613e69463218a158b7747ba76dcbefc7fca31fb05e3b16296a61","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"3990a9c921e56d13a43fde04a877d7bbccb32adc","originCommit":"5afde83c9874ad4e71483acb1801d68c361789fd"},{"proofId":"trivia-line-gap","path":"tools/emitters.mjs","blob":"56a514afe5a2631b60311d029d07ed0f8870564d","originCommit":"7494023d8b81676f20d3723ed15e08562fe43419"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"e091044fdf6a347e8315a73801eb23739e8ec58f","originCommit":"97a55aae3ec6003645e5e7c58bed5c5e625b9cf8"}]});
const SCHEMA56_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"path":"tools/emitters.mjs","blob":"2a1ced8c52c6e78fd9daf530503554aa36c4315f","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"path":"tools/bidirectional/dsl.mjs","blob":"d430240255974800cfdd2e43c7534dbc5124a908","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"}].map(Object.freeze));
const SCHEMA56_HISTORY=Object.freeze({"schemaVersion":56,"registryCommit":"bd5d5fd32af1327225161824ac37781f5926518d","registryBlob":"3f960652fb0d45a620416621a94b2430c84079c1","policyDigest":"562637f179aef9fe6fbfba76c6483948782c025311337c23293d6b0cf83dd8ea","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"c0748262d01fd5a0e7c8554c9810ef3f3d6052b5","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"d430240255974800cfdd2e43c7534dbc5124a908","originCommit":"13352f8afa0fc6896eb7ae00d3db4e823b646b1b"}]});
const SCHEMA57_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"path":"tools/bidirectional/dsl.mjs","blob":"a92d323fa4c90b9a2bcb5cff2a9e88e825f93dd1","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"}].map(Object.freeze));
const SCHEMA57_HISTORY=Object.freeze({"schemaVersion":57,"registryCommit":"c95a5ce4dc9241f9780ac7fbbd720b493914c7df","registryBlob":"13aa2946c76ae83bdb3f1237d6cb57778eadf0e4","policyDigest":"299c47836bb3c33a001b009d676929701f6fdb3f94c43cd0fcc0c21b457293c0","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"proofId":"callable-self","path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/index.mjs","blob":"975a162011b822efa6f5c99b46db2511a6c4d06f","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/dsl.mjs","blob":"a92d323fa4c90b9a2bcb5cff2a9e88e825f93dd1","originCommit":"c7bf5ed494c41d558b9a076914aefde836bce5d6"}]});
const SCHEMA58_PINS=Object.freeze([{"path":"tools/bidirectional/index.mjs","blob":"722ca30d700f40b4394034784f94bef06f482117","originCommit":"faef795728c446ab1c8448b950c819b6185bbc8e"},{"path":"tools/bidirectional/dsl.mjs","blob":"75587e04c108d5c1a3e82455e98c56dbfdf8c332","originCommit":"faef795728c446ab1c8448b950c819b6185bbc8e"}].map(Object.freeze));
const SCHEMA59_PINS=Object.freeze([{"path":"package.json","blob":"f1f4e054b446b1eab2cd7a9fa82d927c7ce4558c","originCommit":"3915ac7a6086117ea345a023da8b8868a8766156"},{"path":"tools/ts_feature_receipts.mjs","blob":"94306ff7101e57cd3591777b2314d9a128311e6a","originCommit":"d1b66df998ffa06a7ff639cd908dc2317881afb1"},{"path":"api/typescript.mts","blob":"cb186c4c9288195d38dfdc72edca18da2a19596f","originCommit":"3915ac7a6086117ea345a023da8b8868a8766156"},{"path":"api/index.mts","blob":"5496c1091b8e1c487db7cc4099d390f7427fde2e","originCommit":"3915ac7a6086117ea345a023da8b8868a8766156"}].map(Object.freeze));
const SCHEMA58_HISTORY=Object.freeze({"schemaVersion":58,"registryCommit":"179398a639b3ea958560bd1a6a93b53d58b0cc4a","registryBlob":"cb984b0efc6834dc446270ab8589cdecb89141e9","policyDigest":"0d62404e588ff5177195ba1390faab21eebb72b7775208f53e44f02b29590cb9","manifestVersion":17,"manifestDigest":"024b66910d21daaf289116ee41694c0ef97333556609c617b1a178e518201057","supersededPins":[{"scope":"shared","path":"package.json","blob":"dac4e76047a574049fef7aa2b2f83e47c43d1105","originCommit":"a74721712b8992076bceb8a5fdb866d701a3e336"},{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"2a41c3ff71211a3caf4570e5aa2cd53af6f54327","originCommit":"64d75176119aebbb566fa6c9ba7b7e841ef178e0"},{"proofId":"cycle-live","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"cycle-eager-tdz","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"cycle-project","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"host-decoy","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"callable-self","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"trivia-line-gap","path":"api/typescript.mjs","blob":"2b3df64deae4f72d33175813f12da6a6e5271214","originCommit":"021922afdbb1160d83b5628895bf1cc48a672cba"},{"proofId":"trivia-line-gap","path":"api/index.mjs","blob":"8981775f19c0759de8f747c318a0dac7285c0352"}]});

const CURRENT_ORIGINS=Object.freeze([CONSTRUCTION_EMITTER,CURRENT_CALLABLE,...SCHEMA6_PINS,...SCHEMA7_PINS,...SCHEMA8_PINS,...SCHEMA9_PINS,...SCHEMA10_PINS,...SCHEMA11_PINS,...SCHEMA12_PINS,...SCHEMA13_PINS,...SCHEMA14_PINS,...SCHEMA15_PINS,...SCHEMA16_PINS,...SCHEMA17_PINS,...SCHEMA18_PINS,...SCHEMA19_PINS,...SCHEMA20_PINS,...SCHEMA21_PINS,...SCHEMA22_PINS,...SCHEMA23_PINS,...SCHEMA24_PINS,...SCHEMA25_PINS,...SCHEMA26_PINS,...SCHEMA27_PINS,...SCHEMA28_PINS,...SCHEMA29_PINS,...SCHEMA30_PINS,...SCHEMA31_PINS,...SCHEMA32_PINS,...SCHEMA33_PINS,...SCHEMA34_PINS,...SCHEMA35_PINS,...SCHEMA36_PINS,...SCHEMA37_PINS,...SCHEMA38_PINS,...SCHEMA39_PINS,...SCHEMA40_PINS,...SCHEMA41_PINS,...SCHEMA42_PINS,...SCHEMA43_PINS,...SCHEMA44_PINS,...SCHEMA45_PINS,...SCHEMA46_PINS,...SCHEMA47_PINS,...SCHEMA48_PINS,...SCHEMA49_PINS,...SCHEMA50_PINS,...SCHEMA51_PINS,...SCHEMA52_PINS,...SCHEMA53_PINS,...SCHEMA54_PINS,...SCHEMA55_PINS,...SCHEMA56_PINS,...SCHEMA57_PINS,...SCHEMA58_PINS,...SCHEMA59_PINS]);
const SCHEMA2_HISTORY=Object.freeze({"schemaVersion":2,"registryCommit":"5f1cada57b7b0f75a64ede00e1d23b7de8944e01","registryBlob":"80e8321b9f5e9b5e9819b6e1e78ef1c8ffc83b0a","policyDigest":"9bca51ee9fa53a71fc9d2ec9a687de0d6e9f3b21000a178727322cf4b9d24d7e","manifestVersion":11,"manifestDigest":"1a3dcc133fd76907f80336a3132c433fe1d95e20113ecfa48bc6669c639751df","supersededPins":[{"scope":"shared","path":"tools/ts_feature_receipts.mjs","blob":"daa29eea13e4c3425cea83788f653dbdd34149e8","originCommit":"5c8aecc272fba257a66cbf3d785cd5052b5b211d"},{"proofId":"trivia-line-gap","path":"tools/bidirectional/ts-type-spelling.mjs","blob":"e0842d3211c9895e768bda8d13526588ef3c31d0","originCommit":"63dd5d7a87182cf2dd9bc5a60b6d72ad4212f549"}]});
const HISTORY_PINS=Object.freeze([
  {path:REGISTRY,blob:PREVIOUS_REGISTRY_BLOB,originCommit:PREVIOUS_REGISTRY_COMMIT},
  {...OLD_EMITTER,originCommit:BASE},
  {path:REGISTRY,blob:SCHEMA2_REGISTRY_BLOB,originCommit:SCHEMA2_REGISTRY_COMMIT},
  {...SCHEMA2_RUNNER,originCommit:BASE},SCHEMA2_TYPE_LEAF,
  {path:REGISTRY,blob:SCHEMA3_HISTORY.registryBlob,originCommit:SCHEMA3_HISTORY.registryCommit},
  {...OLD_CALLABLE,originCommit:BASE},
  {path:REGISTRY,blob:SCHEMA4_HISTORY.registryBlob,originCommit:SCHEMA4_HISTORY.registryCommit},
  CURRENT_RUNNER,SUCCESSOR_HELPERS[0],
  {path:REGISTRY,blob:SCHEMA5_HISTORY.registryBlob,originCommit:SCHEMA5_HISTORY.registryCommit},
  ...SCHEMA5_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA6_HISTORY.registryBlob,originCommit:SCHEMA6_HISTORY.registryCommit},
  ...SCHEMA6_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA7_HISTORY.registryBlob,originCommit:SCHEMA7_HISTORY.registryCommit},
  ...SCHEMA7_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA8_HISTORY.registryBlob,originCommit:SCHEMA8_HISTORY.registryCommit},
  ...SCHEMA8_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA9_HISTORY.registryBlob,originCommit:SCHEMA9_HISTORY.registryCommit},
  ...SCHEMA9_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA10_HISTORY.registryBlob,originCommit:SCHEMA10_HISTORY.registryCommit},
  ...SCHEMA10_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA11_HISTORY.registryBlob,originCommit:SCHEMA11_HISTORY.registryCommit},
  ...SCHEMA11_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA12_HISTORY.registryBlob,originCommit:SCHEMA12_HISTORY.registryCommit},
  ...SCHEMA12_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA13_HISTORY.registryBlob,originCommit:SCHEMA13_HISTORY.registryCommit},
  ...SCHEMA13_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA14_HISTORY.registryBlob,originCommit:SCHEMA14_HISTORY.registryCommit},
  ...SCHEMA14_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA15_HISTORY.registryBlob,originCommit:SCHEMA15_HISTORY.registryCommit},
  ...SCHEMA15_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA16_HISTORY.registryBlob,originCommit:SCHEMA16_HISTORY.registryCommit},
  ...SCHEMA16_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA17_HISTORY.registryBlob,originCommit:SCHEMA17_HISTORY.registryCommit},
  ...SCHEMA17_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA18_HISTORY.registryBlob,originCommit:SCHEMA18_HISTORY.registryCommit},
  ...SCHEMA18_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA19_HISTORY.registryBlob,originCommit:SCHEMA19_HISTORY.registryCommit},
  ...SCHEMA19_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA20_HISTORY.registryBlob,originCommit:SCHEMA20_HISTORY.registryCommit},
  ...SCHEMA20_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA21_HISTORY.registryBlob,originCommit:SCHEMA21_HISTORY.registryCommit},
  ...SCHEMA21_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA22_HISTORY.registryBlob,originCommit:SCHEMA22_HISTORY.registryCommit},
  ...SCHEMA22_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA23_HISTORY.registryBlob,originCommit:SCHEMA23_HISTORY.registryCommit},
  ...SCHEMA23_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA24_HISTORY.registryBlob,originCommit:SCHEMA24_HISTORY.registryCommit},
  ...SCHEMA24_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA25_HISTORY.registryBlob,originCommit:SCHEMA25_HISTORY.registryCommit},
  ...SCHEMA25_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA26_HISTORY.registryBlob,originCommit:SCHEMA26_HISTORY.registryCommit},
  ...SCHEMA26_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA27_HISTORY.registryBlob,originCommit:SCHEMA27_HISTORY.registryCommit},
  ...SCHEMA27_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA28_HISTORY.registryBlob,originCommit:SCHEMA28_HISTORY.registryCommit},
  ...SCHEMA28_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA29_HISTORY.registryBlob,originCommit:SCHEMA29_HISTORY.registryCommit},
  ...SCHEMA29_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA30_HISTORY.registryBlob,originCommit:SCHEMA30_HISTORY.registryCommit},
  ...SCHEMA30_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA31_HISTORY.registryBlob,originCommit:SCHEMA31_HISTORY.registryCommit},
  ...SCHEMA31_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA32_HISTORY.registryBlob,originCommit:SCHEMA32_HISTORY.registryCommit},
  ...SCHEMA32_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA33_HISTORY.registryBlob,originCommit:SCHEMA33_HISTORY.registryCommit},
  ...SCHEMA33_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA34_HISTORY.registryBlob,originCommit:SCHEMA34_HISTORY.registryCommit},
  ...SCHEMA34_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA35_HISTORY.registryBlob,originCommit:SCHEMA35_HISTORY.registryCommit},
  ...SCHEMA35_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA36_HISTORY.registryBlob,originCommit:SCHEMA36_HISTORY.registryCommit},
  ...SCHEMA36_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA37_HISTORY.registryBlob,originCommit:SCHEMA37_HISTORY.registryCommit},
  ...SCHEMA37_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA38_HISTORY.registryBlob,originCommit:SCHEMA38_HISTORY.registryCommit},
  ...SCHEMA38_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA39_HISTORY.registryBlob,originCommit:SCHEMA39_HISTORY.registryCommit},
  ...SCHEMA39_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA40_HISTORY.registryBlob,originCommit:SCHEMA40_HISTORY.registryCommit},
  ...SCHEMA40_HISTORY.supersededPins.map(({proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA41_HISTORY.registryBlob,originCommit:SCHEMA41_HISTORY.registryCommit},
  ...SCHEMA41_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA42_HISTORY.registryBlob,originCommit:SCHEMA42_HISTORY.registryCommit},
  ...SCHEMA42_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA43_HISTORY.registryBlob,originCommit:SCHEMA43_HISTORY.registryCommit},
  ...SCHEMA43_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA44_HISTORY.registryBlob,originCommit:SCHEMA44_HISTORY.registryCommit},
  ...SCHEMA44_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA45_HISTORY.registryBlob,originCommit:SCHEMA45_HISTORY.registryCommit},
  ...SCHEMA45_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA46_HISTORY.registryBlob,originCommit:SCHEMA46_HISTORY.registryCommit},
  ...SCHEMA46_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA47_HISTORY.registryBlob,originCommit:SCHEMA47_HISTORY.registryCommit},
  ...SCHEMA47_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA48_HISTORY.registryBlob,originCommit:SCHEMA48_HISTORY.registryCommit},
  ...SCHEMA48_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA49_HISTORY.registryBlob,originCommit:SCHEMA49_HISTORY.registryCommit},
  ...SCHEMA49_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA50_HISTORY.registryBlob,originCommit:SCHEMA50_HISTORY.registryCommit},
  ...SCHEMA50_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA51_HISTORY.registryBlob,originCommit:SCHEMA51_HISTORY.registryCommit},
  ...SCHEMA51_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA52_HISTORY.registryBlob,originCommit:SCHEMA52_HISTORY.registryCommit},
  ...SCHEMA52_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA53_HISTORY.registryBlob,originCommit:SCHEMA53_HISTORY.registryCommit},
  ...SCHEMA53_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA54_HISTORY.registryBlob,originCommit:SCHEMA54_HISTORY.registryCommit},
  ...SCHEMA54_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA55_HISTORY.registryBlob,originCommit:SCHEMA55_HISTORY.registryCommit},
  ...SCHEMA55_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA56_HISTORY.registryBlob,originCommit:SCHEMA56_HISTORY.registryCommit},
  ...SCHEMA56_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA57_HISTORY.registryBlob,originCommit:SCHEMA57_HISTORY.registryCommit},
  ...SCHEMA57_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE})),
  {path:REGISTRY,blob:SCHEMA58_HISTORY.registryBlob,originCommit:SCHEMA58_HISTORY.registryCommit},
  ...SCHEMA58_HISTORY.supersededPins.map(({scope,proofId,...p})=>({...p,originCommit:p.originCommit??BASE}))
].map(Object.freeze));
export const variantHistoricalPins=()=>HISTORY_PINS;
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const variantDigest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const read=(root,p)=>JSON.parse(readFileSync(resolve(root,p),'utf8'));
const previousPolicy={schemaVersion:1,baselineCommit:BASE,registryCommit:PREVIOUS_REGISTRY_COMMIT,registryBlob:PREVIOUS_REGISTRY_BLOB,policyDigest:PREVIOUS_POLICY,supersededHelper:{proofId:'trivia-line-gap',...OLD_EMITTER,originCommit:BASE}};
// Only explicitly reviewed current origins are accepted; all other observations retain the original baseline.
function pinOrigin(pin){
  if(!Object.hasOwn(pin,'originCommit'))return BASE;
  if(!CURRENT_ORIGINS.some(p=>variantDigest(p)===variantDigest(pin)))throw Error('Unreviewed current helper origin');
  return pin.originCommit;
}
function reconstructedSchema58(registry){
  if(registry.schemaVersion!==59||variantDigest(registry.previousSchema58)!==variantDigest(SCHEMA58_HISTORY))throw Error('Invalid schema-58 history identity');
  const old=structuredClone(registry);old.schemaVersion=58;delete old.previousSchema58;
  for(const {scope,proofId,...p} of SCHEMA58_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const successorPath=p.path==='api/typescript.mjs'?'api/typescript.mts':p.path==='api/index.mjs'?'api/index.mts':p.path;
    const i=pins?.findIndex(x=>x.path===successorPath),next=SCHEMA59_PINS.find(x=>x.path===successorPath);
    if(i===undefined||i<0||!next||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-59 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA58_POLICY)throw Error('Schema-58 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema58History(previous,registry){
  if(variantDigest(previous)!==SCHEMA58_POLICY||variantDigest(reconstructedSchema58(registry))!==variantDigest(previous))throw Error('Historical schema-58 variant policy differs');
}
function reconstructedSchema57(current){
  const registry=reconstructedSchema58(current);
  if(registry.schemaVersion!==58||variantDigest(registry.previousSchema57)!==variantDigest(SCHEMA57_HISTORY))throw Error('Invalid schema-57 history identity');
  const old=structuredClone(registry);old.schemaVersion=57;delete old.previousSchema57;
  for(const {scope,proofId,...p} of SCHEMA57_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA58_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-58 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA57_POLICY)throw Error('Schema-57 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema57History(previous,registry){
  if(variantDigest(previous)!==SCHEMA57_POLICY||variantDigest(reconstructedSchema57(registry))!==variantDigest(previous))throw Error('Historical schema-57 variant policy differs');
}
function reconstructedSchema56(current){
  const registry=reconstructedSchema57(current);
  if(registry.schemaVersion!==57||variantDigest(registry.previousSchema56)!==variantDigest(SCHEMA56_HISTORY))throw Error('Invalid schema-56 history identity');
  const old=structuredClone(registry);old.schemaVersion=56;delete old.previousSchema56;
  for(const {scope,proofId,...p} of SCHEMA56_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA57_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-57 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA56_POLICY)throw Error('Schema-56 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema56History(previous,registry){
  if(variantDigest(previous)!==SCHEMA56_POLICY||variantDigest(reconstructedSchema56(registry))!==variantDigest(previous))throw Error('Historical schema-56 variant policy differs');
}
function reconstructedSchema55(current){
  const registry=reconstructedSchema56(current);
  if(registry.schemaVersion!==56||variantDigest(registry.previousSchema55)!==variantDigest(SCHEMA55_HISTORY))throw Error('Invalid schema-55 history identity');
  const old=structuredClone(registry);old.schemaVersion=55;delete old.previousSchema55;
  for(const {scope,proofId,...p} of SCHEMA55_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA56_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-56 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA55_POLICY)throw Error('Schema-55 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema55History(previous,registry){
  if(variantDigest(previous)!==SCHEMA55_POLICY||variantDigest(reconstructedSchema55(registry))!==variantDigest(previous))throw Error('Historical schema-55 variant policy differs');
}
function reconstructedSchema54(current){
  const registry=reconstructedSchema55(current);
  if(registry.schemaVersion!==55||variantDigest(registry.previousSchema54)!==variantDigest(SCHEMA54_HISTORY))throw Error('Invalid schema-54 history identity');
  const old=structuredClone(registry);old.schemaVersion=54;delete old.previousSchema54;
  for(const {scope,proofId,...p} of SCHEMA54_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA55_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-55 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA54_POLICY)throw Error('Schema-54 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema54History(previous,registry){
  if(variantDigest(previous)!==SCHEMA54_POLICY||variantDigest(reconstructedSchema54(registry))!==variantDigest(previous))throw Error('Historical schema-54 variant policy differs');
}
function reconstructedSchema53(current){
  const registry=reconstructedSchema54(current);
  if(registry.schemaVersion!==54||variantDigest(registry.previousSchema53)!==variantDigest(SCHEMA53_HISTORY))throw Error('Invalid schema-53 history identity');
  const old=structuredClone(registry);old.schemaVersion=53;delete old.previousSchema53;
  for(const {scope,proofId,...p} of SCHEMA53_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA54_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-54 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA53_POLICY)throw Error('Schema-53 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema53History(previous,registry){
  if(variantDigest(previous)!==SCHEMA53_POLICY||variantDigest(reconstructedSchema53(registry))!==variantDigest(previous))throw Error('Historical schema-53 variant policy differs');
}
function reconstructedSchema52(current){
  const registry=reconstructedSchema53(current);
  if(registry.schemaVersion!==53||variantDigest(registry.previousSchema52)!==variantDigest(SCHEMA52_HISTORY))throw Error('Invalid schema-52 history identity');
  const old=structuredClone(registry);old.schemaVersion=52;delete old.previousSchema52;
  for(const {scope,proofId,...p} of SCHEMA52_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA53_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-53 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA52_POLICY)throw Error('Schema-52 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema52History(previous,registry){
  if(variantDigest(previous)!==SCHEMA52_POLICY||variantDigest(reconstructedSchema52(registry))!==variantDigest(previous))throw Error('Historical schema-52 variant policy differs');
}
function reconstructedSchema51(current){
  const registry=reconstructedSchema52(current);
  if(registry.schemaVersion!==52||variantDigest(registry.previousSchema51)!==variantDigest(SCHEMA51_HISTORY))throw Error('Invalid schema-51 history identity');
  const old=structuredClone(registry);old.schemaVersion=51;delete old.previousSchema51;
  for(const {scope,proofId,...p} of SCHEMA51_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA52_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-52 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA51_POLICY)throw Error('Schema-51 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema51History(previous,registry){
  if(variantDigest(previous)!==SCHEMA51_POLICY||variantDigest(reconstructedSchema51(registry))!==variantDigest(previous))throw Error('Historical schema-51 variant policy differs');
}
function reconstructedSchema50(current){
  const registry=reconstructedSchema51(current);
  if(registry.schemaVersion!==51||variantDigest(registry.previousSchema50)!==variantDigest(SCHEMA50_HISTORY))throw Error('Invalid schema-50 history identity');
  const old=structuredClone(registry);old.schemaVersion=50;delete old.previousSchema50;
  for(const {scope,proofId,...p} of SCHEMA50_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA51_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-51 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA50_POLICY)throw Error('Schema-50 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema50History(previous,registry){
  if(variantDigest(previous)!==SCHEMA50_POLICY||variantDigest(reconstructedSchema50(registry))!==variantDigest(previous))throw Error('Historical schema-50 variant policy differs');
}
function reconstructedSchema49(current){
  const registry=reconstructedSchema50(current);
  if(registry.schemaVersion!==50||variantDigest(registry.previousSchema49)!==variantDigest(SCHEMA49_HISTORY))throw Error('Invalid schema-49 history identity');
  const old=structuredClone(registry);old.schemaVersion=49;delete old.previousSchema49;
  for(const {scope,proofId,...p} of SCHEMA49_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA50_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-50 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA49_POLICY)throw Error('Schema-49 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema49History(previous,registry){
  if(variantDigest(previous)!==SCHEMA49_POLICY||variantDigest(reconstructedSchema49(registry))!==variantDigest(previous))throw Error('Historical schema-49 variant policy differs');
}
function reconstructedSchema48(current){
  const registry=reconstructedSchema49(current);
  if(registry.schemaVersion!==49||variantDigest(registry.previousSchema48)!==variantDigest(SCHEMA48_HISTORY))throw Error('Invalid schema-48 history identity');
  const old=structuredClone(registry);old.schemaVersion=48;delete old.previousSchema48;
  for(const {scope,proofId,...p} of SCHEMA48_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA49_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-49 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA48_POLICY)throw Error('Schema-48 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema48History(previous,registry){
  if(variantDigest(previous)!==SCHEMA48_POLICY||variantDigest(reconstructedSchema48(registry))!==variantDigest(previous))throw Error('Historical schema-48 variant policy differs');
}
function reconstructedSchema47(current){
  const registry=reconstructedSchema48(current);
  if(registry.schemaVersion!==48||variantDigest(registry.previousSchema47)!==variantDigest(SCHEMA47_HISTORY))throw Error('Invalid schema-47 history identity');
  const old=structuredClone(registry);old.schemaVersion=47;delete old.previousSchema47;
  for(const {scope,proofId,...p} of SCHEMA47_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA48_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-48 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA47_POLICY)throw Error('Schema-47 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema47History(previous,registry){
  if(variantDigest(previous)!==SCHEMA47_POLICY||variantDigest(reconstructedSchema47(registry))!==variantDigest(previous))throw Error('Historical schema-47 variant policy differs');
}
function reconstructedSchema46(current){
  const registry=reconstructedSchema47(current);
  if(registry.schemaVersion!==47||variantDigest(registry.previousSchema46)!==variantDigest(SCHEMA46_HISTORY))throw Error('Invalid schema-46 history identity');
  const old=structuredClone(registry);old.schemaVersion=46;delete old.previousSchema46;
  for(const {scope,proofId,...p} of SCHEMA46_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA47_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-47 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA46_POLICY)throw Error('Schema-46 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema46History(previous,registry){
  if(variantDigest(previous)!==SCHEMA46_POLICY||variantDigest(reconstructedSchema46(registry))!==variantDigest(previous))throw Error('Historical schema-46 variant policy differs');
}
function reconstructedSchema45(current){
  const registry=reconstructedSchema46(current);
  if(registry.schemaVersion!==46||variantDigest(registry.previousSchema45)!==variantDigest(SCHEMA45_HISTORY))throw Error('Invalid schema-45 history identity');
  const old=structuredClone(registry);old.schemaVersion=45;delete old.previousSchema45;
  for(const {scope,proofId,...p} of SCHEMA45_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA46_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-46 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA45_POLICY)throw Error('Schema-45 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema45History(previous,registry){
  if(variantDigest(previous)!==SCHEMA45_POLICY||variantDigest(reconstructedSchema45(registry))!==variantDigest(previous))throw Error('Historical schema-45 variant policy differs');
}
function reconstructedSchema44(current){
  const registry=reconstructedSchema45(current);
  if(registry.schemaVersion!==45||variantDigest(registry.previousSchema44)!==variantDigest(SCHEMA44_HISTORY))throw Error('Invalid schema-44 history identity');
  const old=structuredClone(registry);old.schemaVersion=44;delete old.previousSchema44;
  for(const {scope,proofId,...p} of SCHEMA44_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA45_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-45 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA44_POLICY)throw Error('Schema-44 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema44History(previous,registry){
  if(variantDigest(previous)!==SCHEMA44_POLICY||variantDigest(reconstructedSchema44(registry))!==variantDigest(previous))throw Error('Historical schema-44 variant policy differs');
}
function reconstructedSchema43(current){
  const registry=reconstructedSchema44(current);
  if(registry.schemaVersion!==44||variantDigest(registry.previousSchema43)!==variantDigest(SCHEMA43_HISTORY))throw Error('Invalid schema-43 history identity');
  const old=structuredClone(registry);old.schemaVersion=43;delete old.previousSchema43;
  for(const {scope,proofId,...p} of SCHEMA43_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA44_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-44 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA43_POLICY)throw Error('Schema-43 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema43History(previous,registry){
  if(variantDigest(previous)!==SCHEMA43_POLICY||variantDigest(reconstructedSchema43(registry))!==variantDigest(previous))throw Error('Historical schema-43 variant policy differs');
}
function reconstructedSchema42(current){
  const registry=reconstructedSchema43(current);
  if(registry.schemaVersion!==43||variantDigest(registry.previousSchema42)!==variantDigest(SCHEMA42_HISTORY))throw Error('Invalid schema-42 history identity');
  const old=structuredClone(registry);old.schemaVersion=42;delete old.previousSchema42;
  for(const {scope,proofId,...p} of SCHEMA42_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA43_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-43 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA42_POLICY)throw Error('Schema-42 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema42History(previous,registry){
  if(variantDigest(previous)!==SCHEMA42_POLICY||variantDigest(reconstructedSchema42(registry))!==variantDigest(previous))throw Error('Historical schema-42 variant policy differs');
}
function reconstructedSchema41(current){
  const registry=reconstructedSchema42(current);
  if(registry.schemaVersion!==42||variantDigest(registry.previousSchema41)!==variantDigest(SCHEMA41_HISTORY))throw Error('Invalid schema-41 history identity');
  const old=structuredClone(registry);old.schemaVersion=41;delete old.previousSchema41;
  for(const {scope,proofId,...p} of SCHEMA41_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA42_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-42 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA41_POLICY)throw Error('Schema-41 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema41History(previous,registry){
  if(variantDigest(previous)!==SCHEMA41_POLICY||variantDigest(reconstructedSchema41(registry))!==variantDigest(previous))throw Error('Historical schema-41 variant policy differs');
}
function reconstructedSchema40(current){
  const registry=reconstructedSchema41(current);
  if(registry.schemaVersion!==41||variantDigest(registry.previousSchema40)!==variantDigest(SCHEMA40_HISTORY))throw Error('Invalid schema-40 history identity');
  const old=structuredClone(registry);old.schemaVersion=40;delete old.previousSchema40;
  for(const {proofId,...p} of SCHEMA40_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA41_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-41 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA40_POLICY)throw Error('Schema-40 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema40History(previous,registry){
  if(variantDigest(previous)!==SCHEMA40_POLICY||variantDigest(reconstructedSchema40(registry))!==variantDigest(previous))throw Error('Historical schema-40 variant policy differs');
}
function reconstructedSchema39(current){
  const registry=reconstructedSchema40(current);
  if(registry.schemaVersion!==40||variantDigest(registry.previousSchema39)!==variantDigest(SCHEMA39_HISTORY))throw Error('Invalid schema-39 history identity');
  const old=structuredClone(registry);old.schemaVersion=39;delete old.previousSchema39;
  for(const {proofId,...p} of SCHEMA39_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA40_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-40 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA39_POLICY)throw Error('Schema-39 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema39History(previous,registry){
  if(variantDigest(previous)!==SCHEMA39_POLICY||variantDigest(reconstructedSchema39(registry))!==variantDigest(previous))throw Error('Historical schema-39 variant policy differs');
}
function reconstructedSchema38(current){
  const registry=reconstructedSchema39(current);
  if(registry.schemaVersion!==39||variantDigest(registry.previousSchema38)!==variantDigest(SCHEMA38_HISTORY))throw Error('Invalid schema-38 history identity');
  const old=structuredClone(registry);old.schemaVersion=38;delete old.previousSchema38;
  for(const {proofId,...p} of SCHEMA38_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA39_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-39 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA38_POLICY)throw Error('Schema-38 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema38History(previous,registry){
  if(variantDigest(previous)!==SCHEMA38_POLICY||variantDigest(reconstructedSchema38(registry))!==variantDigest(previous))throw Error('Historical schema-38 variant policy differs');
}
function reconstructedSchema37(current){
  const registry=reconstructedSchema38(current);
  if(registry.schemaVersion!==38||variantDigest(registry.previousSchema37)!==variantDigest(SCHEMA37_HISTORY))throw Error('Invalid schema-37 history identity');
  const old=structuredClone(registry);old.schemaVersion=37;delete old.previousSchema37;
  for(const {proofId,...p} of SCHEMA37_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA38_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-38 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA37_POLICY)throw Error('Schema-37 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema37History(previous,registry){
  if(variantDigest(previous)!==SCHEMA37_POLICY||variantDigest(reconstructedSchema37(registry))!==variantDigest(previous))throw Error('Historical schema-37 variant policy differs');
}
function reconstructedSchema36(current){
  const registry=reconstructedSchema37(current);
  if(registry.schemaVersion!==37||variantDigest(registry.previousSchema36)!==variantDigest(SCHEMA36_HISTORY))throw Error('Invalid schema-36 history identity');
  const old=structuredClone(registry);old.schemaVersion=36;delete old.previousSchema36;
  for(const {proofId,...p} of SCHEMA36_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA37_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-37 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA36_POLICY)throw Error('Schema-36 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema36History(previous,registry){
  if(variantDigest(previous)!==SCHEMA36_POLICY||variantDigest(reconstructedSchema36(registry))!==variantDigest(previous))throw Error('Historical schema-36 variant policy differs');
}
function reconstructedSchema35(current){
  const registry=reconstructedSchema36(current);
  if(registry.schemaVersion!==36||variantDigest(registry.previousSchema35)!==variantDigest(SCHEMA35_HISTORY))throw Error('Invalid schema-35 history identity');
  const old=structuredClone(registry);old.schemaVersion=35;delete old.previousSchema35;
  for(const {proofId,...p} of SCHEMA35_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA36_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-36 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA35_POLICY)throw Error('Schema-35 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema35History(previous,registry){
  if(variantDigest(previous)!==SCHEMA35_POLICY||variantDigest(reconstructedSchema35(registry))!==variantDigest(previous))throw Error('Historical schema-35 variant policy differs');
}
function reconstructedSchema34(current){
  const registry=reconstructedSchema35(current);
  if(registry.schemaVersion!==35||variantDigest(registry.previousSchema34)!==variantDigest(SCHEMA34_HISTORY))throw Error('Invalid schema-34 history identity');
  const old=structuredClone(registry);old.schemaVersion=34;delete old.previousSchema34;
  for(const {proofId,...p} of SCHEMA34_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA35_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-35 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA34_POLICY)throw Error('Schema-34 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema34History(previous,registry){
  if(variantDigest(previous)!==SCHEMA34_POLICY||variantDigest(reconstructedSchema34(registry))!==variantDigest(previous))throw Error('Historical schema-34 variant policy differs');
}
function reconstructedSchema33(current){
  const registry=reconstructedSchema34(current);
  if(registry.schemaVersion!==34||variantDigest(registry.previousSchema33)!==variantDigest(SCHEMA33_HISTORY))throw Error('Invalid schema-33 history identity');
  const old=structuredClone(registry);old.schemaVersion=33;delete old.previousSchema33;
  for(const {proofId,...p} of SCHEMA33_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA34_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-34 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA33_POLICY)throw Error('Schema-33 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema33History(previous,registry){
  if(variantDigest(previous)!==SCHEMA33_POLICY||variantDigest(reconstructedSchema33(registry))!==variantDigest(previous))throw Error('Historical schema-33 variant policy differs');
}
function reconstructedSchema32(current){
  const registry=reconstructedSchema33(current);
  if(registry.schemaVersion!==33||variantDigest(registry.previousSchema32)!==variantDigest(SCHEMA32_HISTORY))throw Error('Invalid schema-32 history identity');
  const old=structuredClone(registry);old.schemaVersion=32;delete old.previousSchema32;
  for(const {proofId,...p} of SCHEMA32_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA33_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-33 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA32_POLICY)throw Error('Schema-32 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema32History(previous,registry){
  if(variantDigest(previous)!==SCHEMA32_POLICY||variantDigest(reconstructedSchema32(registry))!==variantDigest(previous))throw Error('Historical schema-32 variant policy differs');
}
function reconstructedSchema31(current){
  const registry=reconstructedSchema32(current);
  if(registry.schemaVersion!==32||variantDigest(registry.previousSchema31)!==variantDigest(SCHEMA31_HISTORY))throw Error('Invalid schema-31 history identity');
  const old=structuredClone(registry);old.schemaVersion=31;delete old.previousSchema31;
  for(const {proofId,...p} of SCHEMA31_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA32_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-32 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA31_POLICY)throw Error('Schema-31 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema31History(previous,registry){
  if(variantDigest(previous)!==SCHEMA31_POLICY||variantDigest(reconstructedSchema31(registry))!==variantDigest(previous))throw Error('Historical schema-31 variant policy differs');
}
function reconstructedSchema30(current){
  const registry=reconstructedSchema31(current);
  if(registry.schemaVersion!==31||variantDigest(registry.previousSchema30)!==variantDigest(SCHEMA30_HISTORY))throw Error('Invalid schema-30 history identity');
  const old=structuredClone(registry);old.schemaVersion=30;delete old.previousSchema30;
  for(const {proofId,...p} of SCHEMA30_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA31_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-31 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA30_POLICY)throw Error('Schema-30 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema30History(previous,registry){
  if(variantDigest(previous)!==SCHEMA30_POLICY||variantDigest(reconstructedSchema30(registry))!==variantDigest(previous))throw Error('Historical schema-30 variant policy differs');
}
function reconstructedSchema29(current){
  const registry=reconstructedSchema30(current);
  if(registry.schemaVersion!==30||variantDigest(registry.previousSchema29)!==variantDigest(SCHEMA29_HISTORY))throw Error('Invalid schema-29 history identity');
  const old=structuredClone(registry);old.schemaVersion=29;delete old.previousSchema29;
  for(const {proofId,...p} of SCHEMA29_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA30_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-30 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA29_POLICY)throw Error('Schema-29 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema29History(previous,registry){
  if(variantDigest(previous)!==SCHEMA29_POLICY||variantDigest(reconstructedSchema29(registry))!==variantDigest(previous))throw Error('Historical schema-29 variant policy differs');
}
function reconstructedSchema28(current){
  const registry=reconstructedSchema29(current);
  if(registry.schemaVersion!==29||variantDigest(registry.previousSchema28)!==variantDigest(SCHEMA28_HISTORY))throw Error('Invalid schema-28 history identity');
  const old=structuredClone(registry);old.schemaVersion=28;delete old.previousSchema28;
  for(const {proofId,...p} of SCHEMA28_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA29_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-29 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA28_POLICY)throw Error('Schema-28 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema28History(previous,registry){
  if(variantDigest(previous)!==SCHEMA28_POLICY||variantDigest(reconstructedSchema28(registry))!==variantDigest(previous))throw Error('Historical schema-28 variant policy differs');
}
function reconstructedSchema27(current){
  const registry=reconstructedSchema28(current);
  if(registry.schemaVersion!==28||variantDigest(registry.previousSchema27)!==variantDigest(SCHEMA27_HISTORY))throw Error('Invalid schema-27 history identity');
  const old=structuredClone(registry);old.schemaVersion=27;delete old.previousSchema27;
  for(const {proofId,...p} of SCHEMA27_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA28_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-28 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA27_POLICY)throw Error('Schema-27 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema27History(previous,registry){
  if(variantDigest(previous)!==SCHEMA27_POLICY||variantDigest(reconstructedSchema27(registry))!==variantDigest(previous))throw Error('Historical schema-27 variant policy differs');
}
function reconstructedSchema26(current){
  const registry=reconstructedSchema27(current);
  if(registry.schemaVersion!==27||variantDigest(registry.previousSchema26)!==variantDigest(SCHEMA26_HISTORY))throw Error('Invalid schema-26 history identity');
  const old=structuredClone(registry);old.schemaVersion=26;delete old.previousSchema26;
  for(const {proofId,...p} of SCHEMA26_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA27_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-27 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA26_POLICY)throw Error('Schema-26 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema26History(previous,registry){
  if(variantDigest(previous)!==SCHEMA26_POLICY||variantDigest(reconstructedSchema26(registry))!==variantDigest(previous))throw Error('Historical schema-26 variant policy differs');
}
function reconstructedSchema25(current){
  const registry=reconstructedSchema26(current);
  if(registry.schemaVersion!==26||variantDigest(registry.previousSchema25)!==variantDigest(SCHEMA25_HISTORY))throw Error('Invalid schema-25 history identity');
  const old=structuredClone(registry);old.schemaVersion=25;delete old.previousSchema25;
  for(const {proofId,...p} of SCHEMA25_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA26_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-26 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA25_POLICY)throw Error('Schema-25 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema25History(previous,registry){
  if(variantDigest(previous)!==SCHEMA25_POLICY||variantDigest(reconstructedSchema25(registry))!==variantDigest(previous))throw Error('Historical schema-25 variant policy differs');
}
function reconstructedSchema24(current){
  const registry=reconstructedSchema25(current);
  if(registry.schemaVersion!==25||variantDigest(registry.previousSchema24)!==variantDigest(SCHEMA24_HISTORY))throw Error('Invalid schema-24 history identity');
  const old=structuredClone(registry);old.schemaVersion=24;delete old.previousSchema24;
  for(const {proofId,...p} of SCHEMA24_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA25_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-25 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA24_POLICY)throw Error('Schema-24 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema24History(previous,registry){
  if(variantDigest(previous)!==SCHEMA24_POLICY||variantDigest(reconstructedSchema24(registry))!==variantDigest(previous))throw Error('Historical schema-24 variant policy differs');
}
function reconstructedSchema23(current){
  const registry=reconstructedSchema24(current);
  if(registry.schemaVersion!==24||variantDigest(registry.previousSchema23)!==variantDigest(SCHEMA23_HISTORY))throw Error('Invalid schema-23 history identity');
  const old=structuredClone(registry);old.schemaVersion=23;delete old.previousSchema23;
  for(const {proofId,...p} of SCHEMA23_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA24_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-24 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA23_POLICY)throw Error('Schema-23 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema23History(previous,registry){
  if(variantDigest(previous)!==SCHEMA23_POLICY||variantDigest(reconstructedSchema23(registry))!==variantDigest(previous))throw Error('Historical schema-23 variant policy differs');
}
function reconstructedSchema22(current){
  const registry=reconstructedSchema23(current);
  if(registry.schemaVersion!==23||variantDigest(registry.previousSchema22)!==variantDigest(SCHEMA22_HISTORY))throw Error('Invalid schema-22 history identity');
  const old=structuredClone(registry);old.schemaVersion=22;delete old.previousSchema22;
  for(const {proofId,...p} of SCHEMA22_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA23_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-23 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA22_POLICY)throw Error('Schema-22 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema22History(previous,registry){
  if(variantDigest(previous)!==SCHEMA22_POLICY||variantDigest(reconstructedSchema22(registry))!==variantDigest(previous))throw Error('Historical schema-22 variant policy differs');
}
function reconstructedSchema21(current){
  const registry=reconstructedSchema22(current);
  if(registry.schemaVersion!==22||variantDigest(registry.previousSchema21)!==variantDigest(SCHEMA21_HISTORY))throw Error('Invalid schema-21 history identity');
  const old=structuredClone(registry);old.schemaVersion=21;delete old.previousSchema21;
  for(const {proofId,...p} of SCHEMA21_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA22_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-22 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA21_POLICY)throw Error('Schema-21 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema21History(previous,registry){
  if(variantDigest(previous)!==SCHEMA21_POLICY||variantDigest(reconstructedSchema21(registry))!==variantDigest(previous))throw Error('Historical schema-21 variant policy differs');
}
function reconstructedSchema20(current){
  const registry=reconstructedSchema21(current);
  if(registry.schemaVersion!==21||variantDigest(registry.previousSchema20)!==variantDigest(SCHEMA20_HISTORY))throw Error('Invalid schema-20 history identity');
  const old=structuredClone(registry);old.schemaVersion=20;delete old.previousSchema20;
  for(const {proofId,...p} of SCHEMA20_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA21_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-21 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA20_POLICY)throw Error('Schema-20 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema20History(previous,registry){
  if(variantDigest(previous)!==SCHEMA20_POLICY||variantDigest(reconstructedSchema20(registry))!==variantDigest(previous))throw Error('Historical schema-20 variant policy differs');
}
function reconstructedSchema19(current){
  const registry=reconstructedSchema20(current);
  if(registry.schemaVersion!==20||variantDigest(registry.previousSchema19)!==variantDigest(SCHEMA19_HISTORY))throw Error('Invalid schema-19 history identity');
  const old=structuredClone(registry);old.schemaVersion=19;delete old.previousSchema19;
  for(const {proofId,...p} of SCHEMA19_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA20_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-20 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA19_POLICY)throw Error('Schema-19 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema19History(previous,registry){
  if(variantDigest(previous)!==SCHEMA19_POLICY||variantDigest(reconstructedSchema19(registry))!==variantDigest(previous))throw Error('Historical schema-19 variant policy differs');
}
function reconstructedSchema18(current){
  const registry=reconstructedSchema19(current);
  if(registry.schemaVersion!==19||variantDigest(registry.previousSchema18)!==variantDigest(SCHEMA18_HISTORY))throw Error('Invalid schema-18 history identity');
  const old=structuredClone(registry);old.schemaVersion=18;delete old.previousSchema18;
  for(const {proofId,...p} of SCHEMA18_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA19_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-19 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA18_POLICY)throw Error('Schema-18 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema18History(previous,registry){
  if(variantDigest(previous)!==SCHEMA18_POLICY||variantDigest(reconstructedSchema18(registry))!==variantDigest(previous))throw Error('Historical schema-18 variant policy differs');
}
function reconstructedSchema17(current){
  const registry=reconstructedSchema18(current);
  if(registry.schemaVersion!==18||variantDigest(registry.previousSchema17)!==variantDigest(SCHEMA17_HISTORY))throw Error('Invalid schema-17 history identity');
  const old=structuredClone(registry);old.schemaVersion=17;delete old.previousSchema17;
  for(const {proofId,...p} of SCHEMA17_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA18_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-18 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA17_POLICY)throw Error('Schema-17 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema17History(previous,registry){
  if(variantDigest(previous)!==SCHEMA17_POLICY||variantDigest(reconstructedSchema17(registry))!==variantDigest(previous))throw Error('Historical schema-17 variant policy differs');
}
function reconstructedSchema16(current){
  const registry=reconstructedSchema17(current);
  if(registry.schemaVersion!==17||variantDigest(registry.previousSchema16)!==variantDigest(SCHEMA16_HISTORY))throw Error('Invalid schema-16 history identity');
  const old=structuredClone(registry);old.schemaVersion=16;delete old.previousSchema16;
  for(const {proofId,...p} of SCHEMA16_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA17_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-17 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA16_POLICY)throw Error('Schema-16 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema16History(previous,registry){
  if(variantDigest(previous)!==SCHEMA16_POLICY||variantDigest(reconstructedSchema16(registry))!==variantDigest(previous))throw Error('Historical schema-16 variant policy differs');
}
function reconstructedSchema15(current){
  const registry=reconstructedSchema16(current);
  if(registry.schemaVersion!==16||variantDigest(registry.previousSchema15)!==variantDigest(SCHEMA15_HISTORY))throw Error('Invalid schema-15 history identity');
  const old=structuredClone(registry);old.schemaVersion=15;delete old.previousSchema15;
  for(const {proofId,...p} of SCHEMA15_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA16_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-16 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA15_POLICY)throw Error('Schema-15 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema15History(previous,registry){
  if(variantDigest(previous)!==SCHEMA15_POLICY||variantDigest(reconstructedSchema15(registry))!==variantDigest(previous))throw Error('Historical schema-15 variant policy differs');
}
function reconstructedSchema14(current){
  const registry=reconstructedSchema15(current);
  if(registry.schemaVersion!==15||variantDigest(registry.previousSchema14)!==variantDigest(SCHEMA14_HISTORY))throw Error('Invalid schema-14 history identity');
  const old=structuredClone(registry);old.schemaVersion=14;delete old.previousSchema14;
  for(const {proofId,...p} of SCHEMA14_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA15_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-15 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA14_POLICY)throw Error('Schema-14 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema14History(previous,registry){
  if(variantDigest(previous)!==SCHEMA14_POLICY||variantDigest(reconstructedSchema14(registry))!==variantDigest(previous))throw Error('Historical schema-14 variant policy differs');
}
function reconstructedSchema13(current){
  const registry=reconstructedSchema14(current);
  if(registry.schemaVersion!==14||variantDigest(registry.previousSchema13)!==variantDigest(SCHEMA13_HISTORY))throw Error('Invalid schema-13 history identity');
  const old=structuredClone(registry);old.schemaVersion=13;delete old.previousSchema13;
  for(const {proofId,...p} of SCHEMA13_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA14_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-14 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA13_POLICY)throw Error('Schema-13 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema13History(previous,registry){
  if(variantDigest(previous)!==SCHEMA13_POLICY||variantDigest(reconstructedSchema13(registry))!==variantDigest(previous))throw Error('Historical schema-13 variant policy differs');
}
function reconstructedSchema12(current){
  const registry=reconstructedSchema13(current);
  if(registry.schemaVersion!==13||variantDigest(registry.previousSchema12)!==variantDigest(SCHEMA12_HISTORY))throw Error('Invalid schema-12 history identity');
  const old=structuredClone(registry);old.schemaVersion=12;delete old.previousSchema12;
  for(const {proofId,...p} of SCHEMA12_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA13_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-13 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA12_POLICY)throw Error('Schema-12 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema12History(previous,registry){
  if(variantDigest(previous)!==SCHEMA12_POLICY||variantDigest(reconstructedSchema12(registry))!==variantDigest(previous))throw Error('Historical schema-12 variant policy differs');
}
function reconstructedSchema11(current){
  const registry=reconstructedSchema12(current);
  if(registry.schemaVersion!==12||variantDigest(registry.previousSchema11)!==variantDigest(SCHEMA11_HISTORY))throw Error('Invalid schema-11 history identity');
  const old=structuredClone(registry);old.schemaVersion=11;delete old.previousSchema11;
  for(const {proofId,...p} of SCHEMA11_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA12_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-12 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA11_POLICY)throw Error('Schema-11 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema11History(previous,registry){
  if(variantDigest(previous)!==SCHEMA11_POLICY||variantDigest(reconstructedSchema11(registry))!==variantDigest(previous))throw Error('Historical schema-11 variant policy differs');
}
function reconstructedSchema10(current){
  const registry=reconstructedSchema11(current);
  if(registry.schemaVersion!==11||variantDigest(registry.previousSchema10)!==variantDigest(SCHEMA10_HISTORY))throw Error('Invalid schema-10 history identity');
  const old=structuredClone(registry);old.schemaVersion=10;delete old.previousSchema10;
  for(const {proofId,...p} of SCHEMA10_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA11_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-11 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA10_POLICY)throw Error('Schema-10 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema10History(previous,registry){
  if(variantDigest(previous)!==SCHEMA10_POLICY||variantDigest(reconstructedSchema10(registry))!==variantDigest(previous))throw Error('Historical schema-10 variant policy differs');
}
function reconstructedSchema9(current){
  const registry=reconstructedSchema10(current);
  if(registry.schemaVersion!==10||variantDigest(registry.previousSchema9)!==variantDigest(SCHEMA9_HISTORY))throw Error('Invalid schema-9 history identity');
  const old=structuredClone(registry);old.schemaVersion=9;delete old.previousSchema9;
  for(const {proofId,...p} of SCHEMA9_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA10_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-10 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA9_POLICY)throw Error('Schema-9 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema9History(previous,registry){
  if(variantDigest(previous)!==SCHEMA9_POLICY||variantDigest(reconstructedSchema9(registry))!==variantDigest(previous))throw Error('Historical schema-9 variant policy differs');
}
function reconstructedSchema8(current){
  const registry=reconstructedSchema9(current);
  if(registry.schemaVersion!==9||variantDigest(registry.previousSchema8)!==variantDigest(SCHEMA8_HISTORY))throw Error('Invalid schema-8 history identity');
  const old=structuredClone(registry);old.schemaVersion=8;delete old.previousSchema8;
  for(const {proofId,...p} of SCHEMA8_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA9_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-9 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA8_POLICY)throw Error('Schema-8 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema8History(previous,registry){
  if(variantDigest(previous)!==SCHEMA8_POLICY||variantDigest(reconstructedSchema8(registry))!==variantDigest(previous))throw Error('Historical schema-8 variant policy differs');
}
function reconstructedSchema7(current){
  const registry=reconstructedSchema8(current);
  if(registry.schemaVersion!==8||variantDigest(registry.previousSchema7)!==variantDigest(SCHEMA7_HISTORY))throw Error('Invalid schema-7 history identity');
  const old=structuredClone(registry);old.schemaVersion=7;delete old.previousSchema7;
  for(const {proofId,...p} of SCHEMA7_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA8_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-8 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA7_POLICY)throw Error('Schema-7 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema7History(previous,registry){
  if(variantDigest(previous)!==SCHEMA7_POLICY||variantDigest(reconstructedSchema7(registry))!==variantDigest(previous))throw Error('Historical schema-7 variant policy differs');
}
function reconstructedSchema6(current){
  const registry=reconstructedSchema7(current);
  if(registry.schemaVersion!==7||variantDigest(registry.previousSchema6)!==variantDigest(SCHEMA6_HISTORY))throw Error('Invalid schema-6 history identity');
  const old=structuredClone(registry);old.schemaVersion=6;delete old.previousSchema6;
  for(const {proofId,...p} of SCHEMA6_HISTORY.supersededPins){
    const pins=old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA7_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-7 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA6_POLICY)throw Error('Schema-6 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema6History(previous,registry){
  if(variantDigest(previous)!==SCHEMA6_POLICY||variantDigest(reconstructedSchema6(registry))!==variantDigest(previous))throw Error('Historical schema-6 variant policy differs');
}
function reconstructedSchema5(current){
  const registry=reconstructedSchema6(current);
  if(registry.schemaVersion!==6||variantDigest(registry.previousSchema5)!==variantDigest(SCHEMA5_HISTORY))throw Error('Invalid schema-5 history identity');
  const old=structuredClone(registry);old.schemaVersion=5;delete old.previousSchema5;
  for(const {scope,proofId,...p} of SCHEMA5_HISTORY.supersededPins){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find(m=>m.id===proofId)?.helperPins;
    const i=pins?.findIndex(x=>x.path===p.path),next=SCHEMA6_PINS.find(x=>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-6 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA5_POLICY)throw Error('Schema-5 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema5History(previous,registry){
  if(variantDigest(previous)!==SCHEMA5_POLICY||variantDigest(reconstructedSchema5(registry))!==variantDigest(previous))throw Error('Historical schema-5 variant policy differs');
}
function reconstructedSchema4(current){
  const registry=reconstructedSchema5(current);
  if(registry.schemaVersion!==5||variantDigest(registry.previousSchema4)!==variantDigest(SCHEMA4_HISTORY))throw Error('Invalid schema-4 history identity');
  const old=structuredClone(registry);old.schemaVersion=4;delete old.previousSchema4;
  const i=old.sharedPins.findIndex(p=>p.path===CONSTRUCTION_RUNNER.path),mapping=old.mappings.find(m=>m.id==='trivia-line-gap'),j=mapping?.helperPins.findIndex(p=>p.path===CONSTRUCTION_EMITTER.path);
  if(i<0||j===undefined||j<0||variantDigest(old.sharedPins[i])!==variantDigest(CONSTRUCTION_RUNNER)||variantDigest(mapping.helperPins[j])!==variantDigest(CONSTRUCTION_EMITTER))throw Error('Unreviewed construction helper successor');
  old.sharedPins[i]=CURRENT_RUNNER;mapping.helperPins[j]=SUCCESSOR_HELPERS[0];
  if(variantDigest(old)!==SCHEMA4_POLICY)throw Error('Schema-4 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema4History(previous,registry){
  if(variantDigest(previous)!==SCHEMA4_POLICY||variantDigest(reconstructedSchema4(registry))!==variantDigest(previous))throw Error('Historical schema-4 variant policy differs');
}
function reconstructedSchema3(current){
  const registry=reconstructedSchema4(current);
  if(registry.schemaVersion!==4||variantDigest(registry.previousSchema3)!==variantDigest(SCHEMA3_HISTORY))throw Error('Invalid schema-3 history identity');
  const old=structuredClone(registry);old.schemaVersion=3;delete old.previousSchema3;
  const mapping=old.mappings.find(m=>m.id==='callable-self');
  if(!mapping||variantDigest(mapping.fixture)!==variantDigest(CURRENT_CALLABLE))throw Error('Unreviewed callable fixture successor');
  mapping.fixture=OLD_CALLABLE;
  if(variantDigest(old)!==SCHEMA3_POLICY)throw Error('Schema-3 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema3History(previous,registry){
  if(variantDigest(previous)!==SCHEMA3_POLICY||variantDigest(reconstructedSchema3(registry))!==variantDigest(previous))throw Error('Historical schema-3 variant policy differs');
}
function reconstructedSchema2(current) {
  const registry=reconstructedSchema3(current);
  if(registry.schemaVersion!==3||variantDigest(registry.previousSchema2)!==variantDigest(SCHEMA2_HISTORY))throw Error('Invalid schema-2 history identity');
  const old=structuredClone(registry);old.schemaVersion=2;delete old.previousSchema2;
  const i=old.sharedPins.findIndex(p=>p.path===CURRENT_RUNNER.path),mapping=old.mappings.find(m=>m.id==='trivia-line-gap'),j=mapping?.helperPins.findIndex(p=>p.path===CURRENT_TYPE_LEAF.path);
  if(i<0||j===undefined||j<0||variantDigest(old.sharedPins[i])!==variantDigest(CURRENT_RUNNER)||variantDigest(mapping.helperPins[j])!==variantDigest(CURRENT_TYPE_LEAF))throw Error('Unreviewed schema-3 current helper successor');
  old.sharedPins[i]=SCHEMA2_RUNNER;mapping.helperPins[j]=SCHEMA2_TYPE_LEAF;
  if(variantDigest(old)!==SCHEMA2_POLICY)throw Error('Schema-2 variant policy cannot be reconstructed');
  return old;
}
function reconstructedPrevious(current){
  const registry=reconstructedSchema2(current);
  if(registry.schemaVersion!==2||variantDigest(registry.previousPolicy)!==variantDigest(previousPolicy))throw Error('Invalid previous variant policy identity');
  const old=structuredClone(registry);old.schemaVersion=1;delete old.previousPolicy;
  const mapping=old.mappings.find(m=>m.id==='trivia-line-gap'),i=mapping?.helperPins.findIndex(p=>p.path===OLD_EMITTER.path);
  if(i===undefined||i<0||variantDigest(mapping.helperPins.slice(i,i+2))!==variantDigest(SUCCESSOR_HELPERS))throw Error('Unreviewed trivia helper successor');
  mapping.helperPins.splice(i,2,OLD_EMITTER);
  if(variantDigest(old)!==PREVIOUS_POLICY)throw Error('Original variant policy cannot be reconstructed');
  return old;
}
// Pure check also used with actual historical Git bytes at execution.
export function assertVariantSchema2History(previous,registry){
  if(variantDigest(previous)!==SCHEMA2_POLICY||variantDigest(reconstructedSchema2(registry))!==variantDigest(previous))throw Error("Historical schema-2 variant policy differs");
}
export function assertVariantSuccessorHistory(previous,registry){
  if(variantDigest(previous)!==PREVIOUS_POLICY||variantDigest(reconstructedPrevious(registry))!==variantDigest(previous))throw Error('Historical variant policy differs');
}

// Both execution surfaces use the same fixed history pins and reconstruction.
export function assertVariantHistoryFacts(facts,registry) {
  for(const p of HISTORY_PINS)if(facts.file(p.originCommit,p.path)?.oid!==p.blob)throw Error('Historical variant pin differs: '+p.path);
  assertVariantSuccessorHistory(JSON.parse(facts.file(PREVIOUS_REGISTRY_COMMIT,REGISTRY).content),registry);
  assertVariantSchema2History(JSON.parse(facts.file(SCHEMA2_REGISTRY_COMMIT,REGISTRY).content),registry);
  assertVariantSchema3History(JSON.parse(facts.file(SCHEMA3_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema4History(JSON.parse(facts.file(SCHEMA4_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema5History(JSON.parse(facts.file(SCHEMA5_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema6History(JSON.parse(facts.file(SCHEMA6_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema7History(JSON.parse(facts.file(SCHEMA7_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema8History(JSON.parse(facts.file(SCHEMA8_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema9History(JSON.parse(facts.file(SCHEMA9_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema10History(JSON.parse(facts.file(SCHEMA10_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema11History(JSON.parse(facts.file(SCHEMA11_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema12History(JSON.parse(facts.file(SCHEMA12_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema13History(JSON.parse(facts.file(SCHEMA13_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema14History(JSON.parse(facts.file(SCHEMA14_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema15History(JSON.parse(facts.file(SCHEMA15_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema16History(JSON.parse(facts.file(SCHEMA16_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema17History(JSON.parse(facts.file(SCHEMA17_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema18History(JSON.parse(facts.file(SCHEMA18_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema19History(JSON.parse(facts.file(SCHEMA19_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema20History(JSON.parse(facts.file(SCHEMA20_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema21History(JSON.parse(facts.file(SCHEMA21_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema22History(JSON.parse(facts.file(SCHEMA22_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema23History(JSON.parse(facts.file(SCHEMA23_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema24History(JSON.parse(facts.file(SCHEMA24_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema25History(JSON.parse(facts.file(SCHEMA25_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema26History(JSON.parse(facts.file(SCHEMA26_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema27History(JSON.parse(facts.file(SCHEMA27_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema28History(JSON.parse(facts.file(SCHEMA28_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema29History(JSON.parse(facts.file(SCHEMA29_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema30History(JSON.parse(facts.file(SCHEMA30_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema31History(JSON.parse(facts.file(SCHEMA31_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema32History(JSON.parse(facts.file(SCHEMA32_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema33History(JSON.parse(facts.file(SCHEMA33_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema34History(JSON.parse(facts.file(SCHEMA34_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema35History(JSON.parse(facts.file(SCHEMA35_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema36History(JSON.parse(facts.file(SCHEMA36_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema37History(JSON.parse(facts.file(SCHEMA37_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema38History(JSON.parse(facts.file(SCHEMA38_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema39History(JSON.parse(facts.file(SCHEMA39_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema40History(JSON.parse(facts.file(SCHEMA40_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema41History(JSON.parse(facts.file(SCHEMA41_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema42History(JSON.parse(facts.file(SCHEMA42_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema43History(JSON.parse(facts.file(SCHEMA43_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema44History(JSON.parse(facts.file(SCHEMA44_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema45History(JSON.parse(facts.file(SCHEMA45_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema46History(JSON.parse(facts.file(SCHEMA46_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema47History(JSON.parse(facts.file(SCHEMA47_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema48History(JSON.parse(facts.file(SCHEMA48_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema49History(JSON.parse(facts.file(SCHEMA49_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema50History(JSON.parse(facts.file(SCHEMA50_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema51History(JSON.parse(facts.file(SCHEMA51_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema52History(JSON.parse(facts.file(SCHEMA52_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema53History(JSON.parse(facts.file(SCHEMA53_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema54History(JSON.parse(facts.file(SCHEMA54_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema55History(JSON.parse(facts.file(SCHEMA55_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema56History(JSON.parse(facts.file(SCHEMA56_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema57History(JSON.parse(facts.file(SCHEMA57_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema58History(JSON.parse(facts.file(SCHEMA58_HISTORY.registryCommit,REGISTRY).content),registry);
}
export function readVariantRegistry(root=ROOT){return {registry:read(root,REGISTRY),p0:read(root,P0),...readInventory(root)};}
export function validateVariantRegistry(input,{root=ROOT}={}){
  try{
    const {registry,p0,matrix,concepts,profile}=input;
    if(variantDigest(registry)!==POLICY||registry.baselineCommit!==BASE)throw Error('Variant registry differs from fixed reviewed mapping policy');
    reconstructedPrevious(registry);
    if(MANIFEST_VERSION!==18||variantDigest(manifest16)!==SCHEMA43_HISTORY.manifestDigest||variantDigest(manifest15)!==SCHEMA42_HISTORY.manifestDigest||variantDigest(manifest14)!==SCHEMA41_HISTORY.manifestDigest||variantDigest(manifest13)!==SCHEMA5_HISTORY.manifestDigest||variantDigest(manifest11)!==SCHEMA2_HISTORY.manifestDigest||variantDigest(manifest12)!==SCHEMA4_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA52_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA53_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA54_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA55_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA56_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA57_HISTORY.manifestDigest||variantDigest(manifest17)!==SCHEMA58_HISTORY.manifestDigest||variantDigest(manifest)!=="08350a42f70f325f378d11e8e889927ed19b2bf70f114532e0be630492e5a624")throw Error('Fixed manifest-18 successor identity differs');
    const errors=[...validateObligations(p0,matrix),...validateInventory({matrix,concepts,profile},{root})];
    if(errors.length)return errors;
    const p0Variants=p0.cases.flatMap(c=>c.variants);
    if(p0Variants.length!==registry.p0VariantCount||profile.variants.length!==registry.conceptVariantCount)throw Error('Inventory counts changed');
    for(const m of registry.mappings){
      const variant=(m.catalog==='p0'?p0Variants:profile.variants).find(v=>v.id===m.variantId);
      if(!variant||variantDigest(variant)!==m.oracleDigest||!variant.axes.includes(m.axis))throw Error('Orphan or incompatible oracle/axis: '+m.id);
      if(m.oldReceiptCaseId!==null){const old=selectMapping(m.oldReceiptCaseId);if(old.fixture!==m.fixture.path||old.fixtureBlob!==m.fixture.blob||old.test!==m.test||!old.axes.includes(m.axis)||old.cacheMode||old.historyMode)throw Error('Legacy receipt link differs: '+m.id);}
    }
    return [];
  }catch(e){return [e.message];}
}
function checked(root){const input=readVariantRegistry(root),errors=validateVariantRegistry(input,{root});if(errors.length)throw Error(errors.join('\n'));return input;}
export function reportVariantRegistry(input,{root=ROOT}={}){
  const errors=validateVariantRegistry(input,{root});if(errors.length)throw Error(errors.join('\n'));
  const {registry,p0,profile}=input;
  const entries=(catalog,variants)=>variants.map(v=>({id:v.id,assessment:'unassessed',declaredProofIds:registry.mappings.filter(m=>m.catalog===catalog&&m.variantId===v.id).map(m=>m.id)}));
  return {kind:'variant_registry_declarations',registrySchemaVersion:registry.schemaVersion,previousPolicy:registry.previousPolicy,previousSchema2:registry.previousSchema2,previousSchema3:registry.previousSchema3,previousSchema4:registry.previousSchema4,previousSchema5:registry.previousSchema5,previousSchema6:registry.previousSchema6,previousSchema7:registry.previousSchema7,previousSchema8:registry.previousSchema8,previousSchema9:registry.previousSchema9,previousSchema10:registry.previousSchema10,previousSchema11:registry.previousSchema11,previousSchema12:registry.previousSchema12,previousSchema13:registry.previousSchema13,previousSchema14:registry.previousSchema14,previousSchema15:registry.previousSchema15,previousSchema16:registry.previousSchema16,previousSchema17:registry.previousSchema17,previousSchema18:registry.previousSchema18,previousSchema19:registry.previousSchema19,previousSchema20:registry.previousSchema20,previousSchema21:registry.previousSchema21,previousSchema22:registry.previousSchema22,previousSchema23:registry.previousSchema23,previousSchema24:registry.previousSchema24,previousSchema25:registry.previousSchema25,previousSchema26:registry.previousSchema26,previousSchema27:registry.previousSchema27,previousSchema28:registry.previousSchema28,previousSchema29:registry.previousSchema29,previousSchema30:registry.previousSchema30,previousSchema31:registry.previousSchema31,previousSchema32:registry.previousSchema32,previousSchema33:registry.previousSchema33,previousSchema34:registry.previousSchema34,previousSchema35:registry.previousSchema35,previousSchema36:registry.previousSchema36,previousSchema37:registry.previousSchema37,previousSchema38:registry.previousSchema38,previousSchema39:registry.previousSchema39,previousSchema40:registry.previousSchema40,previousSchema41:registry.previousSchema41,previousSchema42:registry.previousSchema42,previousSchema43:registry.previousSchema43,previousSchema44:registry.previousSchema44,previousSchema45:registry.previousSchema45,previousSchema46:registry.previousSchema46,previousSchema47:registry.previousSchema47,previousSchema48:registry.previousSchema48,previousSchema49:registry.previousSchema49,previousSchema50:registry.previousSchema50,previousSchema51:registry.previousSchema51,previousSchema52:registry.previousSchema52,previousSchema53:registry.previousSchema53,previousSchema54:registry.previousSchema54,previousSchema55:registry.previousSchema55,previousSchema56:registry.previousSchema56,previousSchema57:registry.previousSchema57,previousSchema58:registry.previousSchema58,policyDigest:POLICY,profile:registry.profile,threshold:'partial-only',p0:entries('p0',p0.cases.flatMap(c=>c.variants)),concepts:entries('concept',profile.variants),mappedAssertions:registry.mappings.length,independentReview:null,caseEvidenceReady:false,releaseReady:null};
}
function platformEnv(){return Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(k)));}
function git(root,args){const r=spawnSync('git',args,{cwd:root,env:{...platformEnv(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'},encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});if(r.status!==0||r.signal||r.error||r.stderr.trim())throw Error('Git read failed: '+args[0]);return r.stdout;}
function clean(root,commit,facts){facts.assertUnchanged();if(git(root,['rev-parse','HEAD']).trim()!==commit||git(root,['status','--porcelain=v1','--untracked-files=all']).trim()||git(root,['ls-files','-v']).split(/\r?\n/).some(s=>/^[a-zS] /.test(s)))throw Error('Expected exact clean candidate and visible Git index');}
function physical(root,pin,commit,facts){
  const historical=facts.file(pinOrigin(pin),pin.path),current=facts.file(commit,pin.path);if(historical?.oid!==pin.blob||current?.oid!==pin.blob)throw Error('Stale immutable pin: '+pin.path);
  const base=resolve(root),leaf=resolve(base,pin.path),rel=relative(base,leaf);
  if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Pin outside root');
  for(let at=leaf;at!==base;at=dirname(at)){const s=lstatSync(at);if(s.isSymbolicLink()||(at===leaf?!s.isFile()||s.size!==Buffer.byteLength(historical.content)||s.size>4*1024*1024:!s.isDirectory()))throw Error('Nonregular pin: '+pin.path);}
  const bytes=readFileSync(leaf),oid=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');if(oid!==pin.blob||bytes.toString('utf8')!==historical.content)throw Error('Raw pin differs: '+pin.path);
  return historical.content;
}
function installedCompiler(root){const base=realpathSync(root),p=realpathSync(resolve(root,'node_modules/typescript/package.json')),rel=relative(base,p);if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)||JSON.parse(readFileSync(p,'utf8')).version!=='5.9.3')throw Error('Installed compiler version differs');}
function select(registry,ids){if(!Array.isArray(ids)||!ids.length||ids.length>registry.mappings.length||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!registry.mappings.some(m=>m.id===id)))throw Error('Expected unique fixed proof IDs');return registry.mappings.filter(m=>ids.includes(m.id));}
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function checkedVariantRun(result,m){const measured=parseRun(result,m.test);if(measured.outputDigest!==m.outputDigest)throw Error('Unexpected fixed TAP digest');return measured;}
export function runVariantProofs(commit,ids,{root=ROOT}={}){
  if(!historicalSha(commit))throw Error('Expected exact candidate SHA');
  const {registry}=checked(root),selected=select(registry,ids),pins=[...registry.sharedPins,...selected.flatMap(m=>[m.fixture,...m.helperPins])];
  const paths=[...pins.flatMap(p=>[{commit:pinOrigin(p),path:p.path},{commit,path:p.path}]),...HISTORY_PINS.map(p=>({commit:p.originCommit,path:p.path}))];
  const commits=[...new Set([BASE,PREVIOUS_REGISTRY_COMMIT,HELPER_ORIGIN,SCHEMA2_REGISTRY_COMMIT,CURRENT_RUNNER.originCommit,CURRENT_TYPE_LEAF.originCommit,CURRENT_CALLABLE.originCommit,SCHEMA3_HISTORY.registryCommit,SCHEMA4_HISTORY.registryCommit,CONSTRUCTION_EMITTER.originCommit,CONSTRUCTION_RUNNER.originCommit,SCHEMA5_HISTORY.registryCommit,...SCHEMA6_PINS.map(p=>p.originCommit),SCHEMA6_HISTORY.registryCommit,...SCHEMA7_PINS.map(p=>p.originCommit),SCHEMA7_HISTORY.registryCommit,...SCHEMA8_PINS.map(p=>p.originCommit),SCHEMA8_HISTORY.registryCommit,...SCHEMA9_PINS.map(p=>p.originCommit),SCHEMA9_HISTORY.registryCommit,...SCHEMA10_PINS.map(p=>p.originCommit),SCHEMA10_HISTORY.registryCommit,...SCHEMA11_PINS.map(p=>p.originCommit),SCHEMA11_HISTORY.registryCommit,...SCHEMA12_PINS.map(p=>p.originCommit),SCHEMA12_HISTORY.registryCommit,...SCHEMA13_PINS.map(p=>p.originCommit),SCHEMA13_HISTORY.registryCommit,...SCHEMA14_PINS.map(p=>p.originCommit),SCHEMA14_HISTORY.registryCommit,...SCHEMA15_PINS.map(p=>p.originCommit),SCHEMA15_HISTORY.registryCommit,...SCHEMA16_PINS.map(p=>p.originCommit),SCHEMA16_HISTORY.registryCommit,...SCHEMA17_PINS.map(p=>p.originCommit),SCHEMA17_HISTORY.registryCommit,...SCHEMA18_PINS.map(p=>p.originCommit),SCHEMA18_HISTORY.registryCommit,...SCHEMA19_PINS.map(p=>p.originCommit),SCHEMA19_HISTORY.registryCommit,...SCHEMA20_PINS.map(p=>p.originCommit),SCHEMA20_HISTORY.registryCommit,...SCHEMA21_PINS.map(p=>p.originCommit),SCHEMA21_HISTORY.registryCommit,...SCHEMA22_PINS.map(p=>p.originCommit),SCHEMA22_HISTORY.registryCommit,...SCHEMA23_PINS.map(p=>p.originCommit),SCHEMA23_HISTORY.registryCommit,...SCHEMA24_PINS.map(p=>p.originCommit),SCHEMA24_HISTORY.registryCommit,...SCHEMA25_PINS.map(p=>p.originCommit),SCHEMA25_HISTORY.registryCommit,...SCHEMA26_PINS.map(p=>p.originCommit),SCHEMA26_HISTORY.registryCommit,...SCHEMA27_PINS.map(p=>p.originCommit),SCHEMA27_HISTORY.registryCommit,...SCHEMA28_PINS.map(p=>p.originCommit),SCHEMA28_HISTORY.registryCommit,...SCHEMA29_PINS.map(p=>p.originCommit),SCHEMA29_HISTORY.registryCommit,...SCHEMA30_PINS.map(p=>p.originCommit),SCHEMA30_HISTORY.registryCommit,...SCHEMA31_PINS.map(p=>p.originCommit),SCHEMA31_HISTORY.registryCommit,...SCHEMA32_PINS.map(p=>p.originCommit),SCHEMA32_HISTORY.registryCommit,...SCHEMA33_PINS.map(p=>p.originCommit),SCHEMA33_HISTORY.registryCommit,...SCHEMA34_PINS.map(p=>p.originCommit),SCHEMA34_HISTORY.registryCommit,...SCHEMA35_PINS.map(p=>p.originCommit),SCHEMA35_HISTORY.registryCommit,...SCHEMA36_PINS.map(p=>p.originCommit),SCHEMA36_HISTORY.registryCommit,...SCHEMA37_PINS.map(p=>p.originCommit),SCHEMA37_HISTORY.registryCommit,...SCHEMA38_PINS.map(p=>p.originCommit),SCHEMA38_HISTORY.registryCommit,...SCHEMA39_PINS.map(p=>p.originCommit),SCHEMA39_HISTORY.registryCommit,...SCHEMA40_PINS.map(p=>p.originCommit),SCHEMA40_HISTORY.registryCommit,...SCHEMA41_PINS.map(p=>p.originCommit),SCHEMA41_HISTORY.registryCommit,...SCHEMA42_PINS.map(p=>p.originCommit),SCHEMA42_HISTORY.registryCommit,...SCHEMA43_PINS.map(p=>p.originCommit),SCHEMA43_HISTORY.registryCommit,...SCHEMA44_PINS.map(p=>p.originCommit),SCHEMA44_HISTORY.registryCommit,...SCHEMA45_PINS.map(p=>p.originCommit),SCHEMA45_HISTORY.registryCommit,...SCHEMA46_PINS.map(p=>p.originCommit),SCHEMA46_HISTORY.registryCommit,...SCHEMA47_PINS.map(p=>p.originCommit),SCHEMA47_HISTORY.registryCommit,...SCHEMA48_PINS.map(p=>p.originCommit),SCHEMA48_HISTORY.registryCommit,...SCHEMA49_PINS.map(p=>p.originCommit),SCHEMA49_HISTORY.registryCommit,...SCHEMA50_PINS.map(p=>p.originCommit),SCHEMA50_HISTORY.registryCommit,...SCHEMA51_PINS.map(p=>p.originCommit),SCHEMA51_HISTORY.registryCommit,...SCHEMA52_PINS.map(p=>p.originCommit),SCHEMA52_HISTORY.registryCommit,...SCHEMA53_PINS.map(p=>p.originCommit),SCHEMA53_HISTORY.registryCommit,...SCHEMA54_PINS.map(p=>p.originCommit),SCHEMA54_HISTORY.registryCommit,...SCHEMA55_PINS.map(p=>p.originCommit),SCHEMA55_HISTORY.registryCommit,...SCHEMA56_PINS.map(p=>p.originCommit),SCHEMA56_HISTORY.registryCommit,...SCHEMA57_PINS.map(p=>p.originCommit),SCHEMA57_HISTORY.registryCommit,...SCHEMA58_PINS.map(p=>p.originCommit),SCHEMA58_HISTORY.registryCommit,...SCHEMA59_PINS.map(p=>p.originCommit),commit])];
  const facts=readHistoricalFacts(root,commits,paths,{expectedHead:commit});
  if(commits.some(c=>!facts.exists(c)))throw Error('Historical baseline or reviewed successor not ancestral');
  assertVariantHistoryFacts(facts,registry);
  const preflight=()=>{clean(root,commit,facts);checked(root);installedCompiler(root);for(const p of pins)physical(root,p,commit,facts);for(const m of selected){const body=physical(root,m.fixture,commit,facts);const quotes=[`test('${m.test}',`,`test(${JSON.stringify(m.test)},`];if(!body.split(/\r?\n/).some(line=>quotes.some(q=>line.startsWith(q))))throw Error('Exact top-level selector absent');}};
  preflight();
  const executions=[];
  for(const m of selected){
    preflight();
    const argv=['--test','--test-reporter=tap','--test-name-pattern','^'+escapeRegex(m.test)+'$',m.fixture.path];
    const result=spawnSync(process.execPath,argv,{cwd:root,env:{...platformEnv(),NO_COLOR:'1'},encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
    let execution;try{execution={assessment:'partial',...checkedVariantRun(result,m)};}catch(e){execution={assessment:'failed',error:e.message};}
    preflight();
    executions.push({proofId:m.id,variantId:m.variantId,oracleDigest:m.oracleDigest,axis:m.axis,control:m.control,argv,fixture:m.fixture,helperPins:m.helperPins,mode:m.mode,cache:m.cache,...execution});
    if(execution.assessment==='failed')break;
  }
  return {kind:'local_variant_execution',registrySchemaVersion:registry.schemaVersion,previousPolicy:registry.previousPolicy,previousSchema2:registry.previousSchema2,previousSchema3:registry.previousSchema3,previousSchema4:registry.previousSchema4,previousSchema5:registry.previousSchema5,previousSchema6:registry.previousSchema6,previousSchema7:registry.previousSchema7,previousSchema8:registry.previousSchema8,previousSchema9:registry.previousSchema9,previousSchema10:registry.previousSchema10,previousSchema11:registry.previousSchema11,previousSchema12:registry.previousSchema12,previousSchema13:registry.previousSchema13,previousSchema14:registry.previousSchema14,previousSchema15:registry.previousSchema15,previousSchema16:registry.previousSchema16,previousSchema17:registry.previousSchema17,previousSchema18:registry.previousSchema18,previousSchema19:registry.previousSchema19,previousSchema20:registry.previousSchema20,previousSchema21:registry.previousSchema21,previousSchema22:registry.previousSchema22,previousSchema23:registry.previousSchema23,previousSchema24:registry.previousSchema24,previousSchema25:registry.previousSchema25,previousSchema26:registry.previousSchema26,previousSchema27:registry.previousSchema27,previousSchema28:registry.previousSchema28,previousSchema29:registry.previousSchema29,previousSchema30:registry.previousSchema30,previousSchema31:registry.previousSchema31,previousSchema32:registry.previousSchema32,previousSchema33:registry.previousSchema33,previousSchema34:registry.previousSchema34,previousSchema35:registry.previousSchema35,previousSchema36:registry.previousSchema36,previousSchema37:registry.previousSchema37,previousSchema38:registry.previousSchema38,previousSchema39:registry.previousSchema39,previousSchema40:registry.previousSchema40,previousSchema41:registry.previousSchema41,previousSchema42:registry.previousSchema42,previousSchema43:registry.previousSchema43,previousSchema44:registry.previousSchema44,previousSchema45:registry.previousSchema45,previousSchema46:registry.previousSchema46,previousSchema47:registry.previousSchema47,previousSchema48:registry.previousSchema48,previousSchema49:registry.previousSchema49,previousSchema50:registry.previousSchema50,previousSchema51:registry.previousSchema51,previousSchema52:registry.previousSchema52,previousSchema53:registry.previousSchema53,previousSchema54:registry.previousSchema54,previousSchema55:registry.previousSchema55,previousSchema56:registry.previousSchema56,previousSchema57:registry.previousSchema57,commit,baselineCommit:BASE,policyDigest:POLICY,profile:registry.profile,sharedPins:registry.sharedPins,node:process.version,requestedProofIds:selected.map(m=>m.id),executions,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Partial local execution only. No external attestation, complete variant, coverage threshold or release readiness. Trusted local Node and dependencies; compiler package version, not compiler-byte integrity.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}){
  try{if(args.length===1&&['lint','report'].includes(args[0])){const input=checked(root);out(JSON.stringify(args[0]==='lint'?{valid:true,mappings:input.registry.mappings.length,caseEvidenceReady:false,releaseReady:null}:reportVariantRegistry(input,{root}),null,2));return 0;}
    if(args.length>=3&&args[0]==='run'){const result=runVariantProofs(args[1],args.slice(2),{root});out(JSON.stringify(result,null,2));return result.executions.some(e=>e.assessment==='failed')?1:0;}
    err('Usage: node tools/ts_variant_evidence.mjs lint | report | run <exact HEAD SHA> <fixed proof ID>...');return 2;
  }catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();
