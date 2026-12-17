# LIRA-001 — Can Lira describe and regenerate the same program?

**Approved · 2026-12-17** · [Roadmap](roadmap.md) · [Decision log](decision-log.md#d038--evaluate-source-input-alongside-the-dsl)

Keep one semantic representation. Add TypeScript as a second way to produce it. Test that a consumer can inspect a program, change one operation in the IR and regenerate working source without consulting the original file. A successful replay of saved TypeScript would tell us nothing about that question.

The first input language for humans is the existing **Lira DSL**. The first output for humans is a deterministic English description. Free-form English input would need its own grammar and ambiguity policy. A description need not be reversible. No part of this experiment needs a model.

[Implemented API and deviations](../bidirectional.md) · [Measured results](lira-001-results.md)

## What the repository establishes

Audited [Lira 5da7806](https://github.com/mmilad/Lira/tree/5da7806d12ff4d7a478bc8504e99a96dfa148043) and read [Recognizer bbf4ad7](https://github.com/mmilad/recognizer/tree/bbf4ad7a273a1864d4f4904caf9e37d7a1528d8d) as an optional corpus.

- [reviewSource](../../tools/lira_keyword_dsl.mjs) builds plain JSON-shaped modules and validates indentation, kinds and some bindings during parsing. The actual contract is visible in the [IR goldens](../../test/lira_dsl). [The IR draft](../ir-v0.md) includes unimplemented ideas. There is no source importer, IR-to-DSL printer, description renderer or standalone validator for arbitrary incoming IR.
- [The pipeline](../../tools/lira_pipeline.mjs) compares normalized IR and both outputs byte for byte. It selects targets by folder, infers entry from the filename and [runs two apps](../../tools/lira_runtime.mjs). Registry checks run by default. Illegal and legal keyword examples run separately.
- [The registry](registry-v0.md) provides vocabulary and derived tables. The parser still has local sets and a matrix. Vocabulary availability alone cannot establish that an arbitrary expression or declaration can be emitted faithfully.
- [Recognizer's adapter](https://github.com/mmilad/recognizer/blob/bbf4ad7a273a1864d4f4904caf9e37d7a1528d8d/src/adapter.ts) already distinguishes accessors, receiver binding and nested callables. Its profiles deliberately summarize selected evidence. A profile lacks the complete ordered program needed for code generation.

### Baseline observed before changes

Node 24.24.0, TypeScript 5.9.3, Python 3. Run tests against committed expectations **before** generating files.

| Check | Observation |
|---|---|
| `npm run check:examples` | 25/25 passed |
| `npm test` with npm offline | Registry checks passed. All 28 scripts matched 28 IR, 28 TS and 28 Python goldens. Both runtime launches failed because `npx --yes tsx` lacked a cached package. |
| Output syntax | All 28 TypeScript files parsed and all 28 Python files compiled. Syntax alone does not establish runtime correctness. |
| Strict TypeScript baseline | Checking all outputs together with TypeScript 5.9.3, `--strict --noEmit --skipLibCheck --target es2022 --module commonjs` gave six diagnostics. TS2304 for Note in members, TS2307 for missing imports in calls, mixed_alias and user_service, TS7008 for secret in mixed and id in user_service. Track these separately from new conversion failures. |
| Independent runtime check | Compiled each app with `tsc --strict --skipLibCheck --target es2022 --module commonjs` into a temporary CommonJS directory outside the package. Node and `python3 -m <app>.main` produced identical stdout for notes_app (3 lines) and api_service (8 lines). |
| Catalog census | Parsed 48 fixture rows plus 108 role rows. Matched each target by callable name or its binding. 64 function declarations, 76 arrows, 12 methods, two getters, one setter and one function expression. **150 of 156** targets omit a return type. Counts describe selected callables. Multiple targets can share a file. |

### Why a direct adapter would lose information

| Reproducible observation | Consequence for LIRA-001 |
|---|---|
| A DSL function with no return annotation and `return x + y` emits `: void` and `-> None`. | Distinguish an omitted source annotation from explicit void and the legacy default. Preserve omitted parameter annotations too. Never infer a type from a name. |
| Two classes with a method named `get` both produce `decl_get`. Statement IDs use counters. `normalizeIr` sorts and filters modifier flags only. | Keep old IDs for compatibility. Resolve references by declaration and scope. Check binding edges independently of generated IDs. |
| Both [emitters](../../tools/emitters.mjs) dispatch on bare names `print` and `append`. The checker accepts `call append(items, x, y)` and both emitters omit `y`. | Separate intrinsic intent from ordinary calls and validate arity. Never infer a portable builtin from a TS name, `console.log` or `.push`. |
| Member paths store string parts. A call can occur inside an argument, but `key.trim().toLowerCase()` needs a receiver expression. | Keep existing paths for the first slice. Diagnose unsupported chains until a tested representation is needed. |
| Unknown nodes can become comments or Python `None`. A namespace import produces invalid Python syntax. The committed [mixed.py](../../test/lira_output/py/features/f5_members/mixed.py) raises NameError on the bare `secret` field. | Validate target support before emitting. Keep legacy fixes separately reviewable. Golden equality alone cannot certify runnable output. |

## Decisions to keep, refine and replace

| Treatment | Decision and reason |
|---|---|
| Keep | D001, D003, D006–D010, D016, D018 and D031. The IR boundary, normalized flags, ownership, modules and test discipline already support another frontend. D002, D004 and D005 remain rules of textual Lira. |
| Refine | D019–D025. Reuse signatures, definitions, members, calls and mutation. Add explicit source annotation state where omission has meaning. Preserve getters and setters as distinct callable members, including shared property names and setter arity. Preserve lexical versus own receivers. |
| Refine | D026–D030 and D032–D035. Test support in each direction and target. A TS round trip says nothing about Python equivalence. Strict equality cannot become loose equality. Optional access cannot become a normal read. JS addition may concatenate. A thrown arbitrary value cannot be wrapped in a new error. |
| Replace implementation assumptions | Name-derived identity, name-based builtin selection and placeholder emission cannot be the import contract. Keep D034–D037 for intentionally authored programs. Never synthesize a call to `main` for imported source. |
| Defer | Whole-project resolution, full TypeScript types, a second source language, public packages, alias experiments and a separate operations database. Revisit only when a failing example requires them. |

The [revision protocol](revision-protocol.md) remains in force. Before emitting each new construct, record the decision and [target mapping](target-mapping.md), including unsupported targets. Specify its DSL availability explicitly. Update the [matrix](keyword-matrix-v0.md), [DSL](keyword-dsl-v0.md), registry, authoring guidance and examples together when adding syntax. Keep experimental IR-only forms outside the v0 grammar until then.

## Ownership and the smallest useful contract

| Level | Owner | Deliverable |
|---|---|---|
| L0 source | Caller and Lira frontend | Original text, source identity and spans. The caller owns persistence. Keep compiler nodes inside the adapter. |
| L1 structure | Lira | Ordered declarations, statements, expressions, types, ownership and references. Retain the current module/body shape wherever possible. |
| L2 operations | Lira for facts, Recognizer for interpretation | Derive reads, writes, calls, branches, returns and captures from L1 on demand. Recognizer decides whether the evidence suggests a selector, transformer or other responsibility. No second stored IR yet. |
| L3 text | Lira for literal descriptions, Recognizer for judgments | Lira can say “Writes false to s.dirty, then returns s.id.” Recognizer can explain a classification. Pointer alone needs project placement and architecture. |

For `function combine(a, b) { return a + b }`, describe the expression as “Returns the result of a + b.” Neither arithmetic nor string formatting is established. For a returned closure, describe the captured binding separately from what runs when the closure is invoked.

### Conversion rules

1. Use the TypeScript Compiler API in a small Node module. Pin the dependency and lockfile. An in-memory, single-file Program and checker give syntax diagnostics and lexical symbol resolution without loading imports, executing source or depending on Recognizer. Using the checker avoids implementing a second lexical resolver for shadowed names. Supply a stable module key, independent of temporary paths, and preserve script versus module semantics.
2. Return an explicit result with IR, diagnostics and source metadata. Use a side table keyed by ordered structural paths for half-open UTF-16 ranges, including file identity. Represent binding links by declaration paths within this unit. Distinguish unresolved external names from local symbols. Never use compiler object IDs or offsets as canonical identity. Stability across arbitrary edits is a later problem.
3. Preserve source-specific distinctions in small, documented extensions only where needed. Emission must depend on serializable IR, including semantic extensions, never on a hidden compiler AST or spans. Keep a strict check in front of existing emitter code. Reject unknown nodes, fields carrying unsupported meaning and incomplete children. No automatic Python or DSL fallback.
4. On invalid syntax or unsupported semantics retain L0, report a stable code, syntax kind, reason and exact range, and block emission of the unit. Do not silently drop siblings, modifiers, type syntax, directives or operators. Unknown external references can survive as references with a diagnostic. Report them separately from syntax failures. Only discard ordinary trivia for comparison.
5. For the shared subset print canonical DSL, parse it through `reviewSource` and compare semantic structure. Use existing syntax and preferred spellings. Refuse unrepresentable fields. Distinguish an explicitly authored DSL default from TS inference. Test equivalent typed inputs from both frontends to guard against a TS-only model.

See [the frozen compiler environment and per-case baselines](compiler-environment.md).

## Evaluation set

Use **28 unchanged target rows** selected from the pinned catalog. Read [fixtures](https://github.com/mmilad/recognizer/blob/bbf4ad7a273a1864d4f4904caf9e37d7a1528d8d/catalog/fixtures.mjs) and [roles](https://github.com/mmilad/recognizer/blob/bbf4ad7a273a1864d4f4904caf9e37d7a1528d8d/catalog/roles.json) for source, ID and target only. Freeze local test inputs with provenance or use an optional local checkout for evaluation. Core tests must run without that checkout. Preserve whole snippets, including surrounding declarations. Never use role labels as translation expectations.

| Planned outcome | IDs | Evidence to check |
|---|---|---|
| Round trip (5) | `numeric`, `predicate`, `discount`, `within`, `currency` | Inferred return, precedence, boolean logic, call receiver and arguments |
| Round trip (3) | `reader`, `balance`, `default-user` | Instance state, static method and construction |
| Round trip (4) | `mutation`, `reset-and-read`, `publish`, `route` | Writes versus reads, call order, branch and early return |
| Round trip (3) | `opaque`, `unresolved`, `async` | Untyped parameters, unresolved callee, async without synthetic return type |
| Round trip (2) | `getter`, `setter` | Accessor kind, receiver and body |
| Round trip (3) | `make-adder`, `to-names`, `clamp` | Capture of n, nested map callback, nested calls |
| Explicitly blocked initially (4) | `canonical`, `shadow`, `branches`, `read-async` | Chained call receiver, standalone block scope, strict equality, await |
| Explicitly blocked initially (4) | `current-user`, `deliver`, `capture`, `fail` | Optional chaining, try/catch, nested ordinary function with typed this, never and throw Error(message) |

These were the targets fixed before implementation. The results are recorded separately. Add independent controls for typed returns and explicit void, a constructor and interface, a getter/setter pair, shadowed names, lexical this, a local function named print, malformed input, and unsupported syntax inside otherwise valid code. Include at least one successful shadowing check within supported nested arrows.

## Implementation order

1. **First end-to-end test.** Pin local tooling and make runtime tests reproducible offline after install. Add the strict validation boundary and one typed addition example shared by the DSL and TS. Then test `numeric` with its omitted annotation. Check expected IR, mutate addition to subtraction, regenerate from JSON alone and verify changed output. Stop to revisit the model if these require a parallel AST.
2. **Existing structure.** Add the first 15 positive rows, one construct at a time. Use scope-aware references, spans and explicit diagnostics from day one. Add unsupported cases alongside supported ones. Keep old goldens intact.
3. **Accessors and closures.** Add the final five positives, with decision and mapping rows first. Check that the callback in `to-names` binds its own parameter and that the inner function of `make-adder` captures the outer parameter. Keep unsupported targets blocked.
4. **Text and facts.** Print the shared DSL subset, compare after reparsing, and render deterministic descriptions from ordered operations. Start with the typed addition, a mutation, an accessor, a closure and an ambiguous expression. Assert that facts exclude nested executions from the parent.
5. **Report.** Run the full matrix twice without network access. Report each input, semantic differences, diagnostic locations, supported outputs and limitations. Decide separately whether chained access, strict comparisons, await, exceptions and richer scope should enter the next slice.

### Acceptance checks

- For each of the 20 positives, parse TS, check independent expected facts, serialize and reload IR, emit TS, reparse with the same module key and compare. Compare ordered nodes, literal values, types and omission, modifiers, operators, control flow, call targets and arguments, receiver and binding/capture edges. Ignore only trivia, source locations and incidental IDs after resolving references. Retain grouping that changes evaluation.
- Formatting variants must compare equal. Deliberate changes to an operator, call order, binding, accessor kind or receiver must compare unequal. A stable round trip alone could conceal a loss on the first parse.
- Check emitted syntax and type-check self-contained controls. For incomplete snippets compare against original unresolved symbols and reject new errors. Run only trusted local controls for observable behavior, including the IR edit. Structural equality is evidence for this subset, never a proof of general equivalence.
- All eight negative cases retain their input and produce specific diagnostics with no generated program. A new success requires explicit positive assertions and a documented change to expectations. Neither refusal nor raw-source replay counts as a conversion.
- Run the existing registry, examples, all golden comparisons and both runtime apps. Require no unexplained diffs. Record DSL and description coverage separately from TypeScript coverage.

**Approved under D038.** Allow a source construct to round-trip through Lira and TypeScript while DSL or Python explicitly reports it as unsupported. Requiring all three outputs from day one would postpone accessors and closures and test a much narrower hypothesis.
