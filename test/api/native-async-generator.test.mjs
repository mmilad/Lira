// LIRA-297: authored runtime probes only; historical documents from G113 package.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,resolveProject,compareNativeImports,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR,operations} from '../../tools/bidirectional/index.mts';
import {emitTypeScript,emitPython} from '../../tools/emitters.mts';
import {printDSL} from '../../tools/bidirectional/dsl.mts';
import {nativeAsyncGeneratorReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,assertExactSpan,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
import {measureProject} from '../../tools/ts_project_gate.mjs';
const sources={
  "A": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n",
  "B": "async function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "L": "export const hits:number[]=[];\nasync function normalize(x:number):Promise<number>{hits.push(x);return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\n",
  "SA": "export function* sync(n:number):Generator<number,void,unknown>{yield n;}\nexport async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n",
  "AS": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\nexport function* sync(n:number):Generator<number,void,unknown>{yield n;}\n",
  "KB": "export function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[y,x];return [x,y];}\nasync function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "BK": "async function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\nexport function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[y,x];return [x,y];}\n",
  "S": "export function* sync(n:number):Generator<number,void,unknown>{yield n;}\n",
  "U": "export async function normalize(x:number):Promise<number>{return x;}\n",
  "O": "async function* g(){yield 1;}const f=async function*(){yield 2;};"
};
const archive=JSON.parse(gunzipSync(Buffer.from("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",'base64')).toString('utf8'));
const historical={
  "A": [
    "4e92e317b7d663f193e750b913e7326dfd56a45c12e35c7caa0068a3e25d852b",
    "d3f5833b2d93b5ddfb3a98a53791a6568f51a2f08b9806a4ef8f9122499fd628",
    "ab2dd1e44de291268367d7d0b3b1c728b456de2b97e1e30e430fb63bce9d3369",
    "d3f5833b2d93b5ddfb3a98a53791a6568f51a2f08b9806a4ef8f9122499fd628"
  ],
  "B": [
    "e61d99d9d6d0858b4f870bc5d1b91cef21e59d97e296cc649e127ecec7b02c87",
    "a3dbcf1253a2f2b6e6b4e2c6e73af22d0e83d544f0d78cfcb34708a99257d590",
    "c67a905602ab36a8af8b0949a9645e0f297d0955d4ca2c54c44ff5f5d988d704",
    "a3dbcf1253a2f2b6e6b4e2c6e73af22d0e83d544f0d78cfcb34708a99257d590"
  ],
  "L": [
    "f6ad11b8c7869e422e57b106aa28595dde6b2e42407c54647d2467ccbb7700fa",
    "a26b6aa2f7c8bd1d73daec2aabd8d4c269b5a427796160c23790ed05b7abb4bc",
    "efaf25b7dae5290736f19c180c7d34081f4d1782cb0d972b8744336dd94196c1",
    "a26b6aa2f7c8bd1d73daec2aabd8d4c269b5a427796160c23790ed05b7abb4bc"
  ],
  "SA": [
    "75a813d342cfb3e91b4160be1fc7440d4bb3594d732e883056d15bf8c64a9f4b",
    "efa95521aeb168ae5ef760cb696ac17b7eeeb07ab74b8cea74ea81489eda9b46",
    "2c9a4e08e87f8100490bee32c3c3e53f88d325d216ff6eac54052df54ad2f0a1",
    "efa95521aeb168ae5ef760cb696ac17b7eeeb07ab74b8cea74ea81489eda9b46"
  ],
  "AS": [
    "f53c627e92be7244efb9227bd83b861b738022d3d8432694e88ed6d6d932abac",
    "8a5052a621ac6f0253b7c0f34efee19abdab84a5a49d7513bada675e8d69315e",
    "cdcc8e28211bba572c5124a5e4cab87f831cd3e1c586184279dd01cf706ab2a1",
    "8a5052a621ac6f0253b7c0f34efee19abdab84a5a49d7513bada675e8d69315e"
  ],
  "KB": [
    "0535ea4dbecc884d280f19f1cce641aab4391c787899b396f1a96e4a47e4f277",
    "52b42939cd685149b82f22fcbd6de3e38e48e44432e79f765f37b1cff51fd1ae",
    "e2b222b3dd595462d36def311c1be7ebbc3e4cd7434b53c777e0187f2d5bc1d4",
    "52b42939cd685149b82f22fcbd6de3e38e48e44432e79f765f37b1cff51fd1ae"
  ],
  "BK": [
    "f988890ac7c85cbf4b4884ba8faf6c3a7baa124c25c0383dc9e31cba597566e7",
    "dcea4ae3a52f4da5c25b0898c06a129dfa3975632e14e87534a7e2f72ea4e81c",
    "3b75e1e5540065f3624f767ee43e73fda59fc2a474e257d1bcf4355efb1c190d",
    "dcea4ae3a52f4da5c25b0898c06a129dfa3975632e14e87534a7e2f72ea4e81c"
  ],
  "S": [
    "f2d5f955bcf08501a27731619fff8baf70c9404c30909022461e68e333415233",
    "455ed58762514c4de3174b29962ed3d14769e9e50bfe3169e7f688b3a4d6ee70",
    "a001d2d7f925b6f6a3a855d74eec33232a2ce19d49b867e5f72585f80cffb416",
    "455ed58762514c4de3174b29962ed3d14769e9e50bfe3169e7f688b3a4d6ee70"
  ],
  "U": [
    "4e964874d327f1f199dd6e0ee1536a36d10443c77fdeb56a22236aa5f2efa365",
    "a6ef61d1c7b08c6b3e14298e85e6517004fb213cb3d58e4c3689959394f62977",
    "8057584f586e3f224c3bbd0de952c1f290dff9c406711a38125fd124a136c8c4",
    "a6ef61d1c7b08c6b3e14298e85e6517004fb213cb3d58e4c3689959394f62977"
  ],
  "O": [
    "1d2994ab2a146e8bd6db95f847cd4d1449babc1b7bab64b851f6383f1bc5a85e",
    "ad56d91be0e682bb215ad6a47946e88efe6985a943d3ea94a60ad84071ed48ee",
    "7719096b3b2ad66e1ec0cea639c674314e8fe1e718d9a055aa73738adf2141b6",
    "ad56d91be0e682bb215ad6a47946e88efe6985a943d3ea94a60ad84071ed48ee"
  ]
};
// Actual complete source Results (including issues/files/maps) from the
// installed G113 package for valid exclusions and compiler-diagnosed inputs.
const controls={
  "wrongYield": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield \"bad\";}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n",
  "wrongReturn": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{return n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n",
  "wrongHelper": "async function normalize(x:number):Promise<string>{return \"x\";}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "shadowReturn": "interface AsyncGenerator<A,B,C>{other:number;}\nexport async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\nexport function create(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n",
  "importedHelper": "import {normalize} from \"./dep.mjs\";\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "inferred": "export async function* values(n:number){yield n;}\n",
  "expression": "export const values=async function*(n:number):AsyncGenerator<number,void,unknown>{yield n;};\n",
  "delegated": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield* [n];}\n",
  "multiple": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;yield n;}\n",
  "generic": "export async function* values<T>(n:number):AsyncGenerator<number,void,unknown>{yield n;}\n",
  "nonexport": "async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\n",
  "zero": "export async function* values():AsyncGenerator<number,void,unknown>{yield 7;}\n",
  "defaulted": "export async function* values(n:number):AsyncGenerator<number>{yield n;}\n",
  "classMethod": "export class C{async *values(n:number):AsyncGenerator<number,void,unknown>{yield n;}}\n",
  "callback": "export async function* values(n:()=>number):AsyncGenerator<number,void,unknown>{yield n();}\n",
  "comment": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield /*x*/ n;}\n",
  "alias": "type AG=AsyncGenerator<number,void,unknown>;\nexport async function* values(n:number):AG{yield n;}\n",
  "afterHelper": "export async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\nasync function normalize(x:number):Promise<number>{return x;}\n",
  "optional": "async function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize?.(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "parenthesized": "export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield (n);}\n",
  "escaped": "export async function* values(\\u006e:number):AsyncGenerator<number,void,unknown>{yield n;}\n",
  "defaults": "export async function* values(n:number=7):AsyncGenerator<number,void,unknown>{yield n;}\n",
  "helperOpaque": "async function normalize(x:number):Promise<number>{debugger;return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "helperComment": "async function normalize(x:number):Promise<number>{/*x*/return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "wrongArg": "async function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(7);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "helperShadow": "type Promise<T>=globalThis.Promise<T>;\nasync function normalize(x:number):Promise<number>{return x;}\nexport async function* values(x:number):AsyncGenerator<number,void,unknown>{yield await normalize(x);}\nexport function create(x:number):AsyncGenerator<number,void,unknown>{return values(x);}\n",
  "sameName": "export async function* values(values:number):AsyncGenerator<number,void,unknown>{yield values;}\n",
  "legacyCombined": "async function* g(){yield 1;}const f=async function*(){yield 2;};"
};
const negativeHashes={
  "wrongYield": [
    "e3f4ecda5204b8734ed60471fb1cb8ed3b6c29482dd2c5080f881ca6b03758cf",
    "763ae02d18f0967a8496653b932a8d3e5ee634f291c4640802127113c9263b56"
  ],
  "wrongReturn": [
    "5878743cdd1605f319f8dc605503df6ad556885c39a077126a96326f6e59ef9a",
    "c8ac08b6d526fdbc6be4956030225fab8fe1e99d60924d2af09e8d622d2a207e"
  ],
  "wrongHelper": [
    "c5e3fa36702e20069b3cb1871247a1f102809b3e9f4c52f2eae86deb6e6098db",
    "b5713d1e513d55b84cd80be1634303933c8810bc8c178ea03d1b66bfcb69bd8a"
  ],
  "shadowReturn": [
    "29798155141c494432bfe9ca2f3c467d07cea6cfd2a71de5aa58f3f6bd041834",
    "0c9d64ed11f65c119666ae404291e95459abbe026d25048737ace95a5d959ef9"
  ],
  "importedHelper": [
    "5f78d228f59598de81fc0a592398b42e369d0723a05db1151fd4207fcc068c0b",
    "c35a60d53a8eb7e3ac438421ff52ddb76ae8602417bb5010ab4e949f0d9f8ba6"
  ],
  "inferred": [
    "66a5a4316d7288b6246404470fba4f953d4efa0df14647b1c83b9a1120c6af0a",
    "13e41d5578c605f6b4d2f8aa3aa434bd665ca2e806f4d22389f97fe34cf51398"
  ],
  "expression": [
    "72c9d4e8159c2e7cc799b74517d97a71fb17b3e3149e6d7e0cca1c99e4d02933",
    "28259fef5846718f90be2204d6868315ef0740880579a0056949dfdd33f18157"
  ],
  "delegated": [
    "1e9c7b5b6490891d0bb2192421d05fac766fd115c7f80910e33f65441ad41ed5",
    "6542242ea210f56ac343b563debf3d82eaf75e457aa4f4f306417443c1283eb1"
  ],
  "multiple": [
    "6f7b1b7c379230edcd37ba077496a948e8ff6ba28be90ff2d1627f4a8e14e7a8",
    "0b58aa7faa811c5a6106051c11f40f8a7c0cb8b9e84205799fb462f618cc4e60"
  ],
  "generic": [
    "0e9faa76f6227bffdba0b9c9cd42c0fae90fd21b2021b5dc3062eef4c70fc50f",
    "fdd951f908fd33fb69f5d5545325e06111377c553d738ca6b2edfeddfa545e53"
  ],
  "nonexport": [
    "db1480620b22c20d6fe9c896c919d4d25d04afb05955d8e0e4c09ec9433eb502",
    "986d073ea1e16edd7a56672958518c181ed770369d4024b8e1c1b7950263ca6b"
  ],
  "zero": [
    "af17cbba6a580529979bbab2fb37683c672f398f7482b24e4941f8d3ac50e13d",
    "f47a52e78ef2e970e11ac9c411f00b8ceaecc3c3b10da5885317bf4652ba2df6"
  ],
  "defaulted": [
    "d3ba68ed30476dcad249a6682d0da61d11b6c8e6ced02556f31d419539b1a8bc",
    "cf2a06141610e71d683e1d262367e2595bbecb922d6e09cb4a2b43371fc30aa1"
  ],
  "classMethod": [
    "f92ee51d4ae73abcb7e678a6fe95c4e005d404071415f5303baf82fa97e62b5e",
    "a4d3df293fc99cf47b55a6e6045994f232025ad31048447fb2011a9f48b3f309"
  ],
  "callback": [
    "c44b930ae79ac42370e1e5cd4c4fcef4e71819a5e64d4d7bae31adc038e56c10",
    "ff886d442b3470df18193e2ffdf505a32e0972468b4dddac73ed8570f4ef22a0"
  ],
  "comment": [
    "cc01c6af68e3841c8dacf78f392e5214131384f295db75f8fc5dad98534c90c2",
    "0374f5d937f3c6f35e6ba4f31f0843421e8498901bc7a15128277fcc6ec8c139"
  ],
  "alias": [
    "69f962eb431feee88ad39604ddfb379c79e60f7d88b8d0615ae07ebcfa3bf161",
    "0eaebe7b021c815bb6dd222b232fc700ab279cee0c92f99e594cd213fb5190cf"
  ],
  "afterHelper": [
    "d9f8c39c2c39b9fc6e39f173cc3302201cebfc035871cfc08d3b04a03ecc70ef",
    "80f8f2032d3a61d96731750c7c4dba2bdcde87a3a48fa643649b10278df5ec40"
  ],
  "optional": [
    "9f6867b4d12462d51abe156babaf0c64f4af3a659714bb8b7392766ad7a19408",
    "21d3ccf21712025bbf1eebabeb790320c3829c121e502c0637a08a5e763fb9e2"
  ],
  "parenthesized": [
    "ef8123aa0cbeab048a7545fb43ef8500bef7a22a16a0b7ba93f62f6dfda12387",
    "b7cd4c0837125a2c5f7b6c70125d3855ebe3c320f996344888085b8d6760e8aa"
  ],
  "escaped": [
    "ba2f586c6495f18584af2a447d1bc535ad53676159da54f8399aa341e135c706",
    "5a78e693a2395f8e746f27f2f1cbcbf6e6da18f58391b79e6b70400f7b607f0b"
  ],
  "defaults": [
    "eada7dd32902fadf282d3246bb6eb060e44e4b5226a3af02ca499e98fb926a0b",
    "c506a0f742bd5e7cf44ab92294fecae7932ef5d0a2c5e43679492dfcd869b1ff"
  ],
  "helperOpaque": [
    "a3b1112a948584ff60a2830f7454652863650a3759a0d56abfbdc37868c570ab",
    "81fe1480ee840ec74ed2333ba89300ea55f48ad5b36852334c3e1ae554b949be"
  ],
  "helperComment": [
    "36f4aed24b0b8968771121d4fa66898059b39998b7593461a990bdb0eb1deabb",
    "b8344dd3f94c5caca6d6baf0816db48f30820857bb515b87b20a2b45802856c2"
  ],
  "wrongArg": [
    "6193f3fe0e93312d6c2ed17567b6bf062a494782ffe0e590f6a6a2a2387e8685",
    "bdfa842b139c45e231b4e00f44f58e1c65902e067fb88b5d55dfe6ae404bb40a"
  ],
  "helperShadow": [
    "b52edbd5334a09876f3e9ba0913a8e07fa19c6877fa59e962aeaceb0e48831a6",
    "6f60d28fba543b97c6072e4d2c07d69eab77fce4c5dea3734cf5069f9e86e5fb"
  ],
  "sameName": [
    "cd4bf0f326dc7726ba36da67bcd75f28da2f0ad9facb6c41122af979d755e77d",
    "7d7fb1a333240bce57b24f6129dae60f623cd906a1fa68a6094e406877a6314f"
  ],
  "legacyCombined": [
    "2f39ef5bd7a6795e3ad916b9af456e311dbf4d109cd91671f489e046fde73405",
    "0cc3739f5f381fd5b3efd760556833f4abe70de42fae1acd71b6281c8f8707b5"
  ]
};
const sha=s=>createHash('sha256').update(s).digest('hex'),codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const checked=source=>convert({from:'json',source},{target:['json','ts'],sourceMap:true});
const span=(u,n)=>({start:n.getStart(u.file),end:n.end});
const link=(at,name,binding)=>({at,name,binding,capture:false});
const marker=n=>!!n&&typeof n==='object'&&(Object.hasOwn(n,'nativeAsyncGeneratorText')||Object.values(n).some(marker));
const allTargets={target:['json','ts','facts','description','lira','py'],sourceMap:true};

