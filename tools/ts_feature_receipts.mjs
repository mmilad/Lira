import { readFileSync, realpathSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, relative, sep, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {readHistoricalFacts,historicalSha} from './ts_matrix_git_facts.mjs';

// A reviewed, bounded allowlist, not a catalog interpreter. This prototype
// runs only authored local tests, never a command or source supplied by a case.
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FIXTURE = 'test/api/native-imports.test.mjs';
const BLOB = '548591d07557357a53b76d50ba1f37d6568ad827';
export const MANIFEST_VERSION = 18;
const VERSION = MANIFEST_VERSION;
const COMPILER = Object.freeze({ typescript:'5.9.3', module:'NodeNext', moduleResolution:'NodeNext', target:'ES2022', strict:true });
const mappings = [
  ['API-03.exact-native-declaration',['nativeProjectResolution','sourceSpans','nativeDiagnostics'],"explicit ./dep.js: the checker's target and exact declaration span verify the virtual link"],
  ['API-03.nodenext-extensionless',['nativeProjectResolution','nativeDiagnostics'],"extensionless ./dep: TS2835 and no native target, although the virtual map links dep.ts"],
  ['API-03.namespace-module',['nativeProjectResolution','sourceSpans'],"export * as ns is a measured namespace binding with its exact `* as ns` range"],
  ['API-03.host-isolation',['nativeProjectResolution'],"the host never reads outside the map: an authored file on disk is not found or touched"],
  ['MOD-03.named-reexport',['nativeProjectResolution'],"aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart"],
];
const originalMappings = mappings.map(([caseId,axes,test])=>({caseId,axes,fixture:FIXTURE,fixtureBlob:BLOB,test,compiler:COMPILER,compilerBasis:'Fixture blob reviewed: NODENEXT module/resolution supplied to compareNativeImports; exact comparator defaults asserted in first test. Other mappings use this same run helper; no inference from test name.'}));
const SINGLE = {typescript:'5.9.3', target:'ES2022', module:'ESNext', strict:true, noEmit:true, noResolve:true};
const TRANSPILE_NODE_NEXT = {target:'ES2022', module:'NodeNext', moduleResolution:'NodeNext', verbatimModuleSyntax:true};
const extended = [
  ['MOD-03.namespace-reexport',['parseValidation','structuredIr','sourceSpans','nativeReprintIr'],'namespace-reexports','89bebdfaeaa1e9a02ba2edc9f7d525092b029c37','namespace re-exports keep their exact form, clause spans, JSON and compiler emit',{...SINGLE, transpile:TRANSPILE_NODE_NEXT},'importTypeScript/roundTrip use compiler.mjs; moduleLines explicitly asserts NodeNext ES2022 verbatim emit; no runtime claim.'],
  ['MOD-03.star-reexport',['nativeProjectResolution','sourceSpans','nativeDiagnostics'],'star-reexports','d4f4052f178b7636425ead364de3f9c8fdebb6ae','the compiler resolves every star binding to the same declaration, before and after reprinting',{...COMPILER,verbatimModuleSyntax:true},'measureProject and compileProject in ts_project_gate.mjs with verbatimModuleSyntax true explicitly compare compiler declarations, variable span and canonical diagnostics, including wrong-lane control.'],
  ['FUNC-02.parameter-property',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'parameter-property-structured','0dc8361e4308184ddd96fe562c8d0883eb78574f','exact JSON: kind, name, type, modifiers in source order, then optional or default; plain parameters unchanged',SINGLE,'importTypeScript, gate and roundTrip use compiler.mjs ES2022 ESNext strict/noResolve; exact JSON, native AST and declared parameter spans, not runtime.'],
  ['STMT-02.c-style-for',['parseValidation','structuredIr','sourceSpans','lexicalLinks','nativeReprintIr','nativeAst'],'for-loops','95b0d61cc9f0095e171caab641c4b3caa84cb422','several let declarators, a condition and a postfix update keep their structure, ranges and exact reprint',SINGLE,'read/roundTrip and directive gate use compiler.mjs; only original source is executed in this test, so no runtime equivalence asserted.'],
  ['STMT-02.per-iteration-let',['parseValidation','lexicalLinks','nativeReprintIr','runtimeSemantics'],'for-loops','95b0d61cc9f0095e171caab641c4b3caa84cb422',"each iteration's let binding is its own: closures see their index, same names in sibling and nested loops stay apart",{...SINGLE,transpile:{target:'ES2022',module:'CommonJS'}},'sameRuns uses stable roundTrip/read links and authored source plus reprint transpileModule ES2022 CommonJS; expected closure values and nested grid.'],
  ['TYPE-06.keyof',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'indexed-keyof','aaa6afb9e00d5f2425fedcbf63d30ff7643fe65f','Ky-shaped probe: K extends keyof Hooks and Required<Hooks>[K]',SINGLE,'read checks exact keyof constraint IR/span, exact() checks directive-gate AST and native roundtrip normalized IR; compiler.mjs options.'],
  ['TYPE-06.indexed-access',['parseValidation','structuredIr','sourceSpans','nativeReprintIr','nativeAst'],'indexed-keyof','aaa6afb9e00d5f2425fedcbf63d30ff7643fe65f','indexed access on generics, arrays, references and chains',SINGLE,'read asserts native indexed roots, including structured string literal operands and exact nested object and literal spans; exact() gates AST/IR; compiler.mjs options. Not complete child coverage.'],
].map(([caseId,axes,file,fixtureBlob,test,compiler,compilerBasis])=>({caseId,axes,fixture:'test/api/'+file+'.test.mjs',fixtureBlob,test,compiler,compilerBasis}));
// Version 3 appends bounded P0 evidence mappings; the twelve version 2
// records above are retained, including their literal test names and pins.
const P0_EVIDENCE = '1600392e170ba7e01ddbbc424d26e41aaecfe227';
const p0 = [
  ['FUNC-01.function',['parseValidation','structuredIr','nativeReprintIr'],'test/bidirectional/core.test.mjs','2af9fdd3cd838f9c687e872f2aebfae991ebb318','both frontends agree on typed addition and the IR edit controls execution',{...SINGLE,transpile:{target:'ES2022'}},'The exact ordinary module function is round-tripped and compared with the DSL IR. The generated TS and an IR edit execute with expected values; no original/reprint runtime equivalence claimed.'],
  ['FUNC-01.plain-parameter',['parseValidation','structuredIr'],'test/api/callable-signatures.test.mjs','8f4038153f5a198f4868be182c405c4ac39d9661','plain parameters keep their portable form, keywords and output',SINGLE,'Exact ordinary parameter name/type IR and absence of native parameter-only keywords, version 1 serialization and target presence; no runtime or source-span claim.'],
  ['FUNC-01.return-inference',['parseValidation','structuredIr'],'test/bidirectional/returns.test.mjs','fa223f8ae3dc2b1c59af1c58c973b4a42c7ef91f','inferred, explicit void, typed and legacy missing results stay distinct (D060)',SINGLE,'Authored ordinary function checks distinguish null inferred result from explicit type and void, including DSL roundtrip of the result field and legacy default distinction; not general inferred type or native AST parity.'],
  ['FUNC-01.overload',['parseValidation','structuredIr','sourceSpans','lexicalLinks','nativeReprintIr','nativeAst','nativeDiagnostics'],'test/api/overload-signatures.test.mjs','cdbe385a60aea76bd683e65ba1edb834f039efff','VS Code-shaped overloads: isNonEmptyArray and range keep each signature, in order, apart from the implementation',SINGLE,'Authored signatures/implementations, exact ranges and lexical implementation link; exact() checks raw AST, strict roundtrip and diagnostics. No overload runtime or broad project-resolution claim.'],
  ['CLASS-01.static-field',['parseValidation','structuredIr','nativeReprintIr','nativeDiagnostics','runtimeSemantics'],'test/api/generic-classes.test.mjs','e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a','CallbackIterable<T>: static and instance members keep their order, scope and receiver links',{...SINGLE,project:{...COMPILER,verbatimModuleSyntax:true},transpile:{target:'ES2022',module:'CommonJS',useDefineForClassFields:'compiler default (omitted)'}},'Authored public static readonly field is in exact member order, its native constructor initializer is structured, original and reprint both have the expected static instance and callback behavior, and single-unit/NodeNext diagnostics agree. Static field declaration range itself not asserted.'],
  ['CLASS-01.accessor',['parseValidation','structuredIr','lexicalLinks','nativeReprintIr','nativeDiagnostics'],'test/bidirectional/core.test.mjs','2af9fdd3cd838f9c687e872f2aebfae991ebb318','accessor pair and arrow receiver keep separate identity and execute',{...SINGLE,transpile:{target:'ES2022'}},'Ordered getter/setter/method identities, receiver capture link and no diagnostics, native roundtrip, invalid accessors remain opaque. Generated accessor behavior executes correctly; no original/reprint runtime parity claimed.'],
  ['CLASS-01.constructor',['parseValidation','structuredIr','nativeReprintIr','nativeDiagnostics','runtimeSemantics'],'test/api/generic-classes.test.mjs','e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a','non-generic portable: the explicit form written in the source reaches Lira and Python',{...SINGLE,transpile:{module:'CommonJS',targets:['ES2015','ES2022'],useDefineForClassFields:[true,false]}},'Ordinary explicit constructor/field/method shapes, strict checked native reprint, exact original/reprint own-key and method result in all four field configurations. Portable output presence only; no Python runtime equivalence or exact raw AST claim.'],
  ['API-01.malformed-json',['parseValidation'],'test/api/conversion.test.mjs','b814ce74076eba7a9de4e69d851188fb4bbd59e2','reject malformed inputs, bad options and non-JSON IR without leaking source',SINGLE,'The public conversion path refuses malformed JSON and other invalid inputs with blocking issues and no files; cyclic/non-JSON IR and bad options refused. Not exhaustive schema validation.'],
  ['API-01.legacy-v1',['parseValidation'],'test/bidirectional/version.test.mjs','ce11327be558b5f3f7803878bd377b66f480265f','version 1 equality keeps its loose meaning or is refused',SINGLE,'Legacy v1 TypeScript loose equality refuses explicitly, v2 accepts, known numeric shared v1 reopens to v2 and unknown shared v1 refuses. Not universal backwards compatibility.'],
  ['API-02.utf16-spans',['sourceSpans'],'test/api/sourcemap.test.mjs','d3c79eb1c92f839d9b86c186138763418eae5abe','declarations and nested expressions map to exact UTF-16 source ranges',SINGLE,'Exact UTF-16 JS-string slicing and offsets for declarations, nested name/literal and return ranges in authored CRLF input, plus shared line fallback. No broad source-map completeness.'],
  ['API-02.authentic-facts',['facts'],'test/api/facts.test.mjs','f00b3380978f5654be0743ab056aae90301df57d','parameter and receiver arguments produce forward events',SINGLE,'The facts output contains exactly four forward events with names, IR paths and scopes; literal and computed expressions in the authored calls do not become fabricated forwards. No lexical-link or runtime-call-resolution claim.'],
  ['API-04.graph-native-separate',['nativeProjectResolution','sourceSpans'],'test/api/project-gate.test.mjs','e576dccd11435f3e5a3986d9d4f2ae1fba73bc3c','LIRA-117: native evidence is measured separately from graph stability under the same caps',{...COMPILER,verbatimModuleSyntax:false,packageTypes:['module','commonjs']},'The fixture checks distinct graph roundtrip and native reports, exact two compiler declaration ranges, missing edge/binding/omission, native diagnostic positions and CJS/ESM mode changes. It does not imply full native project closure or independent diagnostic-equivalence axis.'],
].map(([caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis])=>({caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis,evidenceCommit:P0_EVIDENCE}));
// Version 4 adds a second bounded P0 evidence batch. All 24 earlier
// mappings, including their literal names, modes and fixture pins, are unchanged.
const P0_EVIDENCE_NEXT = '62ab6bd7ddf407093e65f257a0c31112d19235a3';
const p0Next = [
  ["FUNC-01.method",["parseValidation","structuredIr","lexicalLinks","nativeReprintIr","nativeDiagnostics"],"test/api/generic-classes.test.mjs","e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a","MonotonousArray<T>: a static read binds to the class, instance writes to the method's receiver",{...SINGLE,project:{...COMPILER,verbatimModuleSyntax:true}},"Exact ordinary instance method kind/name in member order, its receiver binds to that method and class reference to the class; same() and NodeNext diagnostic checks preserve structure and links. No runtime execution or exact method source-span claim."],
  ["FUNC-01.constructor",["parseValidation","structuredIr","sourceSpans","lexicalLinks","nativeReprintIr"],"test/api/parameter-property-links.test.mjs","f262d37a8e4c598733cfe7a37046df73d34577a6","portable: the explicit form links its receiver and value with real spans",SINGLE,"Authored explicit constructors with ordinary parameters, receiver/parameter bindings, exact field and assignment target ranges, derived super/set operations and stable reprint. The test does not assert runtime parity or portable execution."],
  ["FUNC-01.getter",["parseValidation","structuredIr","nativeReprintIr","nativeDiagnostics"],"test/bidirectional/core.test.mjs","2af9fdd3cd838f9c687e872f2aebfae991ebb318","accessor pair and arrow receiver keep separate identity and execute",{...SINGLE,transpile:{target:'ES2022'}},"Exact ordered getter kind beside a setter, no native diagnostics and checked native roundtrip. Generated TypeScript reads the getter after a setter write and invalid getter stays opaque. No original/reprint runtime equivalence or getter lexical-binding claim."],
  ["FUNC-01.setter",["parseValidation","structuredIr","nativeReprintIr","nativeDiagnostics"],"test/bidirectional/core.test.mjs","2af9fdd3cd838f9c687e872f2aebfae991ebb318","accessor pair and arrow receiver keep separate identity and execute",{...SINGLE,transpile:{target:'ES2022'}},"Exact ordered setter kind beside a getter, no native diagnostics and checked native roundtrip. Generated TypeScript observes value after a setter write and invalid setter stays opaque, but no original/reprint runtime equivalence or setter lexical-binding claim."],
  ["CLASS-01.instance-field",["parseValidation","structuredIr","nativeReprintIr","nativeAst","nativeDiagnostics","runtimeSemantics"],"test/api/generic-classes.test.mjs","e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a","non-generic native: initialized fields above the modeled constructor keep their own-key order",{...SINGLE,project:{...COMPILER,verbatimModuleSyntax:true},diagnose:{module:'ESNext',targets:['ES2015','ES2022'],strict:true,noEmit:true,skipLibCheck:true,useDefineForClassFields:[true,false]},transpile:{module:'CommonJS',targets:['ES2015','ES2022'],useDefineForClassFields:[true,false]}},"Two initialized ordinary instance fields are explicit ordered member kinds/names, without a synthesized parameter-property field. exact() checks AST and strict reprint; NodeNext and four class-field configurations check diagnostics, actual original/reprint own-key order and initialized read. Field declaration span itself is not asserted."],
  ["CLASS-01.method",["parseValidation","structuredIr","nativeReprintIr","runtimeSemantics"],"test/api/generic-classes.test.mjs","e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a","non-generic native: a class whose state is only its parameter properties is modeled too",{...SINGLE,transpile:{module:'CommonJS',targets:['ES2015','ES2022'],useDefineForClassFields:[true,false]}},"Ordinary twice method stays in exact ordered member kinds/names and stable native IR; actual source/reprint method return value and instance keys match in four runtime configurations. same() explicitly permits raw AST parenthesization change; method source span and independent native diagnostic axis not claimed."],
  ["API-01.versioned-schema",["parseValidation"],"test/bidirectional/version.test.mjs","ce11327be558b5f3f7803878bd377b66f480265f","reject unknown versions, extra semantics and lossy serialization",{typescript:'5.9.3', mode:'versioned schema validation; no native compiler parity claim'},"Unknown version literals fail explicitly, malformed wrappers produce no IR, unexpected/lossy extra attributes fail serialization and stale IDs are reconstructed. The fixture starts from authored DSL; no TypeScript compiler diagnostic or runtime axis is claimed."],
  ["API-01.explicit-migration-refusal",["parseValidation"],"test/bidirectional/version.test.mjs","ce11327be558b5f3f7803878bd377b66f480265f","opaque nodes are refused in version 1 and in portable Lira IR",SINGLE,"Native v2 opaque do-while is accepted as v2 and bare current IR, explicitly refused at v1 and in portable Lira IR; forged incompatible opaque syntax is refused. No claim universal migration compatibility or previous-reader version execution."],
  ["API-02.lexical-target",["lexicalLinks"],"test/bidirectional/core.test.mjs","2af9fdd3cd838f9c687e872f2aebfae991ebb318","inner binding, outer capture, and repeated member names resolve by scope",{...SINGLE,transpile:{target:'ES2022'}},"Inner reference binds exactly to inner parameter path with capture false, while same-name methods on two classes bind their receiver to their own distinct method paths. The generated closure executes, but no native runtime parity or source-span claim."],
  ["API-02.lexical-capture",["lexicalLinks"],"test/api/callable-signatures.test.mjs","8f4038153f5a198f4868be182c405c4ac39d9661","a default reads earlier parameters and outer names through ordinary links; captures only across an arrow",SINGLE,"Exact earlier-parameter binding/capture false, captured outer parameter through arrow and uncaptured module constant paths with exactly three default reads; no additional inferred links, runtime or native project graph claim."],
  ["API-02.stable-symbols",["facts"],"test/api/symbols.test.mjs","40bc79e0fcd1f51dbfbde9cdce6e419a28df28a4","TypeScript: inserting code above keeps every existing id and moves only paths",SINGLE,"Symbol inventory facts only: exact original symbol IDs, unchanged kinds on insertion, exact moved IR declaration paths and new helper/import/local IDs. No operation-fact inference, lexical-reference binding or UTF16 span claim."],
  ["API-02.opaque-unverified",["lexicalLinks","nativeReprintIr"],"test/bidirectional/core.test.mjs","2af9fdd3cd838f9c687e872f2aebfae991ebb318","a reference into opaque text is bound as opaque, never as external",SINGLE,"An authored opaque destructuring variable statement is retained in checked native roundtrip and both later references are explicitly bound as opaque, not external. Other targets refuse the opaque node; no inferred declaration spans or operation facts claimed."],
].map(([caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis])=>({caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis,evidenceCommit:P0_EVIDENCE_NEXT}));
// Version 6 appends bounded P0 module and API evidence to the exact prior 36
// mappings. The v5 historical/current graph-native-separate repin is unchanged.
const P0_EVIDENCE_MODULE = 'bd9672b33d1e61225b8c4c94ff8612338e51ed93';
const p0Module = [
  ["MOD-01.named-import-alias",["nativeProjectResolution","sourceSpans"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart",COMPILER,"Exact named alias id as ident source range and imported name, matching compiler and virtual declaration with relation exact. Legacy NodeNext comparator defaults; no runtime or native reprint parity claim.",null],
  ["MOD-01.namespace-import",["nativeProjectResolution"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart",COMPILER,"The ordinary namespace import ns names dep.ts in both native and virtual reports; relation module verified. No declaration or member-target span asserted for this namespace, no runtime or reprint claim.",null],
  ["MOD-01.emitted-js-mjs",["nativeProjectResolution","sourceSpans"],"test/api/declaration-resolution.test.mjs","b831da823a7efff910b112a7b29c53fc7ca0fad1","opt-in declaration resolution proves emitted extension mappings while preserving legacy comparator and receipt contract",{...COMPILER,resolution:'NodeNext-declarations',legacyControl:true,packageTypes:['module']},"Explicit opt-in named imports using .js/.mjs (also .cjs) select supplied .d.ts/.d.mts/.d.cts declaration targets with exact matched native ranges and provenance. The .js target's full range is asserted, other entries compare exact native/virtual start and end. Legacy mismatch remains explicit. Ordinary executable .ts/.mts sources and runtime loading are not certified by these declaration-only controls.","single"],
  ["MOD-03.local-export-alias",["parseValidation","structuredIr","nativeReprintIr"],"test/api/named-reexports.test.mjs","51b558cf6c3d6b6342f269d2897b471fbc4d4b29","whole, per-item, aliased and local type exports and named re-exports keep their exact form",SINGLE,"The local type alias export `export { type L as M }` and whole type export are directly asserted as exact local IR items and checked native reprint, including JSON reopening. Item spans asserted elsewhere in that test belong to remote re-exports, so no local alias span or runtime claim.",null],
  ["MOD-03.ambiguity",["nativeProjectResolution"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart",COMPILER,"Distinct x declarations behind two stars are explicitly virtual-ambiguous and unverified in a measured native comparison; neither x nor absent/opaque alternatives receive an invented virtual link. No claim that every ambiguity is resolved or the compiler chooses no declaration.",null],
  ["API-03.contains-native-declaration",["nativeProjectResolution","sourceSpans"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","aliases, re-exports, stars, namespaces and omissions keep native and virtual evidence apart",COMPILER,"Exact native span for the variable declaration `answer = 42` and enclosing Lira statement span `export const answer = 42` independently asserted with relation contains and verified status. No blanket exact-declaration or reprint parity claim.",null],
  ["API-03.missing-decoy-case-ambiguity",["nativeProjectResolution","nativeDiagnostics"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","absent, decoy and declaration-only targets are reported as the compiler resolves them",{...COMPILER,packageTypes:['module','commonjs']},"Missing ESM target produces TS2307 and missing state; .js.ts decoy is native-missing for ESM but native-resolved and virtual-mismatched for CommonJS without an invented link; supplied declaration-only target is a known legacy mismatch. Only absent/decoy/declaration controls, not case-collision or full ambiguity coverage, and no diagnostic reprint parity claim.",null],
  ["API-03.type-value-lanes",["nativeProjectResolution","sourceSpans"],"test/api/declaration-resolution.test.mjs","b831da823a7efff910b112a7b29c53fc7ca0fad1","declaration-only value and type bindings retain native spans but do not enter runtime reachability or cycles",{...COMPILER,resolution:'NodeNext-declarations'},"Measured declaration-only named read/Shape/ReadType bindings verify actual native targets, preserve separate syntactic lanes and meanings, with exact signature span for read and no runtime reachability added; wrong-lane value import of a type produces no link. Declaration-only scope, not same-name type/value conflict or actual package runtime proof.","single"],
  ["API-04.compiler-config-variants",["nativeProjectResolution"],"test/api/native-imports.test.mjs","548591d07557357a53b76d50ba1f37d6568ad827","entry and constrained options pass through without changing the virtual result",{...COMPILER,strict:false,verbatimModuleSyntax:true,lib:['lib.es2022.d.ts']},"Explicit strict:false and verbatimModuleSyntax:true are asserted in the NodeNext compiler report; native diagnostics in the CommonJS-format dependency are present and edge/binding targets remain verified while the virtual result and reachability are separately checked. Compiler option coverage is limited to this authored variant, not diagnostic identity across all modes.",null],
].map(([caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis,literalQuote])=>({caseId,axes,fixture,fixtureBlob,test,compiler,compilerBasis,evidenceCommit:P0_EVIDENCE_MODULE,...(literalQuote?{literalQuote}:{})}));
// Version 7 adds two fixed cache-backed P0 controls. Existing v6 mappings
// and historical/current pin history stay literal and unchanged.
const CACHE_EVIDENCE = '2d4e053aa255b5f4f1aac359e351890ffc56b740';
const CACHE_HELPER_EVIDENCE = 'e57817f9691f7b4cd9eda8b5e00ea549e684c539';
const cacheCommonPins=[
  {path:'tools/ts_receipt_cache.mjs',blob:'3661836bb171905bc38924a87c9eb7bd32af1ca3',evidenceCommit:CACHE_HELPER_EVIDENCE},
  ...[
    ['tools/ts_project_gate.mjs','5e731737c53a01ebc5ccac77959abb1ec9aa5954'],
    ['tools/ts_directive_gate.mjs','8ab266afb01d3770d4643a883f27a2842f1922b4'],
    ['tools/ts_real_closed_gate.mjs','6bbd4bb3dddb663abe6865ff0f3ecc9f50c4da29'],
    ['test/frozen/typescript-closed-real.json','35cd46406cc059bf3c5644ed2dea18e288f251f2'],
  ].map(([path,blob])=>({path,blob,evidenceCommit:CACHE_EVIDENCE})),
];
const cacheFrozenPins=[...cacheCommonPins,{path:'test/frozen/typescript-slices.json',blob:'b4d6807d329d5891db89a0ddf1079d38c9cd6b7d',evidenceCommit:CACHE_EVIDENCE}];
const p0Cache=[
  {caseId:'API-04.frozen-slices',axes:['parseValidation','sourceSpans','nativeReprintIr','nativeDiagnostics'],fixture:'test/api/native-expressions.test.mjs',fixtureBlob:'82f156c9056c5f3877c251729d8e4c0eb335cea9',test:'frozen: the pinned access and type-test roots are modeled with exact spans and every file round-trips strictly',compiler:{...SINGLE,project:{...COMPILER,lib:['lib.es2022.d.ts'],packageTypes:['module','commonjs'],verbatimModuleSyntax:false}},compilerBasis:'Actual six pinned TypeScript files across three upstream slices are read and hash verified, every file strict roundtrips and canonical project diagnostics and virtual graph are equal. Named recovered access/type-test and statement source spans are asserted. Native project comparison is measured, not every link proved; raw AST/diagnostic parity and all opaque descendants are not claimed. Source is never executed; frozen licenses verified separately before actual test by the fixed cache preflight, synthetic package type as authored in manifest.',evidenceCommit:CACHE_EVIDENCE,cacheMode:'frozen-six',ancillaryPins:cacheFrozenPins},
  {caseId:'API-04.closed-real-maps',axes:['parseValidation','sourceSpans','nativeReprintIr','nativeDiagnostics','nativeProjectResolution'],fixture:'test/api/typescript-real-closed.test.mjs',fixtureBlob:'c02566d887ae20be9ed06cf2b88b79b0f1225485',test:'actual exact pinned date-fns closure, compiler spans and strict native/virtual roundtrip',compiler:{...SINGLE,project:{...COMPILER,lib:['lib.es2022.d.ts'],packageType:'module',verbatimModuleSyntax:false}},compilerBasis:'Actual pinned date-fns eight-source transitive relative closure with package metadata/license; strict original/reprint IR and diagnostic/virtual graph parity, native closure both phases with 14 edges and 28 verified bindings, zero diagnostics/omissions, exact matched toDate target evidence and no refused roots. Four files still have opaque descendants, raw AST differences separate. This receipt is date-fns only, not type-fest, entire package, or runtime behavior; third-party source is never executed.',evidenceCommit:CACHE_EVIDENCE,cacheMode:'date-fns-closed',ancillaryPins:cacheCommonPins},
];
const cacheModes=Object.freeze({
  'frozen-six':Object.freeze({envKey:'LIRA_FROZEN_CACHE',sources:6,licenses:3,metadata:0}),
  'date-fns-closed':Object.freeze({envKey:'LIRA_REAL_CLOSED_CACHE',sources:8,licenses:1,metadata:1}),
});
// Version 8 adds exactly one fixed historical-reader receipt; prior 47
// mappings, including cache mode pins and accepted digests, are unchanged.
const HISTORY_EVIDENCE='30a2ae343bb9c645755c197c38c90829b04fdc1c';
const historyMapping={caseId:'API-01.previous-v2-reader',axes:['parseValidation'],fixture:'test/historical/typescript-previous-reader.test.mjs',fixtureBlob:'2a8161f94db2aa612b1fb2c65ddb194cdbe55b3f',test:'fixed previous v2 reader accepts old canonical metadata and refuses new native declarations',compiler:{...SINGLE,historicalReader:'bd9672b33d1e61225b8c4c94ff8612338e51ed93',dependencyMode:'fixed lockfile offline npm ci from five verified disposable tarball copies; scripts disabled'},compilerBasis:'Actual prior reviewed v2 reader, exact Git tree and source/lockfile blobs, independently writes and accepts four old v2 documents including escaped module spelling and labelled optional tuple; current reader accepts those exact documents. Prior reader refuses each separate new native variable-group and nested-function document with invalid-json-ir while current reader accepts exact IR. No universal previous-version compatibility, all-new-op refusal, source span, native project or runtime claim.',evidenceCommit:HISTORY_EVIDENCE,historyMode:'previous-v2-reader',historyHelper:{path:'tools/ts_receipt_history.mjs',blob:'fa9b0f8174da93373435847961784a1f49f737e6',evidenceCommit:'5a4ab42211dad2bb9c4ac32994c2296cf580578c'},historyInputDigest:'b43b205b99328ae89572e14cd1b80fa27b0043aea2beaaa0abd3fc79a60798f9'};
const historyCacheKey='LIRA_HISTORICAL_NPM_CACHE';
// Version 10 appends one bounded native module cycle receipt, without
// changing the previous 48 current mappings, cache or history guards.
const CYCLE_EVIDENCE='c9ecd00d4dfdf4561737c8035ef8d67a064bf534';
const cycleMapping={caseId:'MOD-03.cycles',axes:['nativeProjectResolution','sourceSpans','nativeReprintIr','nativeDiagnostics'],fixture:'test/api/native-module-cycles.test.mjs',fixtureBlob:'1f52c223fc945b4d93618e1df0ea74b356f1fb36',test:'native compiler terminal origins and conservative cycle outcomes match on original and checked reprint maps',compiler:{...COMPILER,packageType:'module',resolutionModes:['legacy','NodeNext-declarations']},compilerBasis:'Actual pinned compiler over authored supplied maps in original and checked reprint phases. Unique star and named mixed cycle terminal function/type declaration spans exactly agree, namespace cycles verify module identity only. Circular aliases, ambiguous recovered compiler choices, duplicate declarations and omitted competing hops keep virtual links absent and diagnostics explicit. Type-only and declaration-only cycles do not establish runtime reach. Exact raw diagnostics and graph/IR parity in these controls, no raw AST, runtime evaluation, general cycle resolution or portable claim.',evidenceCommit:CYCLE_EVIDENCE};
const deepFreeze = value => {if(value && typeof value==='object' && !Object.isFrozen(value)){for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);}return value;};
// Version 5: only this fixture blob was reviewed/re-pinned. Its named
// assertion and compiler mode are unchanged; another test in the same file
// now asserts exact raw module diagnostics. The original mapping above is
// retained as historical evidence, not accepted as a current fixture pin.
// Version 8: these six existing mappings use the same byte-identical named
// assertions and helpers. Only a separate, unrelated remainder control in
// core.test.mjs now asserts native structure instead of stale opacity.
// Version 11 re-pins only API-04.graph-native-separate after the unrelated
// frozen-baseline test asserts exact remaining Immer opacity and both VS Code
// files modeled. The named receipt test and compiler mode are byte-identical.
// Prior current pin ed366791f0d64d1995405fbd67ba5785ce183df0 at
// 5dbd27499d7cb4ae83aa12435bc17261672f872a remains historical evidence.
const CORE_REPIN_IDS=new Set(["FUNC-01.function","CLASS-01.accessor","FUNC-01.getter","FUNC-01.setter","API-02.lexical-target","API-02.opaque-unverified"]);
export const manifest11 = deepFreeze([...originalMappings,...extended,...p0,...p0Next,...p0Module,...p0Cache,historyMapping,cycleMapping].map(m=>m.caseId==='API-04.graph-native-separate'?{...m,fixtureBlob:'799f7c0d7acb71ab851ac04ca385f1ab18b9f902',evidenceCommit:'8a972aaf8b37e17874fd48e4d7f8f5f2fabf5a62'}:CORE_REPIN_IDS.has(m.caseId)?{...m,fixtureBlob:'c7b9a29e9248abf2292dc519c2956eead99f1858',evidenceCommit:'b772acc2fed0a160d4b9cdefa96e8d42e9782675'}:m));
// Version 12 changes only the strengthened real date-fns fixture/current
// evidence commit and the literal bounded compiler basis. The complete v11
// mapping and original fixture/cache evidence remain immutable in manifest11
// and in the reviewed historical Git tree. No old result becomes a new receipt.
const DATE_FNS_COMPUTATION_EVIDENCE='f041c2cc8991cd9dddc0e3b5b56e8bcba92e36b1';
export const manifest12=deepFreeze(manifest11.map(m=>m.caseId==='API-04.closed-real-maps'?{...m,
  fixtureBlob:'0da3f58ae7802babc4e801a1e43f74399a366288',
  evidenceCommit:DATE_FNS_COMPUTATION_EVIDENCE,
  compilerBasis:m.compilerBasis.replace('Four files still have opaque descendants, raw AST differences separate.','Two exact files still have one opaque expression and one opaque type member; five authentic conditional/mapped roots in FPFn and FormatDistanceLocale and their raw AST parity are asserted. Other raw AST differences remain separate.')
}:m));
// Version 13 changes only the measured native construction coverage in the
// date-fns fixture/current origin/basis. The complete historical manifest12
// and older evidence rows remain immutable; no receipt is transferred.
export const manifest13=deepFreeze(manifest12.map(m=>m.caseId==='API-04.closed-real-maps'?{...m,
  fixtureBlob:'170e5c6e6ae1deeb6a936094a5dc431302108e1c',
  evidenceCommit:'00b2312f6eff64606d01e77940918b6a483979f0',
  compilerBasis:m.compilerBasis.replace('Two exact files still have one opaque expression and one opaque type member;','Only src/types.ts still has one opaque PropertySignature; zero opaque expressions; modeled expressions 178 and types 757. Both constructFrom imports retain exact original [1605,2152) and reprint [177,743) native/virtual declaration spans;')
}:m));
// Version 14 strengthens only the exact date-fns native type-property control.
// Manifest13 and earlier records remain immutable.
export const manifest14=deepFreeze(manifest13.map(m=>m.caseId==='API-04.closed-real-maps'?{...m,
  fixtureBlob:'44ecd307f4d73c77b759b2f9b657a4c79d5a572d',
  evidenceCommit:'b25370efc9f3d58d5832a40f3bea292625c558d6',
  compilerBasis:m.compilerBasis.replace('Only src/types.ts still has one opaque PropertySignature; zero opaque expressions; modeled expressions 178 and types 757.','Zero opaque occurrences in the eight pinned date-fns files; modeled expressions 178 and types 771. The computed identifier PropertySignature in src/types.ts has exact native AST parity, original member [598,700), name [598,619), key [599,618), type [621,699), and reprint member [336,438), name [336,357), key [337,356), type [359,437). No inferred key type, runtime binding or general portability is asserted.')
}:m));
// Version 15 renews exactly the measured stale current native-import fixture
// and common cache gate pins after LIRA-274. The exact manifest14 objects
// (including original fixture and ancillary ancestry) remain immutable.
// This is a new execution policy, not a transfer of an earlier receipt.
const DEFAULT_IMPORT_EVIDENCE='ac0aa78dfbcfb86a3515116310722c2e8bfe3297';
const DEFAULT_IMPORT_FIXTURE='11155745cedba65aa4068318a17e824f955c5453';
const DEFAULT_IMPORT_GATE='fb7d0d8aca97296814a4cd83e3bc098d12692c94';
export const manifest15=deepFreeze(manifest14.map(m=>{
  if(m.fixture===FIXTURE&&m.fixtureBlob===BLOB)return {...m,fixtureBlob:DEFAULT_IMPORT_FIXTURE,evidenceCommit:DEFAULT_IMPORT_EVIDENCE};
  if(m.cacheMode)return {...m,ancillaryPins:m.ancillaryPins.map(p=>p.path==='tools/ts_project_gate.mjs'&&p.blob==='5e731737c53a01ebc5ccac77959abb1ec9aa5954'?{...p,blob:DEFAULT_IMPORT_GATE,evidenceCommit:DEFAULT_IMPORT_EVIDENCE}:p)};
  return m;
}));
// Version 16 renews only the two actually stale cache-gate observations
// after LIRA-276. All previous fixture and mapping evidence remains exact.
const MIXED_DEFAULT_IMPORT_EVIDENCE='95825c795344115d104e7d2f787524ef938101d3';
const MIXED_DEFAULT_IMPORT_GATE='f6ca7ab80e9e1f3b6ae2ffb3d835b6adb90f7c6a';
export const manifest16=deepFreeze(manifest15.map(m=>
  ['API-04.frozen-slices','API-04.closed-real-maps'].includes(m.caseId)?
    {...m,ancillaryPins:m.ancillaryPins.map(p=>p.path==='tools/ts_project_gate.mjs'&&p.blob===DEFAULT_IMPORT_GATE&&p.evidenceCommit===DEFAULT_IMPORT_EVIDENCE?
      {...p,blob:MIXED_DEFAULT_IMPORT_GATE,evidenceCommit:MIXED_DEFAULT_IMPORT_EVIDENCE}:p)}:m
));
// Version 17 renews only the five measured stale generic-class fixture
// references. Their named assertions, prior mappings and receipts are unchanged.
const GENERIC_HERITAGE_EVIDENCE='b5a09f13a1fcd0bc454bd2cc8f72989e423d1e78';
const GENERIC_HERITAGE_FIXTURE='74ef494bbf5851288ce99f00d4e5a11b1a8364e2';
export const manifest17=deepFreeze(manifest16.map(m=>
  m.fixture==='test/api/generic-classes.test.mjs'&&m.fixtureBlob==='e2dccb4d1f0e41a7d2f5a27eed0a3efadaefbe0a'&&
    ['CLASS-01.static-field','CLASS-01.constructor','FUNC-01.method','CLASS-01.instance-field','CLASS-01.method'].includes(m.caseId)?
    {...m,fixtureBlob:GENERIC_HERITAGE_FIXTURE,evidenceCommit:GENERIC_HERITAGE_EVIDENCE}:m
));
// Version 18 renews the conversion fixture and real-closed gate after the
// public api tree moved to .mts. Manifest17 and earlier records stay exact.
const API_TREE_EVIDENCE='3915ac7a6086117ea345a023da8b8868a8766156';
const API_TREE_FIXTURE='4812d8773b96d996a453ec31dd92582a0059e3e3';
const API_TREE_GATE='fe32a296acd061516ed3f775652435fe8c60828c';
export const manifest=deepFreeze(manifest17.map(m=>{
  if(m.caseId==='API-01.malformed-json')return {...m,fixtureBlob:API_TREE_FIXTURE,evidenceCommit:API_TREE_EVIDENCE};
  if(m.cacheMode)return {...m,ancillaryPins:m.ancillaryPins.map(p=>p.path==='tools/ts_real_closed_gate.mjs'?{...p,blob:API_TREE_GATE,evidenceCommit:API_TREE_EVIDENCE}:p)};
  return m;
}));
const digest = value=>createHash('sha256').update(value).digest('hex');
const escapeRegex = s=>s.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&');
const normalize = x=>x.replace(/\r\n/g,'\n');
const platformEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|HOMEDRIVE|HOMEPATH|LANG|LC_ALL|LC_CTYPE|TZ)$/i.test(key)));
function git(root,args) {
  // Do not let inherited GIT_DIR, GIT_WORK_TREE, alternate indexes or
  // replace refs redirect the fixed preflight to another history.
  const env={...platformEnv(),GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1'};
  const r=spawnSync('git',args,{cwd:root,env,encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024,timeout:30000});
  if(r.status!==0||r.error||r.signal||(r.stderr??'').trim()) throw Error(`Git read failed: ${args[0]}`);
  return r.stdout;
}
function inside(root,path){const rel=relative(realpathSync(root),realpathSync(path));return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);}
function assertClean(root,expected,facts) {
  if(!historicalSha(expected)) throw Error('Expected exact 40-character commit SHA');
  if(facts)facts.assertUnchanged(); // Exact snapshot binds this fresh HEAD and graft check.
  else if(git(root,['rev-parse','HEAD']).trim()!==expected) throw Error('HEAD does not match expected commit');
  if(git(root,['status','--porcelain=v1','--untracked-files=all']).trim()) throw Error('Working tree is not clean');
  if(git(root,['ls-files','-v']).split(/\r?\n/).some(line=>/^[a-zS] /.test(line))) throw Error('Hidden assume-unchanged or skip-worktree index entries');
}
export function selectMapping(caseId) {
  const m=manifest.find(m=>m.caseId===caseId);
  if(!m) throw Error('Case not in reviewed allowlist');
  return m;
}
// Resolve the complete selection before any process starts. Manifest order is
// canonical regardless of the caller's order. No user-defined path/filter is
// interpreted and no result is emitted for an invalid or partial batch.
export function selectBatch(caseIds) {
  if(!Array.isArray(caseIds)||!caseIds.length||caseIds.length>manifest.length) throw Error('Expected a nonempty bounded batch of case IDs');
  if(caseIds.some(id=>typeof id!=='string')) throw Error('Batch requires literal case IDs');
  if(new Set(caseIds).size!==caseIds.length) throw Error('Duplicate case IDs in batch');
  const selected=new Set(caseIds.map(selectMapping));
  return Object.freeze(manifest.filter(m=>selected.has(m)));
}
// Read immutable facts once, only for the fixed selected manifest objects. No
// mutable fixture, compiler, cache, index or execution result enters this map.
function receiptFacts(root,commit,selected){
  const ids=new Set([commit]),paths=[];
  const add=(commit,path)=>{ids.add(commit);paths.push({commit,path});};
  for(const m of selected){
    if(!manifest.includes(m))throw Error('Mapping is not the fixed allowlisted object');
    add(commit,m.fixture);if(m.evidenceCommit)add(m.evidenceCommit,m.fixture);
    for(const p of [...(m.ancillaryPins??[]),...(m.historyHelper?[m.historyHelper]:[])]){add(commit,p.path);add(p.evidenceCommit,p.path);}
  }
  return readHistoricalFacts(root,ids,paths,{expectedHead:commit});
}
function noGrafts(root){
  const p=git(root,['rev-parse','--path-format=absolute','--git-path','info/grafts']).trim();
  if(!isAbsolute(p))throw Error('Invalid historical graft path');
  try{lstatSync(p);}catch(e){if(e.code==='ENOENT')return;throw Error('Historical graft path unavailable');}
  throw Error('Historical graft file present');
}
function requireAncestor(root,ancestor,commit,facts,message){
  if(facts){if(!facts.exists(ancestor))throw Error(message);return;}
  try{git(root,['merge-base','--is-ancestor',ancestor,commit]);}catch{throw Error(message);}
}
function pinnedObject(root,commit,path,blob,facts,message){
  if(facts){const data=facts.file(commit,path);if(!data||data.oid!==blob)throw Error(message);return data.content;}
  if(git(root,['rev-parse',commit+':'+path]).trim()!==blob)throw Error(message);
  return null; // Legacy standalone assertion reads the body only if needed.
}
function physicalPin(root,path,blob,historical,facts,message){
  const leaf=resolve(root,path);
  if(facts){
    // Executed receipts require literal committed bytes, not just Git's clean
    // normalized view. Reject symlink/junction redirection even inside root.
    const base=resolve(root);for(let at=leaf;at!==base;at=dirname(at)){
      const st=lstatSync(at);if(st.isSymbolicLink()||(at===leaf?!st.isFile()||st.size!==Buffer.byteLength(historical)||st.size>4*1024*1024:!st.isDirectory())||at===dirname(at))throw Error(message);
    }
    const bytes=readFileSync(leaf),oid=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(oid!==blob||bytes.toString('utf8')!==historical)throw Error(message);
  }else if(normalize(readFileSync(leaf,'utf8'))!==normalize(historical))throw Error(message);
}
export function assertFixture(root,commit,m) {return assertFixtureWithFacts(root,commit,m);}
function assertFixtureWithFacts(root,commit,m,facts) {
  if(!manifest.includes(m)) throw Error('Mapping is not the fixed allowlisted object');
  if(!historicalSha(commit)) throw Error('Expected exact 40-character commit SHA');
  if(!inside(root,resolve(root,m.fixture))) throw Error('Fixture outside repository');
  if(!facts)noGrafts(root);
  if(m.evidenceCommit!==undefined){
    if(!historicalSha(m.evidenceCommit)) throw Error('Invalid fixed evidence commit');
    requireAncestor(root,m.evidenceCommit,commit,facts,'Fixed evidence commit is not an ancestor of the execution commit');
    pinnedObject(root,m.evidenceCommit,m.fixture,m.fixtureBlob,facts,'Fixed source evidence pin mismatch');
  }
  const content=pinnedObject(root,commit,m.fixture,m.fixtureBlob,facts,'Stale fixture blob: update/review manifest');
  const historical=facts?content:git(root,['show',commit+':'+m.fixture]);
  physicalPin(root,m.fixture,m.fixtureBlob,historical,facts,'Fixture content differs from committed blob');
  // Only a fixed manifest object may request the second literal spelling.
  // Existing double-quote matching is unchanged; single quote names are
  // simple, exact, top-level declarations, with no escape interpretation.
  if(m.cacheMode==='date-fns-closed'){
    // Exact guarded fixture declaration only for this fixed real-cache case.
    if(m.literalQuote!==undefined||/['\\\r\n]/.test(m.test))throw Error('Unsupported fixed cache test declaration');
    if(!historical.split(/\r?\n/).some(line=>line.startsWith("if(process.env.LIRA_REAL_CLOSED_CACHE)test('"+m.test+"',")))throw Error('Exact guarded cache test declaration absent');
  } else if(m.literalQuote===undefined){
    if(!historical.includes('test('+JSON.stringify(m.test)+',')) throw Error('Exact test declaration absent');
  } else {
    if(m.literalQuote!=='single'||/['\\\r\n]/.test(m.test)) throw Error('Unsupported fixed test declaration quote');
    if(!historical.split(/\r?\n/).some(line=>line.startsWith("test('"+m.test+"',"))) throw Error('Exact test declaration absent');
  }
}
function assertCompiler(root,m) {
  const pkg=resolve(root,'node_modules/typescript/package.json');
  if(!inside(root,pkg)) throw Error('TypeScript dependency outside repository');
  const installed=JSON.parse(readFileSync(pkg,'utf8')).version;
  if(installed!==m.compiler.typescript) throw Error('TypeScript version differs from reviewed compiler mode');
  return installed;
}
// Deliberately strict TAP interpretation: one named top-level result, positive
// count, no skips/todos/failures/cancellation. A successful wrapper with zero
// name matches is NOT the requested test. Never infer execution from exit alone.
export function parseRun(result,name) {
  const output=normalize(result.stdout??'');
  if(result.status!==0 || result.error || result.signal || (result.stderr??'').trim()) throw Error('Test process failed or emitted unexpected stderr');
  const lines=output.split('\n');
  const subtests=lines.filter(x=>x.startsWith('# Subtest: '));
  const outcomes=lines.filter(x=>/^(?:not )?ok \d+ - /.test(x));
  const expected='ok 1 - '+name;
  if(subtests.length!==1 || subtests[0]!=='# Subtest: '+name || outcomes.length!==1 || outcomes[0]!==expected || lines.filter(x=>x==='1..1').length!==1) throw Error('Expected exactly one matching, non-skipped test result');
  const counts={};
  for(const key of ['tests','pass','fail','cancelled','skipped','todo']) {
    const found=lines.filter(x=>x.startsWith('# '+key+' '));
    if(found.length!==1 || !/^\d+$/.test(found[0].slice(key.length+3))) throw Error('Missing/ambiguous TAP counts');
    counts[key]=Number(found[0].slice(key.length+3));
  }
  if(counts.tests!==1||counts.pass!==1||counts.fail||counts.cancelled||counts.skipped||counts.todo) throw Error('Unexpected counts or skipped test');
  // Timing lines are nondeterministic. Hash the otherwise literal TAP output,
  // not fabricated assertions; the digest is not a signature or review receipt.
  const canonical=lines.filter(x=>!/^\s*(?:# )?duration_ms[: ]/.test(x)).join('\n');
  return {counts,outputDigest:digest(canonical),digestAlgorithm:'sha256 of normalized TAP excluding durations'};
}
// Every fixed cache gate, manifest and preflight helper is pinned at its
// reviewed source ancestor and current execution commit before any test.
// The helper itself has a separate ancestor so no self-hash is fabricated.
export function assertCacheAncillary(root,commit,m) {return assertCacheAncillaryWithFacts(root,commit,m);}
function assertCacheAncillaryWithFacts(root,commit,m,facts) {
  if(!manifest.includes(m)) throw Error('Mapping is not the fixed allowlisted object');
  if(m.cacheMode===undefined) return null;
  if(!Object.hasOwn(cacheModes,m.cacheMode)||!historicalSha(commit)) throw Error('Unsupported fixed cache mode or commit');
  if(!facts)noGrafts(root);
  for(const p of m.ancillaryPins){
    if(!/^tools\/[\w.-]+\.mjs$|^test\/frozen\/[\w.-]+\.json$/.test(p.path)||!historicalSha(p.blob)||!historicalSha(p.evidenceCommit)||!inside(root,resolve(root,p.path))) throw Error('Invalid fixed cache ancillary pin');
    requireAncestor(root,p.evidenceCommit,commit,facts,'Cache ancillary evidence commit is not an ancestor');
    pinnedObject(root,p.evidenceCommit,p.path,p.blob,facts,'Stale cache ancillary pin: '+p.path);
    const content=pinnedObject(root,commit,p.path,p.blob,facts,'Stale cache ancillary pin: '+p.path);
    physicalPin(root,p.path,p.blob,facts?content:git(root,['show',commit+':'+p.path]),facts,'Cache ancillary content differs from committed blob: '+p.path);
  }
  return cacheModes[m.cacheMode];
}
function checkedCacheOutput(stdout,m,spec) {
  let value;try{value=JSON.parse(stdout);}catch{throw Error('Malformed fixed cache preflight output');}
  const keys=(o,expected)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===expected.sort().join(',');
  if(!keys(value,['mode','envKey','entries','inputDigest','digestAlgorithm'])||value.mode!==m.cacheMode||value.envKey!==spec.envKey||!Array.isArray(value.entries)||value.digestAlgorithm!=='sha256 of JSON pinned byte observations in manifest order') throw Error('Malformed fixed cache preflight output');
  const seen=new Set(),counts={source:0,license:0,metadata:0},hex64=/^[a-f0-9]{64}$/;
  for(const entry of value.entries){
    if(!keys(entry,['path','role','bytes','gitBlob','sha256'])||typeof entry.path!=='string'||!/^([\w.-]+\/)*[\w.-]+$/.test(entry.path)||entry.path.split('/').some(s=>s==='.'||s==='..')||seen.has(entry.path.toLowerCase())||!Object.hasOwn(counts,entry.role)||!Number.isSafeInteger(entry.bytes)||entry.bytes<=0||!historicalSha(entry.gitBlob)||!hex64.test(entry.sha256))throw Error('Malformed fixed cache byte observation');
    seen.add(entry.path.toLowerCase());counts[entry.role]++;
  }
  if(counts.source!==spec.sources||counts.license!==spec.licenses||counts.metadata!==spec.metadata||value.inputDigest!==digest(JSON.stringify(value.entries)))throw Error('Fixed cache observation counts/digest differ');
  return value;
}
function prepareCache(root,commit,m,facts) {
  const spec=assertCacheAncillaryWithFacts(root,commit,m,facts);
  if(!spec)return null;
  const given=process.env[spec.envKey];
  if(!given)throw Error('Required cache environment is absent: '+spec.envKey);
  const env={[spec.envKey]:given};
  const r=spawnSync(process.execPath,['tools/ts_receipt_cache.mjs',m.cacheMode],{cwd:root,env:{...platformEnv(),...env,NO_COLOR:'1'},encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});
  // No machine-specific absolute path from a child error enters a receipt.
  if(r.status!==0||r.error||r.signal||(r.stderr??'').trim())throw Error('Fixed cache preflight failed: '+m.cacheMode);
  return {env,evidence:checkedCacheOutput(r.stdout,m,spec)};
}
export function assertHistoryAncillary(root,commit,m) {return assertHistoryAncillaryWithFacts(root,commit,m);}
function assertHistoryAncillaryWithFacts(root,commit,m,facts) {
  if(!manifest.includes(m))throw Error('Mapping is not the fixed allowlisted object');
  if(m.historyMode===undefined)return null;
  if(m.historyMode!=='previous-v2-reader'||!historicalSha(commit))throw Error('Unsupported fixed historical mode or commit');
  const p=m.historyHelper;
  if(p.path!=='tools/ts_receipt_history.mjs'||!historicalSha(p.blob)||!historicalSha(p.evidenceCommit)||!inside(root,resolve(root,p.path)))throw Error('Invalid fixed historical helper pin');
  if(!facts)noGrafts(root);
  requireAncestor(root,p.evidenceCommit,commit,facts,'Historical helper evidence commit is not an ancestor');
  pinnedObject(root,p.evidenceCommit,p.path,p.blob,facts,'Stale historical helper pin');
  const content=pinnedObject(root,commit,p.path,p.blob,facts,'Stale historical helper pin');
  physicalPin(root,p.path,p.blob,facts?content:git(root,['show',commit+':'+p.path]),facts,'Historical helper content differs from committed blob');
  return p;
}
function prepareHistory(root,commit,m,facts){
  const helper=assertHistoryAncillaryWithFacts(root,commit,m,facts);if(!helper)return null;
  const given=process.env[historyCacheKey];if(!given)throw Error('Required historical cache environment absent: '+historyCacheKey);
  const env={[historyCacheKey]:given};
  const r=spawnSync(process.execPath,[helper.path],{cwd:root,env:{...platformEnv(),...env,NO_COLOR:'1'},encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  if(r.status!==0||r.error||r.signal||(r.stderr??'').trim())throw Error('Fixed historical reader preflight failed');
  let value;try{value=JSON.parse(r.stdout);}catch{throw Error('Malformed fixed historical preflight output');}
  // Entire canonical observation (historical tree, all 20 exact blobs and
  // lengths, lockfile dependency versions/integrities/verified tarball byte counts) is fixed and reviewed.
  if(digest(JSON.stringify(value))!==m.historyInputDigest)throw Error('Fixed historical reader observations differ');
  return {env,evidence:value};
}
export function receipt(expected,caseId,{root=ROOT}={}) {
  const m=selectMapping(caseId);assertClean(root,expected);
  const facts=receiptFacts(root,expected,[m]);
  return executeReceipt(root,expected,m,facts);
}
function executeReceipt(root,expected,m,facts){
  assertClean(root,expected,facts);assertFixtureWithFacts(root,expected,m,facts);
  const installed=assertCompiler(root,m);
  const cache=prepareCache(root,expected,m,facts);
  const history=prepareHistory(root,expected,m,facts);
  const argv=['--test','--test-reporter=tap','--test-name-pattern','^'+escapeRegex(m.test)+'$',m.fixture];
  // Only platform essentials reach the named test. No inherited NODE_* loader,
  // test selector, coverage/cache path or caller-supplied --env option. PATH
  // and temp/home locations are from the trusted local operating environment;
  // this is not an untrusted-code sandbox or a signature.
  const env={...platformEnv(),...(cache?.env??{}),...(history?.env??{}),NO_COLOR:'1'};
  const result=spawnSync(process.execPath,argv,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  const measured=parseRun(result,m.test);
  assertClean(root,expected,facts);assertFixtureWithFacts(root,expected,m,facts);assertCompiler(root,m);
  if(cache){const after=prepareCache(root,expected,m,facts);if(JSON.stringify(after)!==JSON.stringify(cache))throw Error('Fixed cache evidence changed during test');}
  if(history){const after=prepareHistory(root,expected,m,facts);if(JSON.stringify(after)!==JSON.stringify(history))throw Error('Fixed historical evidence changed during test');}
  return {receiptVersion:1,manifestVersion:VERSION,kind:'local_test_execution',commit:expected,caseId:m.caseId,axes:m.axes,fixture:m.fixture,fixtureBlob:m.fixtureBlob,...(m.evidenceCommit?{evidenceCommit:m.evidenceCommit}:{}),test:m.test,...(m.literalQuote?{literalQuote:m.literalQuote}:{}),compiler:m.compiler,compilerBasis:m.compilerBasis,...(cache?{cacheMode:m.cacheMode,ancillaryPins:m.ancillaryPins,cacheEvidence:cache.evidence}:{}),...(history?{historyMode:m.historyMode,historyHelper:m.historyHelper,historyInputDigest:m.historyInputDigest,historyEvidence:history.evidence}:{}),installedTypescript:installed,node:process.version,argv,exit:0,...measured,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Execution only; not a signature, semantic attestation, approved profile exclusion or release gate. Only this allowlisted authored test ran; trusted local Node and dependencies are prerequisites, not sandbox or cryptographic attestations.'};
}
export function receiptBatch(expected,caseIds,{root=ROOT}={}) {
  const selected=selectBatch(caseIds);
  assertClean(root,expected);
  const facts=receiptFacts(root,expected,selected);
  // Validate every exact pin and compiler up front, before any named test.
  for(const m of selected){assertFixtureWithFacts(root,expected,m,facts);assertCompiler(root,m);prepareCache(root,expected,m,facts);prepareHistory(root,expected,m,facts);}
  const receipts=selected.map(m=>executeReceipt(root,expected,m,facts));
  assertClean(root,expected,facts);
  return {batchVersion:1,manifestVersion:VERSION,kind:'local_test_execution_batch',commit:expected,caseIds:selected.map(m=>m.caseId),receipts,independentReview:null,caseEvidenceReady:false,releaseReady:null,limitations:'Execution only. Each receipt is the same individual fixed-allowlist result; this is not semantic attestation, a signature or a release gate.'};
}
export function main(args=process.argv.slice(2),{root=ROOT,out=console.log,err=console.error}={}) {
  if(args.length===1&&args[0]==='list'){out(JSON.stringify({manifestVersion:VERSION,mappings:manifest},null,2));return 0;}
  const one=args.length===3&&args[0]==='run', batch=args.length>=3&&args[0]==='run-batch';
  if(!one&&!batch){err('Usage: node tools/ts_feature_receipts.mjs list | run <exact HEAD SHA> <allowlisted case ID> | run-batch <exact HEAD SHA> <allowlisted case IDs...>');return 2;}
  try {out(JSON.stringify(one?receipt(args[1],args[2],{root}):receiptBatch(args[1],args.slice(2),{root}),null,2));return 0;} catch(e){err(e.message);return 1;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.exitCode=main();


