# LIRA-001 evaluation

This report covers [28 frozen inputs](../../test/bidirectional/cases.json) under the [pinned compiler settings](compiler-environment.md). The [tests](../../test/bidirectional/corpus.test.mjs) also check independent first-parse expectations. Refresh with `npm run report -- --write` after reviewing any change. Offsets are half-open UTF-16 ranges.

**28 of 28** TypeScript inputs round-trip with the same IR, binding edges and diagnostic fingerprints. The remaining 0 retain the original input and report the first unsupported construct without emitting code. This deliberately selected sample does not estimate whole-language coverage.

Since D059, syntax outside the modeled subset is kept as an opaque node with its exact text. The Opaque column lists those nodes. Only the TypeScript writer can print them; DSL v0 and Python are refused with the matching `ts.syntax.*` keyword. The [keyword coverage report](keyword-coverage.md) lists every blocker.

| Input | Original diagnostics | TS round trip | Opaque | English and facts | DSL v0 | Python |
|---|---|---|---|---|---|---|
| numeric | clean | pass | — | yes | yes | yes |
| predicate | clean | pass | — | yes | yes | yes |
| discount | clean | pass | — | yes | yes | yes |
| within | clean | pass | — | yes | yes | yes |
| currency | clean | pass | — | yes | yes | yes |
| reader | clean | pass | — | yes | yes | yes |
| balance | clean | pass | — | yes | yes | yes |
| default-user | clean | pass | — | yes | yes | yes |
| mutation | TS2304 | pass | — | yes | blocked | blocked |
| reset-and-read | TS2304 | pass | — | yes | blocked | blocked |
| publish | TS2304, TS2304, TS2304 | pass | — | yes | blocked | blocked |
| route | TS2304, TS2304, TS2304 | pass | — | yes | blocked | blocked |
| opaque | TS7006, TS7006 | pass | — | yes | blocked | blocked |
| unresolved | TS2304 | pass | — | yes | blocked | blocked |
| async | clean | pass | — | yes | yes | yes |
| getter | clean | pass | — | yes | yes | yes |
| setter | clean | pass | — | yes | yes | yes |
| make-adder | clean | pass | — | yes | yes | yes |
| to-names | TS2304 | pass | — | yes | blocked | blocked |
| clamp | clean | pass | — | yes | yes | yes |
| canonical | clean | pass | — | yes | yes | yes |
| shadow | TS2304 | pass | Block | yes | blocked | blocked |
| branches | clean | pass | — | yes | yes | yes |
| read-async | TS2304 | pass | — | yes | blocked | blocked |
| current-user | TS2304 | pass | — | yes | blocked | blocked |
| deliver | TS2304, TS2304, TS2304 | pass | — | yes | blocked | blocked |
| capture | clean | pass | FunctionDeclaration | yes | blocked | blocked |
| fail | clean | pass | — | yes | blocked | blocked |

The original 28 DSL pipeline goldens are a separate set. The shared [typed addition control](../../examples/bidirectional/math_demo.ts) has TS, DSL and Python outputs. 13 of the 20 positive catalog rows reach DSL v0 and Python; the others use block-bodied lambdas or omitted parameter types, or the checker refuses them (unresolved names). The current-user row models the optional parameter and the optional access, the latter as a TypeScript-only chain (D117) that DSL v0 and Python refuse. The fail row models the native never annotation (LIRA-126), which still refuses DSL v0 and Python. Separate controls cover optional access and throwing values other than an Error with a string message.
