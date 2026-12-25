# Frozen TypeScript project gate (LIRA-100)

A measurement baseline for native TypeScript under LIRA-99. It is not a claim that Lira reads all TypeScript or that any slice is ready.

## Slices

[`test/frozen/typescript-slices.json`](../../test/frozen/typescript-slices.json) pins three small MIT-licensed slices by commit, git blob SHA-1, byte count and SHA-256. No third-party source is committed.

| Slice | Repository and commit | Files |
|---|---|---|
| `ky-merge` | sindresorhus/ky `3ba40cc` | `source/utils/merge.ts`, `source/utils/is.ts` |
| `immer-common` | immerjs/immer `e2d222b` | `src/utils/common.ts`, `src/internal.ts` |
| `vscode-arrays` | microsoft/vscode `912bb68` | `src/vs/base/common/arrays.ts`, `src/vs/base/common/arraysFind.ts` |

Everything else a slice imports is left out on purpose. The report lists each unresolved specifier as `intentional` (listed in the slice's `omitted`), `unexpected` (not listed) or `stale` (listed but not unresolved).

## Commands

```sh
node tools/ts_project_gate.mjs fetch test/frozen/typescript-slices.json --cache .cache/ts-slices
node tools/ts_project_gate.mjs measure test/frozen/typescript-slices.json --cache .cache/ts-slices --baseline test/frozen/typescript-baseline-lira197.json
```

The baseline comparison covers `baselineSummary` exactly as before. A slice's `nativeEvidence` entry is compared only once it is recorded. Until then `measure` prints the measured native summary on stderr and does not fail on it (LIRA-117).

`fetch` is the only network step. It downloads `https://raw.githubusercontent.com/<repo>/<commit>/<path>` for the license and every file, prints their hashes and writes only verified bytes. `measure` reads only the cache paths named by the manifest. It refuses any file whose blob, size or SHA-256 differs, and reports unreadable files without analyzing them. The optional baseline comparison returns a nonzero exit code for changed observations; update the snapshot only after reviewing the change.

## What is measured

- **Compiler caps:** TypeScript 5.9.3 with `strict`, `module` and `moduleResolution` set to `NodeNext`, the manifest's `lib` list, `types: []`, no emit and `skipLibCheck`. The host serves only the file map, the installed standard library and a synthetic `package.json` with the manifest's `packageType`. Immer uses `commonjs` so its extensionless relative imports resolve as in CommonJS. There is no disk or project search, no `node_modules` and no dependency install. Source is never executed.
- **Diagnostics:**
  - Project diagnostics of the original files and of the generated project, where each file is replaced by its checked Lira TypeScript output. Each diagnostic carries its exact file, span, line and column.
  - Files without output keep their original text and are listed under `substituted`.
  - Raw identity `[file, code, message, excerpt]` and canonical identity (`diagnosticIdentity`, D097) are compared separately, with multiplicity.
- **Per file:** `modeled`, `opaque` or `refused`, with the outcome of the strict single-file round trip (IR, links and canonical diagnostics in the isolated compiler) kept separate from the raw AST shape (`nativeAst`).
- **Keyword counts:** modeled and opaque counts for declaration, statement, expression and type positions (by IR path), and the most frequent opaque syntax families.
- **Graph:** the compiler's own module resolution for every import and export declaration is compared with the `resolveProject` edges. Parity is `equal`, `equal-unresolved`, `different`, `lira-unsupported` (an opaque import such as `import type`) or `lira-absent`.
- **Bindings:**
  - Each Lira link's declaration span is compared with the compiler's aliased declarations. Parity is `exact`, `contains` (the Lira declaration encloses the compiler's, as for a `const` statement) or `different`.
  - Compiler bindings without a Lira link are listed under `nativeOnly`.
- **Import outcomes:** Lira's `missing`, `unverified`, `unsupported`, `notExported` and `outside` are listed separately. `resolveProject` has no ambiguity outcome, so `ambiguous` is reported as unmeasured, not assumed zero.
- **Native evidence (LIRA-117):** `nativeEvidence` is the `compareNativeImports` comparison (D116) of the original files under the same caps. It gives, per edge and per imported or re-exported name, the checker's actual target and declaration spans next to the virtual answer, with `verified`, `mismatch`, `missing` or `unverified` and a reason, plus `nativeOnly`, `virtualOnly`, `omissions` and the native diagnostics. This is measured native comparison. `graphRoundTrip` remains the separate check that the virtual graph survives regeneration; neither implies the other.

## Limits

- The compiler caps are fixed by the manifest, not read from each project's own configuration. Diagnostics caused by those caps or by omitted files are real for these caps, not for the upstream build.
- Equal canonical diagnostics and an equal AST shape are not a semantic proof.
- The unit tests use an offline fixture with a mocked loader. The full baseline command above uses the real pinned slice bytes.

## Initial measurements

All six files parse with some opaque IR; all six pass the strict native round trip after LIRA-101. The count excludes neither partial support nor diagnostic warnings. Raw AST shape differs for five files (including printer-added grouping); the report does not normalize away grouping or infer semantic equivalence from similar positions.

| Slice | Strict native files | Compiler diagnostics (original → generated) | Graph |
|---|---:|---|---|
| Ky | 2/2 | 7 → 7, canonical identities equal; raw quote drift for two missing type specifiers | Equal; `isObject` links to `is.ts`. Lira's full declaration span contains the compiler variable-declaration span. Two intentionally omitted type dependencies are modeled missing type edges, not opaque or runtime edges. |
| Immer | 2/2 | 21 → 21, exact raw identities | Equal; the barrel path resolves but 11 exported names are unverified and no link is guessed. Ten external-to-slice barrel siblings are intentionally absent. |
| VS Code | 2/2 | 7 → 7, canonical identities equal; raw quote spelling changes for three missing module specifiers | Equal with no original file substitutions. The `findFirstIdxMonotonousOrArrLen` span matches the compiler exactly; three dependencies are intentionally absent. |

LIRA-101 fixed the constructor parameter-property receiver-link drift (originally 5/6 strict round trips and a partial VS Code project). Coverage remains opaque. Rank the next changes against the snapshot: reference/union/readonly/operator types and parameter forms dominate the larger VS Code slice; Immer's common barrel has 11 opaque exports and 11 unverified names; Ky now models both type-only omissions (LIRA-102). Keep type-only import and re-export acceptance separate from runtime binding claims.
### Named re-export companion check (LIRA-103)

The six-file measurement above is unchanged by named forwarding; Immer's star barrel stays opaque. A separate Ky check at the manifest's exact revision used `source/index.ts` (blob `600b447997be71bf3d9218477138885289774442`), `source/errors/TimeoutError.ts` (`c99c9f9d8d538e44d5a0faea274de64fa29fedd6`) and `source/errors/HTTPError.ts` (`8f59a357027c19db9f3a87e2dcbfef70599b4674`). A synthetic consumer imported both names through the real index: `TimeoutError` reached the class at `/body/1`, source offsets [53,281]; the opaque generic `HTTPError` remained unverified, with no guessed link. Six intentionally absent type re-export clauses were reported missing. All three native round trips passed, but this partial sample does not validate the full upstream package. Complete synthetic multihop, alias, side-effect and cycle cases are in `test/api/named-reexports.test.mjs`.

### Static star barrels (LIRA-104)

The Immer slice now models all 11 star statements in `src/internal.ts`; that file leaves the opaque bucket (five of the six frozen files still contain opaque IR). The compiler and Lira agree on 2 resolved and 10 intentionally unresolved module edges across the slice, and the original and regenerated graphs agree. All ten omitted siblings are reported missing, not unsupported. The 11 consumer names remain unverified, with no fabricated links. Diagnostics remain exactly 21 → 21 and all six frozen files continue to pass strict native round trips. Declaration keyword counts in Immer move from 45 modeled / 16 opaque to 67 modeled / 5 opaque; every star adds `decl.export` and `ts.export.star`. Ky and VS Code are unchanged.

See [the exact TypeScript compiler fixture](typescript-star-fixture.md) for a separate complete positive graph with a verified origin. Namespace star barrels are not modeled by LIRA-104.

### Namespace re-exports (LIRA-105)

`export * as ns from` and `export type * as ns from` are modeled (D103). A link to `ns` is compared with the compiler by the module its alias chain ends at (`namespaceModule` against the native module symbol's source file), not by declaration span; the defining statement is Lira's declaration. The exact six-file frozen run is unchanged: none of the pinned slice files contains a namespace re-export. This validates non-regression, not namespace breadth. See [the pinned namespace companion](typescript-namespace-fixture.md) and `test/api/namespace-reexports.test.mjs`.

### Structural TypeScript annotations (LIRA-107)

On the exact frozen sources, opaque type-keyword counts fall from 4 to 1 in Ky, 24 to 3 in Immer, and 77 to 27 in VS Code. Structured type-keyword counts rise 1→6, 17→41 and 240→400. All six strict native round trips, compiler diagnostic comparisons, and project binding and omission checks remain equal to the prior gate. These are keyword counts; structured parents can still contain opaque children.

In VS Code `arrays.ts`, `tail` now exposes `ArrayLike<T>` and the ordered `T | undefined` syntax. Its defaulted parameter and the `undefined` leaf stay opaque; the new nodes do not invent type-parameter bindings or runtime reads. Immer `isDraft` now exposes explicit `any`; the whole `get(AnyMap | AnyObject, …)` declaration remains opaque. `UndefinedKeyword` (22 in VS Code) is a visible remaining leaf family after the surrounding unions become structured; this milestone does not claim generic callable or whole-file completeness.

### Callable signatures (LIRA-108)

Opaque declaration keyword counts in the exact frozen slices fell Ky 6→1, Immer 5→4, and VS Code 35→17; opaque type counts are 1→1, 3→2, and 27→5. A newly structured parent can expose still-opaque children (Ky expression opacity rises 6→11); these are keyword counts, not a feature-readiness percentage. All six strict native round trips, compiler diagnostics and cross-file binding/omission assertions remain equal.

Both Ky `validateAndMerge` and `deepMerge` expose a real rest parameter, with `deepMerge` now also exposing its plain generic lambda. VS Code `tail` exposes a literal default and `equals` its default callback. Immer `original` and `each` still retain opaque overload declarations separately from their implementations. Default initializer structure and links do not constitute an unconditional runtime read or proven rest forwarding; no source in the frozen corpus was executed.

### Constrained and defaulted callable type parameters (LIRA-109)

In the exact Ky slice, `newHookValue<K extends keyof Hooks>` is now a modeled function with declaration-ordered bound metadata. Its `keyof Hooks` constraint and indexed return remain opaque leaves. Opaque declaration keywords fall from 1 to 0; opaque type keywords rise from 1 to 2 as previously hidden annotation text becomes visible. Immer and VS Code coverage counts are unchanged. In particular, the `original` and `each` overloads remain separate opaque declarations, and generic class declarations are not handled by this milestone.

All six frozen files retain strict native round trips, compiler diagnostic parity, and existing project bindings. Structured bounds do not assert type instantiation or add runtime reads.

### Native C-style loops (LIRA-111)

The exact frozen VS Code arrays slice now models all 16 previously opaque C-style loop roots: 12 in `arrays.ts` (including `equals` with two declarators) and four in `arraysFind.ts`. Opaque statement keywords fall from 20 to 4, while structured statement keywords rise from 165 to 223. Immer's `shallowCopy` exposes its C-style loop, reducing opaque statements from 4 to 3. Ky has no C-style loops in this slice; its destructured for-of controls are unchanged. These are keyword counts, not a percent-complete claim.

All six files still pass the strict native round trip and preserve compiler diagnostics, cross-file bindings and omission outcomes. No frozen code was executed. Separate trusted authored runtime controls compare effect ordering, nested loop control, closure values from distinct iterations and a labeled opaque fallback.

**LIRA-197 measurement revision:** current strict integration uses `test/frozen/typescript-baseline-lira197.json`. The original `typescript-baseline.json` remains byte-identical (Git blob `e045eb56a806f148d283833be1bbb6f6ba45c2ad`, historical develop `2a97ee76a980f8b6e6be62a3a84d401741bef923`); historical matrix references remain valid. Format version 1 is unchanged. The only measured snapshot delta is VS Code arrays slice expression modeled count 1384 → 1374, ten former literal-type payload expressions now represented as native signed literal values. Both files keep strict reprint and native compiler/virtual graph parity; other slice measurements are unchanged. No readiness credit.
