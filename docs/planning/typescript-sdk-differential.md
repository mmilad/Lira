# TypeScript registered lifecycle differential crosswalk (LIRA-189)

This test-only tranche checks route parity, not language completeness or independently attested feature-matrix axes. The existing 298-case catalog is unchanged. Every mapped ID refers to a bounded example of that semantic case; a single example is not all variants or runtime semantics of a case. In particular variable and binding examples may include deliberate opaque roots, and compiler-preserved opaque output is not structured coverage.

## Reproducible exact comparison

The authored crosswalk is `test/fixtures/lira-189-matrix-cases.mjs`. Its complete-result and project graph digests were captured from the pre-lifecycle exact published baseline `c1a4ac517a4e686d26d982b3ea5bf128a18d2037` using TypeScript 5.9.3. Reproduce in a separate checked-out or archived old tree with the same locked parser dependencies; from the current test checkout:

~~~sh
node --input-type=module -e 'import {collectMatrix,receipts} from "./test/helpers/lira-189-matrix.mjs"; const r=await collectMatrix("/absolute/path/to/exact-old-tree"); console.log(JSON.stringify({baseline:"c1a4ac517a4e686d26d982b3ea5bf128a18d2037",...receipts(r)},null,2))'
node --test test/api/plugin-lifecycle-matrix.test.mjs
~~~

Normal execution does not regenerate the baseline. Fixture and input identities are included. Whole scoped/legacy/mixed/JSON Results and whole generated-graph reports are compared with the frozen digest records. Independent expectations include emitted AST syntax, selected structured and opaque IR keywords, exact callback parameter shape, UTF-16 source-map range relationships, exact inner/outer and receiver lexical links, stable symbol IDs through an insertion, and actual forward events with literal/computed arguments excluded. Only the closed, self-authored per-iteration let control is executed; its original and registered output must independently return [1,2,3,7], with distinct captured declarator paths. No third-party source is executed.

Explicit project-map tests preserve caller-selected paths (including .mts and declarations), pass registered generated code to the actual compiler-backed comparison and existing resolver, and check independently authored positive/missing/ambiguous/type-only/cyclic/namespace/extensionless cases plus declared package targets, unique ambient actual member spans, containment of native declaration spans and configured compiler diagnostic behavior. Source and generated maps must agree on graph and diagnostic semantic identities, not pretend changed formatting has identical byte offsets. Package metadata is passed unchanged and not sent to module-only writers. Physical outside-map decoy is a separate dynamic current scoped-vs-legacy and filesystem-touch test; no frozen digest of a random temp path is claimed. No new project SDK is introduced.

Three cache-dependent case references run only with the designated caches. `test/helpers/lira-189-matrix-pinned.mjs` verifies actual frozen six, closed date-fns eight and type-fest four source bytes through the existing pinned loaders, then compares full registered-generated project graphs and per-file Results with exact pre-change digests in `lira-189-matrix-pinned-baseline.json`. To reproduce, invoke `collectPinned(oldRoot,{frozen, "date-fns":dateFns, "type-fest":typeFest})` with the exact source-only cache paths and pass to `pinnedReceipts`. No source bytes are committed. Independent expected date-fns graph has 14 verified edges, 28 verified bindings, zero diagnostics/omissions, exact toDate export span; type-fest has three verified declarations. Frozen slices deliberately retain unavailable dependencies. Prior v2 codec test uses existing fixed historical Git object and offline tarballs via `runHistoricalReader`, then feeds the actual old generated JSON into the registered host and ensures the old reader refuses a newer nested-function shape while current host accepts it. The separate historical gate remains unchanged. Ordinary offline suite does not claim cache-dependent execution; exact hosted gate supplies all required caches.

## Bounded inventory for this tranche

40 authored TypeScript source fixtures, 11 generated explicit project maps, and 7 versioned/invalid JSON fixtures plus three conditional case references and one physical-decoy control reference 186/298 case seeds across 36 families. 148/148 cases with previously declared evidence receive a route sample here. These are sample counts, not support/readiness percentages. No matrix evidence row is updated by this work.

Every currently declared case ID has a bounded crosswalk reference. This does not certify every variant, axis, or case readiness.

All remaining unsampled inventory case IDs are listed by semantic family below. Re-run the crosswalk test to emit current unsampled IDs if the catalog grows. These omissions are intentional; future native-language implementation and readiness evidence are still separate.

