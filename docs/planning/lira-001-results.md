# LIRA-001 evaluation

This report covers [28 frozen inputs](../../test/bidirectional/cases.json) under the [pinned compiler settings](compiler-environment.md). The [tests](../../test/bidirectional/corpus.test.mjs) also check independent first-parse expectations. Refresh with `npm run report -- --write` after reviewing any change. Offsets are half-open UTF-16 ranges.

**20 of 28** TypeScript inputs round-trip with the same IR, binding edges and diagnostic fingerprints. The remaining 8 retain the original input and report the first unsupported construct without emitting code. This deliberately selected sample does not estimate whole-language coverage.

| Input | Original diagnostics | TS round trip | English and facts | DSL v0 | Python |
|---|---|---|---|---|---|
| numeric | clean | pass | yes | blocked | blocked |
| predicate | clean | pass | yes | blocked | blocked |
| discount | clean | pass | yes | blocked | blocked |
| within | clean | pass | yes | blocked | blocked |
| currency | clean | pass | yes | blocked | blocked |
| reader | clean | pass | yes | blocked | blocked |
| balance | clean | pass | yes | blocked | blocked |
| default-user | clean | pass | yes | blocked | blocked |
| mutation | TS2304 | pass | yes | blocked | blocked |
| reset-and-read | TS2304 | pass | yes | blocked | blocked |
| publish | TS2304, TS2304, TS2304 | pass | yes | blocked | blocked |
| route | TS2304, TS2304, TS2304 | pass | yes | blocked | blocked |
| opaque | TS7006, TS7006 | pass | yes | blocked | blocked |
| unresolved | TS2304 | pass | yes | blocked | blocked |
| async | clean | pass | yes | blocked | blocked |
| getter | clean | pass | yes | blocked | blocked |
| setter | clean | pass | yes | blocked | blocked |
| make-adder | clean | pass | yes | blocked | blocked |
| to-names | TS2304 | pass | yes | blocked | blocked |
| clamp | clean | pass | yes | blocked | blocked |
| canonical | clean | blocked · CallExpression [35, 45) | — | — | — |
| shadow | TS2304 | blocked · Block [29, 58) | — | — | — |
| branches | clean | blocked · EqualsEqualsEqualsToken [41, 44) | — | — | — |
| read-async | TS2304 | blocked · AwaitExpression [49, 70) | — | — | — |
| current-user | TS2304 | blocked · Parameter [21, 32) | — | — | — |
| deliver | TS2304, TS2304, TS2304 | blocked · TryStatement [36, 94) | — | — | — |
| capture | clean | blocked · FunctionDeclaration [98, 162) | — | — | — |
| fail | clean | blocked · NeverKeyword [32, 37) | — | — | — |

The original 28 DSL pipeline goldens are a separate set. The shared [typed addition control](../../examples/bidirectional/math_demo.ts) has TS, DSL and Python outputs. All 20 positive catalog rows require forms outside the current shared subset. The current-user and fail rows stop at the optional parameter and never annotation respectively. Separate negative controls cover optional access and arbitrary throw.
