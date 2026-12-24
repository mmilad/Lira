# LIRA-167 historical acceptance reconciliation

Baseline: published develop `ce984694a82eba9ff3ef78917f9229e4e653f911` (PR 74). This is a metadata/documentation audit, not a feature readiness assessment. Historical outcomes are records of then-current scope; a done flag or checked historical acceptance does not prove a current variant, a fresh execution, an external attestation or release readiness.

## Repairs

- Plantool 0.1.3 reported two errors (LIRA-77 malformed string assignee and LIRA-92 `medium` priority), four warnings (LIRA-43–46 missing `completedAt`) and one blueprint warning (LIRA-80 missing repro). LIRA-77 historical `Claude` string has no lease expiry; cleared it via the official revision-checked `tickets.update` API, preserving milestone status/acceptances and the old handoff. No new assignee or shared lease/release was created. LIRA-92 legacy medium mapped to the supported middle priority `normal` via CLI; outcome/status/completion stay intact.
- `plantool roadmap backfill-completion --dry-run --format json` then the official non-dry-run migration changed exactly four records, with `completedAtSource: updatedAt`: LIRA-43 `2026-12-18T01:27:17.599Z`, 44 `2026-12-18T01:27:17.601Z`, 45 `2026-12-18T01:27:47.355Z`, 46 `2026-12-18T01:27:17.603Z`. These are documented historical `updatedAt` proxies, not invented completion times.
- LIRA-80 repro is sourced from [D069](decision-log.md#d069---list-and-string-positions-are-non-negative-integers-lira-80) and [`index-contract.test.mjs`](../../test/api/index-contract.test.mjs), and distinguishes historical divergence from subsequent Python fix, then [D084/LIRA-81](decision-log.md#d084---positions-are-checked-in-typescript-too-lira-81) Lira-authored TypeScript `_lira_at`/`_lira_put`/`_lira_char` RangeError guards ([positions tests](../../test/api/positions.test.mjs)). Native TypeScript input intentionally retains JS indexing. It remains open pending criterion-specific recheck; no acceptance or broad cross-target parity claim changed. LIRA-99 now records LIRA-120 historically completed at exact reviewed 619b9e5501720ac57df89b51b35b82c8258b5cac; readiness remains open.
- Matrix introduction labels six cases as historical and links current evaluator, and strict gate guide links tracked receipt policy rather than an obsolete manifest number.
- LIRA-153 (six criteria) and LIRA-154 (five criteria) reconciled via individual CLI checks after exact review/closure ancestry and focused testing: catalog 5c1fb4f68314df1aa8c4fa33a0588fd1a908b8fa, mechanical extraction ee32b0752e120ee630e9d7dd02116ef07b032b1e, ownership 26d98721285bcf3e366f0214fbaf7d1dfa1343ed, combined tested 7132dae41b17b19954cbc62f58d3573736857e72, closure 5693389c9c4c8d5fbf9519ce1eabf1ed55ad0c83, published PR64 merge 3ee5cf7dec59fd58b526d01dfd64392f050f98ca. Verified five extraction blobs unchanged between reviewed and tested candidates, profile unchanged between catalog and ownership successor, and only six plan files differ between tested and merge trees. Recorded historical 944 tests and named full gates plus current 6/6 focused tests (`language-feature-inventory.test.mjs`, `source-trivia-refactor.test.mjs`) and inventory lint 47/298/44, matrix lint 47/298/148 declared. No complete variant or new reviewer identity inferred.

## Remaining unchecked historical acceptance

20 done tickets remain with unchecked acceptance (72 criteria). The following is an explicit deferred reconciliation queue, not a claim that the implementations failed. These statuses and flags remain unchanged. Exact recorded outcome commits are ancestry-checked where available; they are pointers for a future criterion-level evidence inspection, not proof by themselves.

### LIRA-4: Offer one typed API and CLI for other projects
Recorded outcome commits: none recorded in outcome. Historical outcome cites counts but no exact reviewed code SHA or per-criterion acceptance evidence; recover the original reviewed candidate before marking.

- [ ] 1. An external TypeScript project can convert Lira to TS and Python and handle diagnostics
- [ ] 2. The CLI returns code on stdout and diagnostics on stderr
- [ ] 3. The playground and API agree

### LIRA-93: Preserve unannotated Python callables for read-only analysis
Recorded outcome commits: `fe1152d05c3c849fd2b692bbcb5ac287bca1154e` (ancestor) Python scope is deliberately deferred. Exact PR21 merge and installed checks are recorded, but the per-signature/refusal acceptance mapping was not rechecked here.

- [ ] 1. Unannotated and partially annotated signatures preserve native output
- [ ] 2. Lira and TypeScript conversion remain refused
- [ ] 3. Installed package and regression tests pass

### LIRA-94: Preserve callable evidence around Python comments and tuple returns
Recorded outcome commits: `2ebdcbf3347b09383813df2092a1056b993c122c` (ancestor) Python scope is deliberately deferred. PR22 and callable evidence are recorded, but comment/tuple and portable-refusal criteria were not individually rechecked.

- [ ] 1. Minimal comment and implicit tuple return examples retain source evidence
- [ ] 2. Machine-check native AST parity and comment retention
- [ ] 3. No new portable emission of unsupported functions
- [ ] 4. Installed package and full regression suite pass

### LIRA-96: Resolve TypeScript ESM .js specifiers to explicit .ts sources
Recorded outcome commits: `85ab6d8be88779e99d50af701ac5520aab597a63` (ancestor) PR23 and both real/both and decoy/neither controls are recorded; still reconcile each criterion with exact historical named tests and Ky cache report (including ambiguity scope).

- [ ] 1. Exact minimal repro has located definition link
- [ ] 2. Absent and ambiguous cases do not guess
- [ ] 3. Run a real Ky multi-file slice and tests

### LIRA-97: Preserve TypeScript source directives and trivia safely
Recorded outcome commits: `39a7ddf0ebb8649c92aab178bd9d5cf0471636f7` (ancestor) PR24 records directive behavior and a separate excerpt-drift issue; check exact directive variants, refusal and both real slice measurements per criterion.

- [ ] 1. Controls for ignore expect-error check no-check triple slash and source maps
- [ ] 2. Native directive placement and compiler diagnostics preserved
- [ ] 3. Measure frozen Immer and Ky separately
- [ ] 4. No guessed facts
- [ ] 5. Pack and full suite pass

### LIRA-98: Explain native TypeScript diagnostic drift on Ky merge.ts
Recorded outcome commits: `1921a825a57c84a7b22e02232d15970af77d01e1` (ancestor) PR25 records diagnostic identity and offset/spelling distinctions; reconcile each original pair/source/span control to the exact historical report.

- [ ] 1. Pin exact source and Lira revisions
- [ ] 2. Distinguish raw spelling and offset drift from code/message/canonical relevant expression
- [ ] 3. Never hide newly missing added or changed diagnostic facts
- [ ] 4. Keep each form's exact source spans
- [ ] 5. Measure strict compiler diagnostics for real resolved Ky pair separately from isolated unresolved import diagnostic

### LIRA-100: Freeze the first three TypeScript project slices and coverage report
Recorded outcome commits: `23f21f475c0f351a190db65f57c09e487babddcc` (ancestor) PR26 records explicitly partial original frozen baseline; inspect original immutable manifests, omitted-link controls and known failure report before marking every criterion.

- [ ] 1. Three immutable source manifests with license provenance and byte hash verification
- [ ] 2. Fixture-only explicit graph and compiler caps
- [ ] 3. Same-source and generated diagnostics plus AST metrics and per-kind opaque counts
- [ ] 4. Exact positive and omitted-link controls
- [ ] 5. Reproducible report tests distinguish known failures from regression

### LIRA-101: Preserve lowered TypeScript parameter-property receiver bindings
Recorded outcome commits: `ceca7539ba05256a014aa28de85d2f4e09b97a43` (ancestor) PR27 records synthetic receiver binding and six strict results; inspect exact positive/negative span controls and graph report per criterion.

- [ ] 1. Minimal parameter property and explicit assignment control
- [ ] 2. Verify correct constructor receiver ownership and value binding
- [ ] 3. No fabricated real source span for generated synthetic target
- [ ] 4. Re-evaluate frozen VS Code arrays.ts separately from compiler/graph parity

### LIRA-102: Model TypeScript type-only imports independently of runtime imports
Recorded outcome commits: `5a200aab36c5c74a3abbbf24fbd280e61fe7a6a6` (ancestor) PR28 records bounded type-only and mixed imports; check actual emit, dual-lane and missing/opaque tests individually.

- [ ] 1. Native TS retains modifiers under pinned NodeNext verbatimModuleSyntax
- [ ] 2. Type-only erased in trusted compiler emit check (no execution), mixed keeps values
- [ ] 3. Proven alias/interface, const/function and dual class
- [ ] 4. Same-name type/value lane and incorrect namespace controls
- [ ] 5. Missing/opaque targets remain explicit
- [ ] 6. Ky value link and declaration span unchanged
- [ ] 7. Portable output refuses unmodeled modifiers

### LIRA-103: Resolve explicit TypeScript named exports and re-exports
Recorded outcome commits: `ad4f3ff188ff669f1c3f92f62038e08abe174ba9` (ancestor) PR29 records named re-export review; resolve exact positive/multihop, absent/cyclic and portability assertions individually.

- [ ] 1. Native TS and compiler diagnostics parity, actual erase/load/mixed controls
- [ ] 2. Direct and multihop aliased links to exact source paths and spans
- [ ] 3. Local imported binding forwards only proven lanes
- [ ] 4. Same-name type/value/typeof and opaque absent cyclic no guessed links
- [ ] 5. Portable targets refuse unsupported modifiers
- [ ] 6. Real frozen baseline plus targeted complete companion controls

### LIRA-104: Resolve static TypeScript star re-export barrels
Recorded outcome commits: `076ad79eeb71c6d222b97ff33f4d6d1ac68bc035` (ancestor) PR30 records star barrel review; confirm explicit overrides, diamond/distinct/unknown/cycle evidence individually.

- [ ] 1. Preserve native TS and erasure/runtime evaluation
- [ ] 2. exact same-origin diamond and explicit override
- [ ] 3. distinct/unknown origins do not get a link
- [ ] 4. cycles terminate, preserving known reachable origin with no other uncertainty
- [ ] 5. full frozen and installed package checks

### LIRA-105: Model TypeScript namespace re-export barrels
Recorded outcome commits: `19e0c975aa55f09a21be7b69d864f9215efcb24e` (ancestor) PR31 records namespace re-export review; verify actual exact member/unknown cases before ticking combined criterion.

- [ ] 1. Native ESM roundtrip, precise namespace binding and proven member scope, absent/opaque unknown, separate type/value lane, no invented portable output

### LIRA-106: Model TypeScript default type imports and proven default bindings
Recorded outcome commits: `ed19c19ea2647cd94d41b1a2b2ea01c930e14e19` (ancestor) PR32 records default type imports; inspect exact erased lane, default binding and wildcard exclusion tests.

- [ ] 1. Preserve exact native forms and erased default type lane
- [ ] 2. resolve only proven default declarations
- [ ] 3. unsupported/opaque remains explicit
- [ ] 4. no default name promoted via unqualified export star.

### LIRA-107: Structure high-opacity TypeScript annotations
Recorded outcome commits: `064625b35ecdd2e5a889ce7a36915226286683e4` (ancestor) PR33 records native type annotations with partial opacity; exact grouping, refusal and measured frozen deltas need per-criterion evidence mapping.

- [ ] 1. Native strict AST/IR/diagnostic parity, no fake identity or runtime links, preserve portable support/refuse TS-only new forms, measured frozen delta

### LIRA-108: Structure native TypeScript callable signatures
Recorded outcome commits: `8e5994c34eab2b8224bfe166709dcf6babe6fdab` (ancestor) PR34 records callable signatures; verify scope/capture/runtime and opaque/portable refusal evidence individually.

- [ ] 1. Preserve exact native compiler behavior, lexical scopes and capture
- [ ] 2. no fake facts or portable lowering
- [ ] 3. real frozen deltas and full installed validation

### LIRA-109: Structure constrained and defaulted TypeScript type parameters
Recorded outcome commits: `a5e8fd286516bd8940f3b072f2e4c49fd9f48b1c` (ancestor) PR35 records constraints/default types; verify unsupported variance/modifier/overload controls and actual compiler mode separately.

- [ ] 1. Model narrowly proven constraints/default types and source order, strict TypeScript AST/diagnostic/graph parity, portable refusal, negative unsupported variance/modifier/overload controls

### LIRA-111: Structure native TypeScript C-style loops
Recorded outcome commits: `57ef0ea174d2344997b5ec37730f2bc1372d23d8` (ancestor) PR36 records native C-style loops and opaque clause fallback; verify exact authored runtime, facts/scopes and frozen controls.

- [ ] 1. Native compiler and runtime parity on authored loop fixtures, exact facts/links/scopes, structured counts and unsupported controls on frozen corpus

### LIRA-112: Structure TypeScript keyof and indexed access types
Recorded outcome commits: `88ade008d53b4a41c7deb9768eac61426dfae6ff` (ancestor) PR38 records keyof/indexed access and Ky opacity delta; inspect exact precedence/refusal and source identity assertions per criterion.

- [ ] 1. Native precedence and strict structural/diagnostic parity for keyof and indexed access
- [ ] 2. Exact Ky opacity delta, no invented type identity nor runtime evidence
- [ ] 3. Explicit portable refusal and conservative authentic opaque unsupported forms
- [ ] 4. Packed and full Windows Chrome validation

### LIRA-113: Structure non-executable TypeScript overload signatures
Recorded outcome commits: `3d545a33866d1f1fd6ce7edd7eccba9c3bf98705` (ancestor) PR39 records 11 top-level overloads and explicit ambiguity; map exact source spans, compiler ordering and non-executable fact tests.

- [ ] 1. Native overload order, modifiers, grammar and compiler/strict IR parity
- [ ] 2. Separate non-executable declaration kind with authentic spans and no duplicate runtime facts or links
- [ ] 3. Exact frozen delta and full Windows Chrome/fresh packed validation

### LIRA-114: Structure native TypeScript predicate and assertion annotations
Recorded outcome commits: `3afa67184193bae9df0c0dbd41687558afcf1e4d` (ancestor) PR40 records predicates/assertions and callback fallback; map authentic spans, lexical parameter/receiver context and portable refusal separately.

- [ ] 1. Exact native predicate/assertion syntax and type operands with source spans
- [ ] 2. Proven lexical parameter or receiver context only, no runtime reads or inferred narrowing
- [ ] 3. Native roundtrip, compiler diagnostics and exact frozen graph/opacity parity
- [ ] 4. Portable refusal, fresh package and full Windows Chrome

## Verification

At this audit candidate, `plantool validate --format json` and `plantool check --format json` are both valid with no errors or warnings. The completion backfill dry run has zero remaining candidates. Only plan records and documentation changed; no product tests, evidence registry, manifests or pinned fixtures altered. Independent review and the combined integration gate are still required.