// Actual G113 sibling maps, including all paths/ranges and their source
// provenance in source mode. For source-free replay only genuine generated
// offsets survive. The old ordinary tracer omitted parameter paths that the
// existing checked-projection map includes; neither may change here.
const untouchedMapHashes={
  "A": [
    [
      "e170bbf21e4812814d33e03807c8f9a786dbf84fedf78fa5ab777b7399e8c50b",
      "74a015c2d869bb5888455526d0b40f6149c8279e65641da27d1852472ca770d3"
    ],
    [
      "803e2283af48d6c5ec904fedef1d6d28a1901f3821b011004e652089e98f4c22",
      "fa2ed1d08dcb30cf5d448cada9059b8c01cc40ec33f9ed54c71922868bb0c9ed"
    ]
  ],
  "B": [
    [
      "15c1f5bee4d5077c5bb1889b27c3b5d7269ba22ea2d408b007f291f03a9e2d4f",
      "2bb6f3d8a43013b6d9ff189ee3681e641e045a4a83871209a6fa13fbf85a84c1"
    ],
    [
      "66f964361b38a5246753ccf9e80c94263b6693509ef3638b6c85d4beab872116",
      "63ed0a9ee39a25bbd7663444c44612a932d10dfe6354ced2727fd3ada492695d"
    ]
  ],
  "L": [
    [
      "809edda3801bde9c4a245bac1a78f01811b1f46535afd05ada5a4d6e923f849a",
      "3640ef6df068f885b736c390afe28928a017d2efb4556c1cd0fe4990e74d3707"
    ],
    [
      "ae430851afd60bee17ed75af1fd7a9808ca1bc9ba0a8813671a1e8dbb8580876",
      "73979b482baa63157d0095ac5fd7f27abd9ce2e0eb07595234a624042f834534"
    ]
  ],
  "SA": [
    [
      "af04d2ea1d2f0c3c7b2e24e2d9e861518b5bce4525a3d82922d8f8a843b9f98a",
      "183c54a8c3c85a5a4fbad84797293f0829a77383f9f95dd8e691120f802bc58b"
    ],
    [
      "af04d2ea1d2f0c3c7b2e24e2d9e861518b5bce4525a3d82922d8f8a843b9f98a",
      "183c54a8c3c85a5a4fbad84797293f0829a77383f9f95dd8e691120f802bc58b"
    ]
  ],
  "AS": [
    [
      "82cbfca9fcfd5e13e835c9d79ec183b88716807792d854039779f03fffc71aa9",
      "9a66d351701e6981d068f6063563ae5bcca9e12eefa0281c038563dbb7449aa5"
    ],
    [
      "82cbfca9fcfd5e13e835c9d79ec183b88716807792d854039779f03fffc71aa9",
      "9a66d351701e6981d068f6063563ae5bcca9e12eefa0281c038563dbb7449aa5"
    ]
  ],
  "KB": [
    [
      "246fc54c90fe9190445915ca32b717512961dd4ac0827b93c281bb8fba2aa9c9",
      "6f674391e75f87b42ff059fa54568b81f12f5a13df60957ef759e7bea6f06797"
    ],
    [
      "246fc54c90fe9190445915ca32b717512961dd4ac0827b93c281bb8fba2aa9c9",
      "6f674391e75f87b42ff059fa54568b81f12f5a13df60957ef759e7bea6f06797"
    ]
  ],
  "BK": [
    [
      "d1463e6bc98277f13c4370629fa7e85543bf841b9a42fd04354e85f9e4dad304",
      "4bf5ab0185a8d50e7ca464e4832923fedbd8e95a1d996fb1ca5000c37b85de77"
    ],
    [
      "d1463e6bc98277f13c4370629fa7e85543bf841b9a42fd04354e85f9e4dad304",
      "4bf5ab0185a8d50e7ca464e4832923fedbd8e95a1d996fb1ca5000c37b85de77"
    ]
  ],
  "D": [
    [
      "c7a62b88c7bb80b7a11ed7063cad33e65e798a885a7a4ef1c90ea5540a7ede8f",
      "2be69acfeaa9761f81f1674e16b7dee2b4edee197806bca51916ad05ad04eadd"
    ],
    [
      "f8e38d2a9c75a429319c04f35abdf79db6ed45cb72f388d115a6e6ff531e0ddb",
      "554f38aeea7e32d0a3266a52894532a194febec4075595c54847e9287252b42c"
    ]
  ]
};
const diagnosedSibling="export function bad(n:number):number{return \"x\";}\nexport async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\n";
function untouchedMap(r,root){return r.files.find(f=>f.target==='ts').map.filter(m=>m.path!==root&&!m.path.startsWith(root+'/'));}
function assertUntouchedMaps(kind,opts,root,source,back,compiled){
  const [original,generated]=untouchedMapHashes[kind][opts.sourceTrivia?1:0];
  assert.equal(sha(JSON.stringify(untouchedMap(source,root))),original,kind);
  for(const result of [back,compiled]){
    assert.equal(result.ok,true);assert.ok(result.files.find(f=>f.target==='ts').map.every(m=>!Object.hasOwn(m,'source')));
    assert.equal(sha(JSON.stringify(untouchedMap(result,root))),generated,kind);
  }
}

