# Authored TypeScript oracle and read-only concept navigation (LIRA-166)

This is a test-only pilot, not a feature-completion gate. The production compiler, matrix, P0 obligations (199 variants), concept profile (44 variants), previous 49 fixed receipts and six variant mappings remain unchanged. No historical fixture has moved or been edited. The new tests are direct flat `test/api/*.test.mjs` members of the existing npm test glob; the helper is not a test entry or public package export.

## Independent authored oracle

`test/helpers/ts-authored-oracle.mjs` uses installed TypeScript 5.9.3 directly. `CHECK_MODE` is the explicit isolated ES2022/ESNext strict single-file comparison profile, not a claim about the NodeNext project oracle. Its host supplies only the authored file and the TypeScript package's installed standard-library files; syntax and semantic diagnostic phases remain distinct. Semantic diagnostics are absent on syntactically invalid text, rather than silently treated as checked. The comparison uses full compiler AST child traversal, exact leaf text and syntax discriminants for declaration and type-only/phase forms. Parentheses are not normalized. Trivia, positions and diagnostic offsets are separate observations. Exact half-open UTF-16 ranges must identify one actual node; declaration/receiver checks require the actual checker identity and an exact specified boundary, never broad containment.

Runtime modes in the pilot are ES2015/CommonJS with assignment fields and ES2022/CommonJS with define fields. This is not all four field configurations. Only authored source and its reprint execute, with explicitly selected modes; the import guard is not a sandbox and the helper must never execute third-party/frozen input. Explicit runtime traces are required and empty results fail.

| Catalog variant | New named test | Scope/limit |
| --- | --- | --- |
| `TS.callable.optional-rest-default` | `authored optional default destructuring and rest preserve ordered effects, terminal spans and abrupt null input` | Default and destructuring effects, optional omitted/undefined arguments, rest, abrupt null input, exact checker and modeled spans/facts. Not every form. |
| `TS.callable.typed-this` | `authored typed this erases from runtime arguments and lexical arrow retains actual receiver with explicit opaque parameter` | Actual receiver/erasure/capture; typed-this parameter is honestly opaque; invalid typed arrow reports TS2730 with exact excerpt and no execution. No structured typed-this or all-form claim. |
| `TS.callable.arrow-block-lexical` | `authored block arrow in instance method retains live receiver, captured parameter and implicit arguments without an invented declaration` | Actual live receiver after mutation, detached call, exact parameter/owner, genuine declaration-less implicit arguments unresolved. No all-context or portable claim. |

The fourth named test rejects wrong raw AST (including parentheses, later sibling, let/const and type-only import), wrong declaration/UTF-16 range, phase/diagnostic mismatches, wrong receiver, empty runtime observations and unsupported execution mode. Local execution of these new named tests is bounded partial evidence only; no mapping in the signed or unsigned variant registry is added.

## Navigate without execution

```sh
node tools/ts_concept_navigation.mjs list
node tools/ts_concept_navigation.mjs concept CALLABLE.parameter-forms
```

Reads the current fixed catalog/registry declarations, current owner paths, matrix declaration rows, previous fixed receipt selectors, six registry mapping rows and the three pilot declarations. The indexed filesystem test paths are classified according to the existing npm scripts: ordinary `npm test` test-file patterns, the separate installed-package test, or not selected by those patterns (historical reader selected separately by its fixed receipt). A syntactic literal call candidate is not an observed test registration: conditional/loop and dynamic call sites are distinguished, function bodies and runtime-generated names are not evaluated. This tool cannot run tests. It does not import proof files or synthesize missing names. Every row is unassessed irrespective of matrix-declared `verified` axes, and independent attestation/readiness remain zero/false/null. Current literal names are checked in focused tests; a future historical selector absent from today's physical fixture is a visible absence, not a verified runtime result.

## Separate oracle correction finding

Audit of the exact published base identified three test walkers where an expression callback returns `Array.push(...)`'s truthy length to `ts.forEachChild`, so traversal stops at the first child. The new helper deliberately uses a block callback and malicious later-child/parentheses controls. The affected historical files remain unchanged:

- `test/api/p0-authored-callable-proof.test.mjs` (raw walker at line 20): the fixed variant mapping `callable-self` is **lexicalLinks only**, with independent checker/span assertions; it has no matrix or old-49 selector. All four tests in an external corrected-walker audit passed.
- `test/api/shared-arguments-provenance.test.mjs` (line 10): no current matrix/old-49/variant-registry references; all three externally corrected-walker tests passed.
- `test/api/shared-shorthand-bindings.test.mjs` (line 11): matrix `EXPR-04.shorthand` first named declaration includes raw AST and the second does not. Both named controls pass when fully traversed. Two other broad tests reveal real raw AST differences: the original `this.value+x` BinaryExpression reprints as ParenthesizedExpression `(this.value + x)`, and invalid `{x=3}` ObjectLiteralExpression reprints as ParenthesizedExpression `({x=3})`. Roundtrip IR/links and diagnostics remain equal in both, including TS1312 on the invalid `=`. These differences do not by themselves establish a runtime/semantic product defect.

The audit ran only disposable external copies with the corrected traversal and import paths: 9/11, two explicit raw-AST differences above. A separate reviewed oracle correction should preserve the stronger walker, distinguish the two raw differences explicitly (never blanket-normalize them), and if the fixed callable fixture changes, version its receipt/registry pin with authentic ancestry and independent review. No historical digest is silently rewritten here.