| Semantic family | Referenced / inventory | Unsampled case suffixes |
| --- | ---: | --- |
| LEX-01 | 6/9 | `identifier-escape`, `numeric-separators`, `hex-negative-zero` |
| LEX-02 | 0/5 | `bigint`, `regex`, `undefined`, `nan-infinity`, `number-precision` |
| LEX-03 | 2/5 | `shebang`, `ts-directives`, `triple-slash` |
| MOD-01 | 3/3 | — |
| MOD-02 | 3/6 | `default-type-import`, `mixed-default-import`, `string-import-name` |
| MOD-03 | 6/6 | — |
| MOD-04 | 0/6 | `runtime-default-import`, `runtime-default-export`, `export-assignment`, `import-equals`, `side-effect-import`, `import-attributes` |
| MOD-05 | 0/5 | `dynamic-import`, `import-type-expression`, `import-meta`, `require`, `top-level-await` |
| MOD-06 | 5/5 | — |
| MOD-07 | 0/7 | `paths-baseurl`, `bundler`, `node16`, `cjs-variants`, `types-discovery`, `project-references`, `module-augmentation` |
| BIND-01 | 8/8 | — |
| BIND-02 | 9/9 | — |
| BIND-03 | 1/5 | `destructuring-assignment`, `catch-pattern`, `for-init-pattern`, `var-global` |
| FUNC-01 | 8/8 | — |
| FUNC-02 | 1/6 | `optional-parameter`, `default-parameter`, `rest-parameter`, `typed-this`, `signature-no-body` |
| FUNC-03 | 6/7 | `lexical-this` |
| FUNC-04 | 0/6 | `generic-function`, `generic-method`, `constraint`, `default-type-param`, `instantiation-expression`, `variance-const-modifiers` |
| FUNC-05 | 3/5 | `async-iterable`, `async-generator` |
| FUNC-06 | 4/5 | `generator-method` |
| CLASS-01 | 7/7 | — |
| CLASS-02 | 4/7 | `generic-heritage`, `generic-interface-heritage`, `mixin` |
| CLASS-03 | 0/6 | `member-overload`, `abstract-declare-member`, `definite-assignment`, `auto-accessor`, `class-expression`, `private-field` |
| CLASS-04 | 0/4 | `legacy-decorator`, `modern-decorator`, `metadata`, `static-block-initialization` |
| TYPE-01 | 9/12 | `readonly-array`, `named-type`, `type-grouping` |
| TYPE-02 | 6/6 | — |
| TYPE-03 | 4/4 | — |
| TYPE-04 | 7/7 | — |
| TYPE-05 | 4/7 | `predicate`, `assertion`, `callback-predicate` |
| TYPE-06 | 5/8 | `type-query`, `key-remap`, `template-literal-type` |
| TYPE-07 | 5/7 | `variance`, `const-type-param` |
| EXPR-01 | 8/8 | — |
| EXPR-02 | 8/11 | `nullish-vs-falsy`, `generic-private-super-non-null-fallback`, `standalone-optional-call` |
| EXPR-03 | 2/4 | `typeof-precedence`, `instanceof-precedence-shadowing` |
| EXPR-04 | 7/7 | — |
| EXPR-05 | 7/10 | `logical-assignment`, `void`, `comma` |
| EXPR-06 | 0/4 | `tagged-template`, `new-target`, `super-property`, `private-name` |
| STMT-01 | 7/9 | `throw-error`, `block` |
| STMT-02 | 5/6 | `for-of-plain-const` |
| STMT-03 | 1/5 | `for-in`, `for-await`, `switch-fallthrough`, `labels` |
| STMT-04 | 0/5 | `try-catch-finally`, `catch-binding`, `abrupt-completion`, `debugger`, `empty-statement` |
| STMT-05 | 0/3 | `using`, `await-using`, `disposal-stack` |
| DECL-01 | 1/6 | `enum`, `const-enum`, `ambient-module`, `augmentation`, `global-declaration` |
| JSX-01 | 0/5 | `tsx`, `jsx-element`, `fragment`, `jsx-spread`, `jsx-runtime` |
| API-01 | 5/5 | — |
| API-02 | 6/6 | — |
| API-03 | 8/8 | — |
| API-04 | 5/5 | — |

**LIRA-197 bounded measurement successor:** the original 48-row corpus and five-group pinned receipts remain byte-identical at historical develop `2a97ee76a980f8b6e6be62a3a84d401741bef923` (blobs `109b23af7210bc364c8f08c8d2c46b251a5346ad` and `76d654506a9e2b8e4b644daf9f02a9f6bcf516f8`). Current tests compare `lira-189-corpus-lira197.json` and `lira-189-matrix-pinned-lira197.json` against actual registered output. Only two VS Code arrays.ts/arraysFind.ts Result digest arrays and the corresponding group graph/Result digests change; source SHA256, group inputs, 46 other rows and four other groups are exact. The pinned fixture's baseline field still identifies the original LIRA-189 inventory; it does not claim the new output digest existed before LIRA-197. All semantic and diagnostic/graph checks remain in force. The new test pins all six raw predecessor/successor files and rejects unrelated scope change. No coverage or attestation expansion.
