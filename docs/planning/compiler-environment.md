# LIRA-001 compiler environment

Frozen before building the adapter on 2026-12-17. Use Node 22+ (tested with 24.24.0), TypeScript **5.9.3** from the lockfile and Python 3 for the legacy app tests. Install once with `npm ci`. Conversion and testing then run offline.

Compile each input in isolation as virtual `input.ts`, target ES2022, ESNext modules, legacy module detection (preserve script/global versus external module), strict mode including noImplicitAny, noEmit, noResolve, skipLibCheck, types empty. Supply only the pinned ES2022 standard library and its transitive lib references. No DOM, Node globals, ambient project files, network, imports from disk, or synthetic declarations for missing names. A restricted compiler host supplies the input and those library files. Never execute submitted code.

The repository `tsconfig.json` typechecks Lira itself (LIRA-336). It does not feed `compileUnit` or `resolveProject`. A `tsconfig.json` next to user input, including DOM or Node `types`, is ignored. `resolveProject` reads only the caller-supplied file map. The playground substitutes `tools/bidirectional/platform.mjs` with a browser compiler bundle; that seam stays.

Authored Lira modules use the `.mts` extension. Relative import specifiers in authored source are explicit `.mts` paths, matching D130. `rewriteRelativeImportExtensions` rewrites those specifiers to `.mjs` on emit. Packed public entry points stay `.mjs` plus generated `.d.mts`. Converted `.mts` files emit those declarations in the pack stage; remaining `.mjs` sources still copy the hand-written `.d.mts` until conversion. Until a file is converted, its existing `.mjs` source remains and `allowJs` is only a bridge. Node 24 runs the current tests without a prior emit. Authoring typecheck loads pinned `@types/node` 24.19.5; the input compiler host still uses `types: []`.

## Baselines

[Inputs](../../test/bidirectional/cases.json) freeze 28 original ID, target and source triples from [mmilad/recognizer at bbf4ad7](https://github.com/mmilad/recognizer/tree/bbf4ad7a273a1864d4f4904caf9e37d7a1528d8d/catalog). Roles and classifications are excluded. Both test and runtime are independent of that repository.

[Expected diagnostics](../../test/bidirectional/diagnostics.json) include clean rows as empty arrays. Run `npm run check:baseline`. Review changes to sources or compiler settings before deliberately refreshing with `node test/bidirectional/baseline.mjs --write`. Normal tests never regenerate expectations.

Require zero syntax errors. Record each semantic diagnostic with code, exact message, highlighted text and half-open UTF-16 offsets. For emitted text compare the multiset of codes, messages and highlighted text, preserving duplicates and ignoring changed positions. A disappeared error also fails. Missing types may change inferred types, so a successful comparison establishes preservation of the observed structure and diagnostics within this environment only. The separate runtime harness compiles trusted multi-file examples with local sibling resolution enabled.