function compiler(source){
  const u=compileAuthored(source,CHECK_MODE),f=u.file.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='values');
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const sym=u.checker.getSymbolAtLocation(f.name),param=f.parameters[0],stmt=f.body.statements[0],y=stmt.expression,v=y.expression,
    sig=u.checker.getSignatureFromDeclaration(f),std=u.checker.getSymbolAtLocation(f.type.typeName),ret=u.checker.getReturnTypeOfSignature(sig);
  assert.deepEqual(f.modifiers.map(x=>x.kind),[ts.SyntaxKind.ExportKeyword,ts.SyntaxKind.AsyncKeyword]);assert.equal(f.asteriskToken.getText(u.file),'*');
  assert.equal(sym.flags,ts.SymbolFlags.Function);assert.equal(sym.valueDeclaration,f);assert.deepEqual(sym.declarations,[f]);
  assert.equal(std.name,'AsyncGenerator');assert.equal(std.declarations.length,1);assert.ok(ts.isInterfaceDeclaration(std.declarations[0]));
  assert.equal(std.declarations[0].getSourceFile().fileName,'lib.es2018.asyncgenerator.d.ts');
  assert.deepEqual([std.declarations[0].getStart(),std.declarations[0].end],[899,1410]);
  assert.equal(ret.target,u.checker.getDeclaredTypeOfSymbol(std));assert.equal(ret.target.symbol,std);
  assert.equal(u.checker.getTypeAtLocation(f.type),ret);
  assert.deepEqual(u.checker.getTypeArguments(ret).map(t=>t.flags),[ts.TypeFlags.Number,ts.TypeFlags.Void,ts.TypeFlags.Unknown]);
  assert.equal(u.checker.getTypeAtLocation(y).flags,ts.TypeFlags.Unknown);
  assert.equal(u.checker.getTypeAtLocation(v).flags,ts.TypeFlags.Number);assert.equal(y.asteriskToken,undefined);
  assert.equal(param.parent,f);assert.equal(u.checker.getTypeAtLocation(param).flags,ts.TypeFlags.Number);
  const own=u.checker.getSymbolAtLocation(param.name);assert.equal(own.valueDeclaration,param);assert.deepEqual(own.declarations,[param]);
  const root='/body/'+u.file.statements.indexOf(f),yp=root+'/body/0/value',vp=yp+'/expr';
  const paths=[[root,f],[root+'/params/0',param],[root+'/returns',f.type],[root+'/returns/args/2',f.type.typeArguments[2]],[root+'/body/0',stmt],[yp,y],[vp,v]],links=[];
  const actualRanges=[f,f.name,f.asteriskToken,param,f.type,stmt,y,v];
  if(ts.isAwaitExpression(v)){
    const c=v.expression,h=u.file.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='normalize'),hs=u.checker.getResolvedSignature(c);
    assert.ok(ts.isCallExpression(c));assert.equal(hs.declaration,h);
    assertDeclaration(u,c.expression,ts.SyntaxKind.FunctionDeclaration,span(u,h));
    assertDeclaration(u,c.arguments[0],ts.SyntaxKind.Parameter,span(u,param));
    const ps=u.checker.getSymbolAtLocation(h.type.typeName),pr=u.checker.getReturnTypeOfSignature(hs);
    assert.equal(ps.name,'Promise');assert.deepEqual(ps.declarations.map(d=>d.getSourceFile().fileName),['lib.es5.d.ts','lib.es2015.iterable.d.ts','lib.es2015.promise.d.ts','lib.es2015.symbol.wellknown.d.ts','lib.es2018.promise.d.ts']);
    assert.equal(pr.target,u.checker.getDeclaredTypeOfSymbol(ps));assert.equal(pr.target.symbol,ps);assert.equal(u.checker.getTypeAtLocation(c),pr);
    assert.deepEqual(u.checker.getTypeArguments(pr).map(t=>t.flags),[ts.TypeFlags.Number]);
    assert.equal(u.checker.getAwaitedType(pr).flags,ts.TypeFlags.Number);
    const cp=vp+'/expr';paths.push([cp,c],[cp+'/callee',c.expression],[cp+'/args/0',c.arguments[0]]);
    links.push(link(cp+'/callee',h.name.text,'/body/'+u.file.statements.indexOf(h)),link(cp+'/args/0',param.name.text,root+'/params/0'));
    actualRanges.push(c,c.expression,c.arguments[0]);
  }else{
    assertDeclaration(u,v,ts.SyntaxKind.Parameter,span(u,param));links.push(link(vp,param.name.text,root+'/params/0'));
  }
  const consumer=u.file.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='create');
  if(consumer){
    const c=consumer.body.statements[0].expression,cp='/body/'+u.file.statements.indexOf(consumer),vpath=cp+'/body/0/value';
    assertDeclaration(u,c.expression,ts.SyntaxKind.FunctionDeclaration,span(u,f));
    assertDeclaration(u,c.arguments[0],ts.SyntaxKind.Parameter,span(u,consumer.parameters[0]));
    assert.equal(u.checker.getResolvedSignature(c).declaration,f);
    paths.push([cp,consumer],[vpath+'/callee',c.expression],[vpath+'/args/0',c.arguments[0]]);
    links.push(link(vpath+'/callee','values',root),link(vpath+'/args/0',consumer.parameters[0].name.text,cp+'/params/0'));
    actualRanges.push(consumer,c.expression,c.arguments[0]);
  }
  return {u,f,root,links,paths:paths.map(([p,n])=>[p,span(u,n)]),actualRanges};
}
const ranges={
  A:[[0,85],[23,29],[21,22],[30,38],[40,75],[76,84],[76,83],[82,83],[86,173],[162,168],[169,170]],
  B:[[62,164],[85,91],[83,84],[92,100],[102,137],[138,163],[138,162],[144,162],[150,162],[150,159],[160,161],[165,252],[241,247],[248,249]],
  L:[[106,208],[129,135],[127,128],[136,144],[146,181],[182,207],[182,206],[188,206],[194,206],[194,203],[204,205]]
};
const generatedRanges={
  A:[[16,101],[39,45],[37,38],[46,54],[56,91],[92,100],[92,99],[98,99],[103,199],[187,193],[194,195]],
  B:[[87,189],[110,116],[108,109],[117,125],[127,162],[163,188],[163,187],[169,187],[175,187],[175,184],[185,186],[191,287],[275,281],[282,283]],
  L:[[138,240],[161,167],[159,160],[168,176],[178,213],[214,239],[214,238],[220,238],[226,238],[226,235],[236,237]]
};
async function runtime(source,kind){
  for(const mode of RUNTIME_MODES){
    const e=executeAuthored(source,mode),g=(e.create??e.values)(7);
    if(kind==='L')assert.deepEqual(e.hits,[]);
    assert.equal(g[Symbol.iterator],undefined);assert.equal(g[Symbol.asyncIterator](),g);
    const first=g.next();assert.ok(first instanceof Promise);assert.deepEqual(await first,{value:7,done:false});
    if(kind==='L')assert.deepEqual(e.hits,[7]);
    assert.deepEqual(await g.next(),{value:undefined,done:true});
    const h=(e.create??e.values)(8),closed=h.return(undefined);assert.ok(closed instanceof Promise);
    assert.deepEqual(await closed,{value:undefined,done:true});
    assert.deepEqual(await h.next(),{value:undefined,done:true});
    if(kind==='L')assert.deepEqual(e.hits,[7]);
  }
}
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
test('native async generator declaration preserves compiler ownership, lazy async iteration and historical checked modes',async()=>{
  for(const {kind,opts,doc,code,sourceTrip} of archive){
    const source=sources[kind],q=opts.sourceTrivia?2:0,old=importJSON(doc),modeOff={...opts,[nativeAsyncGeneratorReadMode]:false};
    assert.equal(sha(doc),historical[kind][q]);assert.equal(sha(code),historical[kind][q+1]);
    const prior=importTypeScript(source,undefined,modeOff);assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const oldBack=checked(doc);assert.equal(oldBack.ok,true);assert.equal(codeOf(oldBack,'json'),doc);assert.equal(codeOf(oldBack,'ts'),code);
    const request={from:'ts',source,...opts},targets={target:['json','ts','facts','description'],sourceMap:true};
    const out=convert(request,targets);assert.deepEqual(out,registered.convert(request,targets));
    if(['S','U','O'].includes(kind)){
      assert.equal(out.ok,sourceTrip);assert.equal(codeOf(out,'json'),doc);assert.equal(marker(out.ir),false);
      if(sourceTrip)assert.equal(codeOf(out,'ts'),code);
      continue;
    }
    const fresh=roundTrip(source,undefined,opts);assert.equal(fresh.ok,true);assert.equal(fresh.code,code);assert.equal(out.ok,true);
    const o=compiler(source),g=compiler(code),root=o.root,n=fresh.before.ir.body[o.u.file.statements.indexOf(o.f)];
    assert.equal(n.nativeAsyncGeneratorText,o.f.getText(o.u.file));assert.equal(Object.hasOwn(n,'nativeGeneratorText'),false);
    assert.deepEqual(n.modifiers,{export:true,async:true});assert.equal(n.body[0].value.kind,'ts.yield');
    assert.equal(n.body[0].value.delegate,false);
    assert.equal(n.body[0].value.expr.kind,ts.isAwaitExpression(o.f.body.statements[0].expression.expression)?'ts.await':'ref');
    assertRawAstEqual(o.u,g.u);assertDiagnosticIdentity(o.u,g.u);
    for(const l of o.links)assert.ok(fresh.before.links.some(x=>JSON.stringify(x)===JSON.stringify(l)),JSON.stringify(l));
    assert.deepEqual(fresh.after.links,fresh.before.links);
    assert.deepEqual(fresh.before.links.filter(l=>l.at.startsWith(root+'/body/0/value')),o.links.filter(l=>l.at.startsWith(root+'/body/0/value')));
    assert.ok(operations(fresh.before.ir).filter(e=>e.scope===root).every(e=>e.syntactic===true));
    assert.ok(operations(fresh.before.ir).some(e=>e.scope===root&&e.action==='yield'&&e.syntactic===true));
    const newDoc=codeOf(out,'json'),back=checked(newDoc);
    assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),newDoc);assert.equal(codeOf(back,'ts'),code);
    assert.deepEqual(importJSON(newDoc).ir,fresh.before.ir);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const maps=out.files.find(f=>f.target==='ts').map,generatedOnly=compile(fresh.before.ir,{target:'ts',sourceMap:true});
    assertUntouchedMaps(kind,opts,root,out,back,generatedOnly);
    for(const [path,r] of o.paths.filter(([path])=>path===root||path.startsWith(root+'/'))){
      const gen=g.paths.find(([p])=>p===path)[1];assert.deepEqual(maps.find(m=>m.path===path),{path,...gen,source:{path,...r}});
      for(const result of [generatedOnly,back]){
        assert.equal(result.ok,true);const map=result.files.find(f=>f.target==='ts').map;
        assert.deepEqual(map.find(m=>m.path===path),{path,...gen});assert.ok(map.every(m=>!Object.hasOwn(m,'source')));
      }
    }
    if(Object.hasOwn(ranges,kind)){
      for(const [unit,expected] of [[o,ranges[kind]],[g,generatedRanges[kind]]])unit.actualRanges.forEach((v,i)=>assertExactSpan(unit.u,v,{start:expected[i][0],end:expected[i][1]}));
      await runtime(source,kind);await runtime(code,kind);
      const portable=convert(request,{target:['lira','py','ts']});
      assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(x=>x.target===target&&x.keyword==='ts.generator'&&x.path===root&&x.blocking));
      assert.throws(()=>emitTypeScript(fresh.before.ir),/compiler validation/);
      const forged=structuredClone(fresh.before.ir);delete forged.module.sourceKind;
      assert.throws(()=>emitPython(forged),/native projection/i);assert.throws(()=>printDSL(forged));
    }
    if(kind==='A'||kind==='B'){
      const saved=JSON.parse(newDoc),v1=structuredClone(saved);v1.version=1;assert.equal(checked(JSON.stringify(v1)).ok,false);
      for(const edit of [n=>delete n.nativeAsyncGeneratorText,n=>n.nativeAsyncGeneratorText=null,n=>n.nativeAsyncGeneratorText=n.nativeAsyncGeneratorText.replace('async ',''),n=>n.nativeAsyncGeneratorText=n.nativeAsyncGeneratorText.replace('function*','function'),n=>n.modifiers.async=false,n=>n.name='Other',n=>n.params[0].name='other',n=>n.returns.name='Generator',n=>n.returns.args[2]='number',n=>n.body[0].value.delegate=true,n=>n.body[0].value.text='yield 8',n=>n.body[0].text='yield 8;',n=>n.nativeGeneratorText=n.nativeAsyncGeneratorText,n=>n.body[0].sourceSpan={start:1,end:2},n=>{if(n.body[0].value.expr.kind==='ts.await')n.body[0].value.expr.expr.callee.name='other';else n.body[0].value.expr.name='other';}]){
        const bad=structuredClone(saved);edit(bad.ir.body[o.u.file.statements.indexOf(o.f)]);refused(bad);
      }
    }
  }
  // A diagnosed unrelated sibling keeps exactly its old ordinary trace,
  // compiler issue, declaration and code; the independently valid generator
  // is still structured. Its child map is the only new map territory.
  for(const opts of [{},{sourceTrivia:'preserve'}]){
    const out=convert({from:'ts',source:diagnosedSibling,...opts},{target:['json','ts'],sourceMap:true});
    assert.equal(out.ok,true);assert.ok(out.ir.body[1].nativeAsyncGeneratorText);
    assert.deepEqual(out.ir.body[0],{op:'define',kind:'function',name:'bad',modifiers:{export:true},params:[{name:'n',type:'number'}],returns:'number',body:[{op:'return',value:{kind:'literal',type:'string',value:'x'}}]});
    assert.deepEqual(out.links,[link('/body/1/body/0/value/expr','n','/body/1/params/0')]);
    assert.deepEqual(out.issues,[{origin:'typescript',code:'ts-diagnostic',severity:'error',blocking:false,message:"Type 'string' is not assignable to type 'number'.",start:37,end:43,line:1,column:38,tsCode:2322,path:'/body/0/body/0'}]);
    const code=codeOf(out,'ts'),doc=codeOf(out,'json'),compiled=compile(out.ir,{target:'ts',sourceMap:true}),back=checked(doc);
    assert.equal(code,'// module input\nexport function bad(n: number): number {\n  return "x";\n}\n\n\nexport async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}\n');
    const o=compileAuthored(diagnosedSibling,CHECK_MODE),g=compileAuthored(code,CHECK_MODE);
    assert.deepEqual(o.semantic.map(d=>[d.code,d.start,d.end]),[[2322,37,43]]);assertRawAstEqual(o,g);assertDiagnosticIdentity(o,g);
    assertUntouchedMaps('D',opts,'/body/1',out,back,compiled);
    const p='/body/1/body/0/value/expr',formal=o.file.statements[1].parameters[0],yielded=o.file.statements[1].body.statements[0].expression.expression,gen=g.file.statements[1].body.statements[0].expression.expression;
    assertDeclaration(o,yielded,ts.SyntaxKind.Parameter,span(o,formal));
    assert.deepEqual(out.files.find(f=>f.target==='ts').map.find(m=>m.path===p),{path:p,...span(g,gen),source:{path:p,...span(o,yielded)}});
    for(const result of [back,compiled])assert.deepEqual(result.files.find(f=>f.target==='ts').map.find(m=>m.path===p),{path:p,...span(g,gen)});
  }
  const diagnosed={wrongYield:[[2322,82,87]],wrongReturn:[[2322,76,82]],wrongHelper:[[2322,146,164]],shadowReturn:[[2741,87,122]],importedHelper:[[2792,24,35]]};
  for(const [kind,source] of Object.entries(controls)){
    const o=compileAuthored(source,CHECK_MODE);assert.deepEqual(o.syntax,[]);assert.deepEqual(o.semantic.map(d=>[d.code,d.start,d.end]),diagnosed[kind]??[]);
    for(const [i,opts] of [{},{sourceTrivia:'preserve'}].entries()){
      const out=convert({from:'ts',source,...opts},allTargets);
      assert.equal(marker(out.ir),false,kind);assert.equal(sha(JSON.stringify(out)),negativeHashes[kind][i],kind);
    }
  }
  // An exact coordinated finite edit is revalidated by an actual fresh parse;
  // the retained declaration text and children must agree.
  const source=sources.A;
  for(const opts of [{},{sourceTrivia:'preserve'}]){
    const old=JSON.parse(codeOf(convert({from:'ts',source,...opts},{target:'json'}),'json')),change=old.ir.body[0];
    change.nativeAsyncGeneratorText=change.nativeAsyncGeneratorText.replace('(n:number)','(q:number)').replace('yield n','yield q');
    change.params[0].name='q';change.body[0].text='yield q;';change.body[0].value.text='yield q';change.body[0].value.expr.name='q';
    const edited=checked(JSON.stringify(old));assert.equal(edited.ok,true);
    const freshEdit=convert({from:'ts',source:source.replace('(n:number)','(q:number)').replace('yield n','yield q'),...opts},{target:['json','ts']});
    assert.equal(codeOf(edited,'json'),codeOf(freshEdit,'json'));assert.equal(codeOf(edited,'ts'),codeOf(freshEdit,'ts'));
    if(opts.sourceTrivia)assert.equal(emit(old.ir,'ts',{source}).code,null);
  }
  const app='import {values} from "./dep.mjs";\nexport function use(n:number):AsyncGenerator<number,void,unknown>{return values(n);}\n';
  const files={'dep.mts':sources.A,'app.mts':app},compilerConfig={packageType:'module',verbatimModuleSyntax:true};
  const project=measureProject(files,{compiler:compilerConfig});
  assert.equal(project.diagnostics.raw.status,'equal');assert.equal(project.graphRoundTrip.status,'equal');
  assert.ok(project.files.every(f=>f.roundTrip==='equal'&&f.nativeAst==='equal'));
  const binding=project.nativeEvidence.bindings.find(b=>b.name==='values');
  assert.equal(binding.status,'verified');assert.deepEqual(binding.native.declarations,[{file:'dep.mts',start:0,end:85}]);
  assert.deepEqual(binding.virtual.declaration,{file:'dep.mts',path:'/body/0',start:0,end:85});
  const nativeCompiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true,verbatimModuleSyntax:true};
  for(const [i,map] of [[0,files],...[{}, {sourceTrivia:'preserve'}].map(opts=>[1,Object.fromEntries(Object.entries(files).map(([k,v])=>[k,roundTrip(v,undefined,opts).code]))])]){
    const graph=resolveProject({files:map,entry:'app.mts'}),native=compareNativeImports({files:map,compiler:nativeCompiler});
    assert.deepEqual(graph.reachable,['app.mts','dep.mts']);assert.deepEqual(graph.issues,[]);
    assert.deepEqual(graph.links,[{from:'app.mts',at:'/body/0/items/0',name:'values',to:'dep.mts',binding:'export',imported:'values',declaration:'/body/0'}]);
    assert.equal(native.status,'measured');assert.deepEqual(native.nativeOnly,[]);assert.deepEqual(native.virtualOnly,[]);
    assert.equal(native.edges.length,1);assert.equal(native.edges[0].status,'verified');assert.equal(native.bindings.length,1);
    const [b]=native.bindings,range={file:'dep.mts',start:i?16:0,end:i?101:85};
    assert.deepEqual(b.at,{start:i?25:8,end:i?31:14});assert.equal(b.status,'verified');assert.equal(b.relation,'exact');
    assert.deepEqual(b.native.declarations,[range]);assert.deepEqual(b.virtual.declaration,{...range,path:'/body/0'});
  }
});
