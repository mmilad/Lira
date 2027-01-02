# Decision Log

Format:

- **Status**: `accepted` | `rejected` | `deferred` | `superseded`
- **Scope**: usually `v0`
- **Date**: ISO date
- **Decision** / **Rationale** / **Follow-up**

---

## D001 — Canonical IR is the contract

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Canonical IR is the compatibility boundary. Textual `.lira` is one frontend.
- **Rationale**: Backends and tools must not depend on source spelling or modifier order.
- **Follow-up**: Parser and backends consume IR later; not in this phase.

## D002 — Keep `define` as declaration operation

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Declarations use `define` (`define class User`).
- **Rationale**: Gives producers a strong operation token and keeps declarations structurally similar.
- **Follow-up**: May revisit with SLM measurements later; aesthetics alone are not enough to remove it.

## D003 — Flexible modifier order, normalized IR

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Source may accept flexible descriptor order before the kind/name; IR stores unordered semantic flags.
- **Rationale**: Forgiving input for producers; strict output for tools.
- **Follow-up**: Formatter may later rewrite to one canonical source order.

## D004 — Kind before identifier

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Declaration kind must be known before a bare keyword-shaped token can become the identifier.
- **Rationale**: Prevents ambiguity such as `define export method` where `export` could be modifier or name.
- **Follow-up**: Escaped identifiers deferred until a real ambiguity forces them.

## D005 — Indentation owns children

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Child ownership is structural via indentation. Adjacent declarations are siblings unless indented.
- **Rationale**: Scope must not be inferred from “previous declaration stays open.”
- **Follow-up**: Braces / `end` blocks deferred.

## D006 — `export` is module-scope semantics

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: `export` means the declaration belongs to the module public API. Valid only in exportable/module scope.
- **Rationale**: Class members use visibility, not module export. `export` is not “emit the word export.”
- **Follow-up**: Default export semantics deferred.

## D007 — Visibility is member-scope only

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: `public` / `protected` / `private` are valid only on members inside a type scope.
- **Rationale**: One generic scope rule beats a giant keyword-pair table.
- **Follow-up**: Backend strength of mapping (`exact` / `compatible` / etc.) comes later.

## D008 — Import aliases bind to previous item

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: `as` binds only to the immediately preceding import item unless an explicit group/namespace form is used.
- **Rationale**: Removes ambiguity in `import a, b, c as x from "pkg"`.
- **Follow-up**: Namespace import uses `import all from "pkg" as x`.

## D009 — Method vs function via scope

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: `define method` is valid only inside a type scope. Top-level callables use `define function`. Loose top-level `method` is invalid.
- **Rationale**: Keeps producer intent explicit while still using scope for ownership.
- **Follow-up**: Canonical IR may still use a shared callable shape with a scope field later.

## D010 — Keyword matrix has no silent maybes

- **Status**: accepted
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: Every v0 kind×modifier cell is `allowed`, `invalid`, or `deferred`.
- **Rationale**: Validator and skill need hard rules.
- **Follow-up**: Expand only through revision protocol.

## D011 — Backends deferred

- **Status**: superseded
- **Scope**: v0
- **Date**: 2026-08-10
- **Decision**: No TypeScript/Python/PHP transpiler work in this phase.
- **Rationale**: Keyword→DSL clarity first; compilers must not invent missing semantics.
- **Follow-up**: Superseded by **D018** — after the corpus + skill trial stabilized the surface, TypeScript and Python emitters landed in the golden test pipeline. Emitters must still follow [target-mapping.md](target-mapping.md) and never invent missing semantics.

## D012 — Interface / contract naming

- **Status**: superseded
- **Scope**: post-v0
- **Date**: 2026-08-10
- **Decision**: Not part of keyword→DSL v0 surface.
- **Rationale**: Superseded by D019 (`interface` promoted).
- **Follow-up**: See D019.

## D013 — Default import/export

- **Status**: deferred
- **Scope**: post-v0
- **Date**: 2026-08-10
- **Decision**: Default import/export not in portable v0 core yet.
- **Rationale**: Targets disagree; named exports are enough for the keyword experiment.
- **Follow-up**: Document as extension or later core after named forms stabilize.

## D014 — Escaped identifiers

- **Status**: deferred
- **Scope**: post-v0
- **Date**: 2026-08-10
- **Decision**: No backtick / `name` escape hatch in v0.
- **Rationale**: Kind-before-name should make escapes rare.
- **Follow-up**: Add only if real ambiguity appears in corpus/skill trial.

## D015 — Expression and control-flow completeness

- **Status**: superseded
- **Scope**: post-v0
- **Date**: 2026-08-10
- **Decision**: Full expression/operator/control-flow DSL is outside this experiment.
- **Rationale**: Partial supersession by D019–D025 (mini expression + call/return). Full control-flow still deferred.
- **Follow-up**: `if`/loops/try remain out of scope.

## D019 — F1 Callable signatures + return

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Functions/methods support `(name: type)` params, optional `-> type`, and body `return` / `return <expr>`.
- **Rationale**: First executable slice for the test pipeline.
- **Follow-up**: Tests under `test/lira_scripts/shared/features/f1_return/`.

## D020 — F2 variable / constant + assign

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Keep `variable` / `constant` keywords. Init with `= <expr>`. `assign name = <expr>` rebinds variables (semantic intent; Python does not enforce const).
- **Rationale**: Avoid “let-like” wording; emit TS `let`/`const`.
- **Follow-up**: Soft enforcement of assign-to-constant can tighten later.

## D021 — F3 mini expressions

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Expressions are literals, name refs, and member chains (`a.b.c`). No operators yet.
- **Rationale**: Enough for returns, inits, and call args.
- **Follow-up**: Operators later.

## D022 — F4 call / construct

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Explicit `call callee(args)` statements and `construct Type(args)` expressions. Callee may be `obj.method`.
- **Rationale**: No bare `foo()` sugar; keeps IR unambiguous.
- **Follow-up**: Feature tests in `f4_call_construct`.

## D023 — F5 member completeness

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Public/private/static combinations on methods/properties; property defaults via `= <expr>`.
- **Rationale**: Hardens class member surface already started in keyword v0.
- **Follow-up**: Matrix cells remain authoritative.

## D024 — F6 constructor

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `define constructor(params)` only inside class; body may `set this.x = ...` and `return`. Emit TS `constructor` / Python `__init__`.
- **Rationale**: Explicit construction, not inferred `new`.
- **Follow-up**: Feature tests in `f6_constructor`.

## D025 — F7 interface

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `define interface` with method members (no bodies). Classes may `implements`. Emit TS `interface` / Python `Protocol`.
- **Rationale**: Needed for portable ports (e.g. NoteStore). Supersedes D012.
- **Follow-up**: Feature tests in `f7_interface`; notes_app uses interface store.

## D026 — Target mapping table

- **Status**: accepted
- **Scope**: project
- **Date**: 2026-08-10
- **Decision**: Maintain [target-mapping.md](target-mapping.md) as the contract for Lira→TS/Python mappings with strength `exact` / `compatible` / `unsupported`. Emitters must follow the table; new type concepts need a row before emit.
- **Rationale**: Concepts like `interface`, `constant`, and `private` vary by language; documenting strength beats pretending equivalence.
- **Follow-up**: Add a PHP column only when a third emitter is introduced.

## D027 — F9 operators

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Portable ops: `* /`, `+ -`, comparisons, `and`/`or`/`not`, unary `-`. No `===`, no `&&`/`||` spellings in Lira.
- **Rationale**: Language-neutral keywords; TS emitter maps boolean ops to symbols.
- **Follow-up**: `test/lira_scripts/shared/features/f9_operators/`.

## D028 — F10 if / else

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `if <expr>` / optional `else` with indentation bodies. No `else if` sugar; nest instead. Only inside callable (or nested if) bodies.
- **Rationale**: Minimal control flow for real app logic in the pipeline.
- **Follow-up**: `test/lira_scripts/shared/features/f10_if/`; assign-to-constant rejected in parser.

## D029 — F12 collections (list / map / index)

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: Portable containers use `list[T]` / `map[K, V]` types; literals `list(...)` and empty `map()`; index get/set via `a[i]`. Emit TS `T[]` / `Record<K,V>` and Python `list[T]` / `dict[K,V]`. No map-entry sugar or nested maps in v1. Expression keywords `list`/`map` remain valid as member names after `.`.
- **Rationale**: Notes-style apps need real collections without adopting target-specific spellings in source.
- **Follow-up**: `test/lira_scripts/shared/features/f12_collections/`; mapping rows in [target-mapping.md](target-mapping.md).

## D030 — F13 for-in

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `for name in <expr>` with indentation body; IR `{ op: "for", name, iterable, body }`. Emit TS `for (const name of …)` / Python `for name in …`. Illegal at module top level. No `while` / `break` / `continue` in this slice.
- **Rationale**: Iteration is the missing piece after collections for portable service logic.
- **Follow-up**: `test/lira_scripts/shared/features/f13_for/`; illegal case `examples/v0/illegal/for-outside-callable/`.

## D016 — `module` is the portable unit

- **Status**: accepted
- **Scope**: project
- **Date**: 2026-08-10
- **Decision**: Keep `module` as a first-class semantic boundary in DSL and IR. It is not TypeScript/ESM syntax; backends map it into each target’s module/package model.
- **Rationale**: Cross-language compilation needs a stable ownership/export unit. Examples like `module demo` are the start of that contract, not decoration.
- **Follow-up**: Document per-backend mapping notes when the first transpilers land (file layout, public exports, naming).

## D017 — Max three initial transpilers to define the API

- **Status**: superseded
- **Scope**: project
- **Date**: 2026-08-10
- **Decision**: Build at most three initial backends — TypeScript, Python, PHP — to force a shared `compile(ir, options)` API.
- **Rationale**: Superseded by D018 — prefer committed idempotent test pipeline over a product backend API for now.
- **Follow-up**: See D018.

## D018 — Committed idempotent test pipeline

- **Status**: accepted
- **Scope**: project
- **Date**: 2026-08-10
- **Decision**: Use `test/lira_scripts/**/*.lira` → `test/lira_dsl/<name>.json` → `test/lira_output/<target>/**/<name>.<ext>` with committed goldens. `npm run generate` writes; `npm test` re-runs and diffs. No SLM loop required; logic must stay idempotent. Initial emit targets: `ts` and `py` (PHP later if needed).
- **Rationale**: Retestability matters more than a formal backend package right now. Multi-target emit still pressures portable IR without inventing a product API early.
- **Follow-up**: Grow scripts under `test/lira_scripts/`; keep illegal keyword cases in `examples/v0/illegal/`. Superseded in layout detail by D031 (scope folders).

## D032 — F14 nullable types (`T?`)

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-11
- **Decision**: Trailing `?` marks nullable types as `{ kind: "nullable", inner }`. Emit TS `T | null` / Python `T | None`. Null checks use `== null` / `!= null`. This is not general union syntax.
- **Rationale**: Honest “absent” values for `get`/`load` without opening the full union design surface.
- **Follow-up**: `test/lira_scripts/shared/features/f14_nullable/`; notes_app `NoteStore.get -> Note?`.

## D033 — F15 throw

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-11
- **Decision**: `throw <string>` in callable/nested bodies. IR `{ op: "throw", value }`. Emit TS `throw new Error(...)` / Python `raise Exception(...)`. Illegal at module top level. No `try`/`catch` in this slice.
- **Rationale**: Fail-closed portable error for missing entities and invalid input.
- **Follow-up**: `test/lira_scripts/shared/features/f15_throw/`; illegal `examples/v0/illegal/throw-outside-callable/`.

## D031 — Script target scopes (folders)

- **Status**: accepted
- **Scope**: project
- **Date**: 2026-08-11
- **Decision**: Scripts live under `test/lira_scripts/{shared,ts,py}/…`. Scope selects emit targets (`shared` → all languages; `ts`/`py` → that language only). Goldens strip the scope segment (`shared/xy.lira` → `lira_dsl/xy.json` + `lira_output/{ts,py}/xy.*`). Post-scope paths must be unique across scopes. Keyword correctness is an authoring rule, not a pipeline gate.
- **Rationale**: Some demos cannot be portable (e.g. target-native map/reduce patterns); scopes keep the pipeline honest without inventing a shared/ tree under dsl/output.
- **Follow-up**: Add further language folders when emitters land; optional later probe of “which languages can emit this script.”

## D034 — F16 print (portable output)

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `call print(expr)` maps to `console.log` / `print`. No bare `print(...)` sugar in Lira source.
- **Rationale**: Runnable apps need observable output for cross-target parity tests.
- **Follow-up**: `test/lira_scripts/shared/features/f16_print/`.

## D035 — F17 append (portable list growth)

- **Status**: accepted
- **Scope**: executable-dsl
- **Date**: 2026-08-10
- **Decision**: `call append(list, item)` maps to `push` / `append`. Index assignment on empty Python lists is not portable.
- **Rationale**: In-memory stores need list growth without target-specific APIs in Lira source.
- **Follow-up**: `notes_app` and `api_service` memory stores.

## D036 — Program entry (`main`)

- **Status**: accepted
- **Scope**: executable-dsl + emitters
- **Date**: 2026-08-10
- **Decision**: `define export function main` in `main.lira` triggers entry bootstrap: TS appends `main();`, Python adds `if __name__ == "__main__": main()`.
- **Rationale**: Multi-module apps need a runnable entry without a separate harness file per target.
- **Follow-up**: `notes_app/main.lira`, `api_service/main.lira`; runtime parity in `tools/lira_runtime.mjs`.

## D037 — Python relative imports + forward refs

- **Status**: accepted
- **Scope**: emitters
- **Date**: 2026-08-10
- **Decision**: Lira `import X from "./module"` emits `from .module import X` in Python. All Python modules emit `from __future__ import annotations` for forward references (e.g. `createEmpty() -> Note`).
- **Rationale**: Emitted multi-file apps must import and run as packages.
- **Follow-up**: M1 compile/run gate; `api_service` runtime parity.

## D038 — Evaluate source input alongside the DSL

- **Status**: accepted
- **Scope**: LIRA-001 experiment, separate from keyword v0
- **Date**: 2026-12-17
- **Decision**: Approved 2026-12-17. Evaluate a TypeScript frontend against the existing canonical IR, with explicit per-output support checks and source diagnostics. Keep role classification and architectural recommendations outside Lira.
- **Rationale**: D001 already allows multiple frontends. In the surveyed corpus, 150 of 156 callable targets omit a return annotation. The existing void default cannot safely describe those inputs. Test the smallest extension before widening the portable language.
- **Impact**: TypeScript, Python and DSL support may advance independently. D016, D018, D019, D026, D031 and D034–D037 remain in force. No new syntax, target mapping or v0 behavior approved here.
- **Follow-up**: Use [the plan](lira-001.md) and [compiler environment](compiler-environment.md). Record the outcome and update affected contracts before introducing each new form.

## D039 — Source annotations, bindings and safe emission

- **Status**: accepted
- **Date**: 2026-12-17
- **Scope**: LIRA-001 experimental API
- **Decision**: Reuse module/body IR with module.sourceKind (script or module), null for an omitted TS parameter type or return annotation, and explicit void for a declared void result. Missing returns in legacy IR retain their old default. Use structural paths for lexical reference edges and spans. The source frontend is strict about syntax it cannot represent.
- **Rationale**: Omitted annotations are common and the old default loses meaning. Bindings must survive renumbering. Strict TS emission reparses candidate output and rejects mismatched structure before returning any code. Diagnostics for pre-existing type gaps are tracked separately.
- **Follow-up**: Preserve v0 syntax and goldens. See [compiler configuration](compiler-environment.md).

## D040 — Accessors and lexical functions in the source experiment

- **Status**: accepted
- **Date**: 2026-12-17
- **Scope**: experimental IR only
- **Decision**: Model getters and setters as separate callable members with the same property name allowed. A setter has exactly one plain parameter and no result annotation. A getter has zero parameters. Represent arrows as lambda expressions with lexical receiver and explicit expression or statement body. Bind free local references to declarations by structural path.
- **Rationale**: Reading a getter can execute code. A method, field and getter have different invocation behavior. A nested arrow shares its outer receiver and has its own parameters. These distinctions are needed by both output and inspection.
- **Follow-up**: No keyword or modifier additions to DSL v0. Python and DSL must report these forms as unsupported until separately mapped.

## D041 — Refuse incomplete emitter output

- **Status**: accepted
- **Date**: 2026-12-17
- **Scope**: both internal backends and source API
- **Decision**: Reject unhandled node kinds and invalid portable builtin arity. Reject raw Python namespace import output until there is a supported package mapping. Source units must go through the checked API for Python. No extra entry call for imported programs.
- **Rationale**: An ignored argument can have side effects. A placeholder comment or invalid quoted Python module path cannot preserve a program. D034 and D035 specify one and two arguments respectively. This changes previously unsafe fallback behavior without revising any committed golden.

## D042 — Uninitialized properties

Accepted 2026-12-17 for LIRA-8. An untyped property without an initializer is a declaration. Python uses an annotation with object and TypeScript uses unknown for authored Lira. Python no longer reads an unbound name during class definition. Neither target needs an invented default. Access before assignment has no portable guarantee. TypeScript source imports retain omitted annotations and their original diagnostics.

The mixed and user_service TS and Python goldens intentionally change. The original snapshots encoded a class-body name lookup in Python and implicit any in strict TypeScript. Typed fields and fields with initializers keep their existing mappings.

## D043 — Check known Lira return types before generation

Accepted 2026-12-17 for LIRA-9. A number function returning a string previously passed review and failed strict TypeScript compilation. Reject provable mismatches at the return expression with expected and actual type, one-based line and column and code `return-type-mismatch`. Check the enclosing callable through branches and loops. Preserve nullable results and the legacy void default.

The check is deliberately partial. Unknown call results, member resolution, general scope validation and flow narrowing remain separate work. TS source analysis continues to report original diagnostics even when no valid DSL translation exists.

## D044 — Select validation by input language

Accepted 2026-12-17 for LIRA-11. The [path comparison](lira-10-baseline.md) showed that requiring a TypeScript round trip for authored Lira rejected supported programs on both backends. Validate portable IR by printing and reparsing Lira before target generation. A backend can still refuse a particular mapping. Preserve the checked TS re-import and narrow Python policy for units with module.sourceKind, including serialized units.

This refines the experimental importDSL result. It now matches normalized Lira JSON, with derived IDs and no synthesized TypeScript module marker. The frontend comparison test checks the same body after removing incidental IDs and separately checks TS module kind. Serialized results from the earlier experiment with sourceKind stay on the checked path. Reparse original Lira to obtain the portable profile. TypeScript's omitted annotations remain distinct from Lira defaults.

An entry call requires an explicit option and an exported main in authored Lira. The fixture pipeline selects this option only for main.lira. The playground never selects it. Generated text alone is no guarantee of type safety or equivalent runtime behavior.

## D045 — Initialize instance properties on each object

Accepted 2026-12-18 for LIRA-16. A two-instance control exposed shared Python lists and maps. Move non-static field initializers into the constructor in declaration order before its statements. Synthesize a constructor if necessary. Static defaults remain class attributes and D042 still covers fields with no initializer.

Reject Python generation when this would override a base initializer, conflict with an explicit __init__ member or capture a constructor-local name. Update the two memory stores, the API service and Account snapshots. Record native arithmetic, equality and truthiness limitations in [target mapping](target-mapping.md#behavior-measured-by-lira-16).

## D046 — Resolve authored names by lexical scope

Accepted 2026-12-18 for LIRA-13. A branch declaration used to change the parser's knowledge of the surrounding function. Resolve bindings after structural parsing. Keep line metadata outside the IR. Resolve imports and module declarations together, then use a scope for each callable, branch and loop. Reject unresolved references, same-scope duplicates, premature local reads, invalid rebinding and known type mismatches before emission.

This replaces the streaming type table used for D043. The check is partial. Inherited and external members, uninitialized fields, collection contents and control-flow narrowing still require separate analysis. TypeScript input continues to use its original compiler diagnostics. The Python backend refuses block shadowing and global rebinding until these have an explicit mapping. The append arity test now declares its arguments so it still reaches both backends.

## D047 — Version the exchange document

Accepted 2026-12-18 for LIRA-14. Wrap persisted IR in a versioned JSON document on explicit request. Keep the legacy payload, golden files, CLI ir output and playground preview compatible. Validate both input forms by the same profile-specific structural checks. Restrict replaceable IDs to derived string fields. Recompute compiler facts and keep source text separate. See the [v1 contract](../ir-contract.md) for migration and diagnostics.

## D048 — Keep import diagnostics separate from output failures

Accepted 2026-12-18 for LIRA-15. Add a common issues array alongside the parser errors and unchanged compiler baselines. Preserve original compiler codes, separate blocking failures from pre-existing diagnostics, and attach source ranges or IR paths when available. Keep JSON input alongside any reconstructed source. See the [diagnostic contract](../ir-contract.md#diagnostic-contract).

The CLI now writes a single JSON issue list on stderr so a target refusal and input diagnostics can be read together. The playground selects known input ranges on explicit generation. Incomplete source can still be analyzed. A target that cannot preserve a program returns no partial code.

## D049 — Synchronous conversion API with optional source analysis

Accepted 2026-12-18 for LIRA-17. Use the [conversion contract](../conversion-api.md) for a portable root entry and a TypeScript-enabled entry. Retain the M5 compile call, return the existing issues contract, and define convert as parse followed by generation. One module can produce several independent files. Failed targets never return partial code. The library does no file I/O for input or output. The CLI owns those operations.

## D050 — Check the runtime incrementally

- **Status**: superseded
- **Scope**: project
- **Date**: 2026-12-18
- **Decision**: Accepted 2026-12-18 for LIRA-18. Maintain discriminated IR unions in api/ir.d.mts. Use strict TypeScript checking on selected JavaScript modules. The expression renderer uses an exhaustive switch. A test extends the union in memory and requires a compile error at the missing branch. No fixture output changes.

Declaration files alone can drift away from runtime behavior. The pilot checks the real visitor while preserving direct ESM execution in Node and the browser worker. A full TypeScript source migration would require JS emission for browsers, generated package assets and either a build or a second authoring path. These costs can wait. Ship declarations next to the JS modules and verify the installed consumer.

Extend checking in order to the operations visitor, statement emitters, source adapter and parser. Keep negative type controls alongside runtime goldens. Revisit emitting JS from TypeScript when several modules need the same annotations or the package needs a build for another reason.
- **Rationale**: The incremental declaration-file path kept Node and the playground worker on authored ESM with no emit, at the cost of a second hand-written type surface.
- **Follow-up**: Superseded by **D130** after milad accepted LIRA-333 on 2027-01-01. Keep the missing-variant compile-error control. Authoring, pack emit and playground serve now follow D130.

## D130 — Author Lira in TypeScript and emit for pack and serve

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-01
- **Decision**: Lira is authored as TypeScript. Source modules use `.mts` with explicit `.mts` specifiers. The repository `tsconfig.json` typechecks Lira and never feeds `compileUnit` or `resolveProject`. Packed artifacts are staged emit of `.mjs` plus generated `.d.mts` through an explicit pack script, with no prepack hook and no committed generated JavaScript. Local playground serve transpiles TypeScript in memory so a manual build is unnecessary. The isolated input compiler host stays frozen: user TypeScript is still compiled as virtual `input.ts` with the pinned ES2022 library only. Campaign work lands on `ts-source`; `develop` receives one campaign pull request after `npm test`, package, playground and typecheck pass. GitHub exact integration stays `workflow_dispatch` (LIRA-364). No npm publish during the campaign.
- **Rationale**: milad accepted LIRA-333 on 2027-01-01. D050 deferred a TypeScript source migration because emit, pack and a second authoring path looked more expensive than hand-written declarations. Those declarations can drift from runtime, and the repository now needs one typed source of truth. On-the-fly serve emit and staged pack emit replace D050's no-emit constraint without changing how foreign TypeScript is parsed.
- **Follow-up**: LIRA-336 still records the written `.mts` specifier policy and `@types/node` verification-gate succession. LIRA-337 owns serve transpile. LIRA-338 owns pack emit. LIRA-340 is the first public `.mts` conversion. LIRA-352 updates architecture and conversion docs. Keep `compiler.mjs` input-host options unchanged.

## D131 — Reader residue stays temporary and blocks allowJs removal

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-01
- **Decision**: `tools/bidirectional/import.mjs` and `tools/bidirectional/reader-strict-proofs.mjs` are temporary reader residue under LIRA-341 option 2. `reader-strict-proofs.mjs` is not a permanent JavaScript exception. LIRA-353 gets no allowlist entry for it. When the residue is converted, `reader-strict-proofs.mjs` becomes several strict `.mts` modules split by proof family, not one large file.
- **Rationale**: Lead decision 2027-01-01 after LIRA-354. Keeping the 2500-line proof module as JavaScript unblocked the extract, but a permanent exception would leave authored JavaScript in the reader and break the small-files rule.
- **Follow-up**: Convert the remaining `import.mjs` residue and split `reader-strict-proofs.mjs` by proof family before LIRA-353 removes `allowJs`. LIRA-348 remains the mechanical tools conversion and does not absorb this split.

## D132 — The import.mjs re-export is temporary and blocks the authored-mjs ban

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-01
- **Decision**: `tools/bidirectional/import.mjs` may remain for now as a compatibility re-export of `import.mts`. It contains no logic. Pinned receipt gates still import that historical path and must keep working. Like `reader-strict-proofs.mjs`, it is not a permanent exception. LIRA-353 gets no allowlist entry for it, and the re-export must not grow.
- **Rationale**: Lead decision 2027-01-01 after #512. Deleting the historical path would break pinned gate blobs. Keeping logic in that file would recreate the reader residue.
- **Follow-up**: Before the `.mjs` ban, the gates have to be resolved. Either they import the staged sibling or the generated output, or they get re-pinned with their own decision entry. D134 selects re-pinning with a decision entry.

## D133 — Modules over about 400 lines are split by responsibility

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-01
- **Decision**: Every authored module over about 400 lines is split by responsibility. KEEP is allowed only with a concrete technical reason recorded here, such as a pinned or frozen gate blob that must stay byte-identical. Cohesive ownership, or the fact that two files already have separate owners, is not enough. Separate owners may still be split internally. `tools/semantics/flow.mjs` and `tools/semantics/init_order.mjs` stay KEEP because each is already under that limit and owns one helper. No audited module over about 400 lines is KEEP: none of those current files is a frozen gate blob. Historical receipt pins name old commits and do not freeze the current tree. `tools/ts_variant_review.mjs` checks the blob of the commit under review, so a later split can be re-pinned through LIRA-351.
- **Rationale**: Lead review of #513 on 2027-01-01. The first LIRA-355 audit kept `lira_semantics.mjs`, `ts_variant_evidence.mjs`, `native-project.mjs` and `project.mjs`, and left out other oversized reader modules. That contradicted the small-file rule.
- **Follow-up**: LIRA-356 through LIRA-362 and the new split tickets carry the revised audit. LIRA-348 converts remaining modules only after those splits, except a file the audit leaves as a plain conversion.

## D134 — Re-pin compatibility shims and ratchet `@ts-nocheck`

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-02
- **Decision**: Compatibility shims are retired by re-pinning with a decision entry. A loader and an import map are rejected. Staged pack output stays the package story and is not the checkout receipt tree. Unpinned callers move to `.mts` first, in LIRA-349, LIRA-350, or a small LIRA-351 slice; a shim with no remaining unpinned caller is deleted in that same pull request. The seven current gate pins are re-pinned in one LIRA-351 ticket, and that same change converts and splits `tools/ts_project_gate.mjs` and `tools/ts_feature_receipts.mjs` to about 400 lines and refreshes the current `package.json` and lockfile pins. Historical pins stay unchanged, and evidence history is not rewritten. Pinned fixtures move later, in their own LIRA-351 ticket, through a receipt-manifest successor. D130 is not amended. `tools/bidirectional/compiler.mjs`, `tools/bidirectional/platform.mjs` and `tools/bidirectional/equal.mjs` stay the documented exceptions because of D130. The `tools/lira.mjs` bin stays until the bin path changes, and that is recorded as an exception too. LIRA-353 ends with exactly this list. `@ts-nocheck` is a transition only. LIRA-390 adds a ratchet so the file count may not increase and every removal pull request must lower it. LIRA-391 removes the pragma, split by area into pull requests of about 10 files. LIRA-349 and LIRA-350 may not add a new `@ts-nocheck`. If a module cannot be typed, work stops and the lead is told.
- **Rationale**: Lead decision 2027-01-02 after LIRA-389. Receipts execute the current checkout, hash fixture and gate blobs, and refuse inherited loader options. A loader would run a different module graph from the bytes the receipt records. Re-pinning keeps historical commits readable and makes the current tree name the files it runs. The lead also found that `@ts-nocheck` had spread during the conversion, including in #526 and #530, while the campaign allows it only as a transition.
- **Follow-up**: LIRA-390 lands the ratchet before LIRA-349. LIRA-391, split into LIRA-392, LIRA-393 and LIRA-394, removes the pragma before LIRA-353. The gate re-pin and the fixture successor stay under LIRA-351. Every campaign report lists the `@ts-nocheck` count next to the shim count.

## D136 — Land the fixture-path successor before native API conversion

- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-02
- **Decision**: LIRA-400 pauses. LIRA-395 lands first, scoped to what test conversion needs: a fixture-path successor manifest lets matrix evidence resolve a historical code SHA through the path recorded for that SHA, so catalog and evidence paths can move from `.mjs` to `.mts`. Historical blobs stay unchanged. `test/bidirectional/closure.test.mjs` is removed, and matrix evidence plus concept navigation point at `test/bidirectional/closure.test.mts`. No temporary `.mjs` compatibility entry may exist only to keep a test literal findable. The gate re-pin and package pins stay in their own LIRA-351 ticket. After LIRA-395 merges, LIRA-400 converts all 42 native API tests with no compatibility entries.
- **Rationale**: Lead decision 2027-01-02 after #538. Matrix validation reads the named test from the historical commit at the catalog path. A rename without a successor either breaks that lookup or forces a live compatibility file. The successor keeps historical evidence readable and lets later conversion slices move paths without those files.
- **Follow-up**: LIRA-395 is the next pull request from `ts-source` `44845a0`. LIRA-400 resumes only after that merge. Pinned fixtures, playground shims, gate re-pin and package pins stay outside this successor slice.

## D135 — Split LIRA-350 test conversion into strict slices


- **Status**: accepted
- **Scope**: project
- **Date**: 2027-01-02
- **Decision**: LIRA-350 does not land the 221-file test rename in one pull request. LIRA-396 (350a) lands infrastructure only: `tools/ts_feature_matrix.mts` accepts both `.test.mjs` and `.test.mts` fixture paths with the same safety checks, blob-pinned fixtures stay `.mjs`, shared test helper types live at their source, and `tsconfig.tests.json` covers already-converted test `.mts` files under strict checking with zero errors. Later slices convert tests by directory: LIRA-397 helpers, LIRA-398 root/review/browser/consumers/fixtures, LIRA-399 bidirectional, LIRA-400 native API, LIRA-401 strict API, LIRA-402 remaining ordinary API, LIRA-403 plugin/typescript/p0 API. Each conversion slice stays strict-clean, adds no `@ts-nocheck`, uses no blanket `any` casts, and keeps files near 400 lines. The 27 blob-pinned fixtures stay untouched until LIRA-395. If the concept-contract digest changes only because catalog paths move from `.mjs` to `.mts`, that path-only change may update the stable contract in the same pull request. Any other contract change stops the slice.
- **Rationale**: Lead decision 2027-01-02. A single rename produced thousands of strict errors, a fixture-extension refusal, and a concept-contract digest change. Slices keep each pull request reviewable and strict-clean. Path-only catalog updates are mechanical consequences of the rename, not semantic inventory changes.
- **Follow-up**: LIRA-396 lands first. Conversion slices follow one pull request at a time. LIRA-395 still owns the pinned-fixture successor, including `playground/preview.mjs` and `playground/typescript.mjs`.

## D051 — Validate data at the public boundary

Accepted 2026-12-18 for LIRA-19. Use one synchronous conversion implementation with an optional checked source adapter. TypeScript 5.9.3 is an exact optional package dependency. The source entry checks its version so an unrelated compiler cannot silently change the baseline. The portable entry accepts only authored Lira and portable JSON.

Testing the exchange boundary exposed malformed decimals that became NaN and signed zero literals that JSON.stringify changed to zero. Reject these numeric tokens at parse time. Direct IR validation also rejects lossy JSON representations. This deliberately tightens input validation without changing the existing fixture outputs.

## D052 — Verify a local scoped alpha before release

Accepted 2026-12-18 for LIRA-22. Use @mmilad/lira 0.1.0-alpha.0 as a local ESM candidate. Node 24.x is the initial tested line. Use pre-release increments for incompatible experiments. The exchange version remains independent. Retain private true and ship only runtime modules, declarations, the CLI, license and usage documents. No registry ownership or publication is implied.

## D053 — Accepted programs must be sound where the module can prove it

Accepted 2026-12-18 for LIRA-42 after the [December review](review-2026-12.md). Supersedes the "deliberately partial" scope of D043 and D046 for everything provable from one module.

Reject a program when its own declarations prove that strict TypeScript would fail, or that TypeScript and Python would behave differently. Declarations from imports stay unknown and are never guessed. New issue codes: `unresolved-type`, `unresolved-member`, `inaccessible-member`, `argument-count-mismatch`, `argument-type-mismatch`, `missing-return`, `missing-implementation`, `abstract-instantiation`, `invalid-construct`, `invalid-call`, `invalid-inheritance`, `nullable-access`, `operand-type-mismatch`, `comparison-type-mismatch`, `condition-type-mismatch`, `index-type-mismatch`, `invalid-index`, `unsupported-iteration`, `unsupported-async-call`, `unsupported-print`, `unsupported-member-value`, `missing-super-call`, `invalid-super-call`, `throw-type-mismatch`, `reserved-name`.

- Lira string literals use JSON escapes. A backslash is never dropped. Number literals accept JSON exponents.
- Names reserved by either target, or used by the emitters (`self`, `print`, `console`, `Error`, …), cannot be declared. Member names only avoid Python keywords.
- Conditions and `and`/`or`/`not` operands cannot be lists or maps. `==` cannot compare collections or different primitive types. `+` needs two numbers or two strings.
- `x != null` narrows `x` in the then branch. `x == null` narrows the else branch and, when the then branch always exits, the rest of the block. Any possibly-null write widens again. Member paths are not narrowed; copy them into a local first.
- A call to an async callable is rejected until Lira has `await` (LIRA-31), because Python would never run it.
- A constructor in a derived class must start with `call super(...)` (D057, LIRA-48).
- Interface members cannot carry visibility modifiers.
- `this.missing` now reports `unresolved-member` instead of `unresolved-name`. This is an intentional change of a documented code.
- Python output maps `../a/b` to `..a.b` and `pkg/sub` to `pkg.sub`, refuses other specifiers for Python only, and binds export aliases.

The fixture `f3_expressions/members` declared no `Note` type and relied on a documented TS2304. It now declares a local interface. The v0 corpus case `keyword-shaped-class-name` now uses `method`; the `export` spelling moved to `illegal/reserved-class-name`. `test/soundness` holds accepted programs that must compile strictly and print the same in both runtimes, and rejected programs with their expected codes.

## D054 — Lira equality is strict equality

Accepted 2026-12-18 for LIRA-47. Emit Lira `==` and `!=` as TypeScript `===` and `!==`. The TypeScript frontend maps `===` and `!==` to Lira equality and refuses loose `==` and `!=` at the operator, because coercion has no portable meaning. Python keeps `==` and `!=`. This changes every TypeScript golden that compares values and the `branches` corpus row, which now round-trips. It is an intentional breaking change of generated text; programs whose operands had the same type behave as before.

## D055 — Close the TypeScript round trip and route TS to Python through Lira

Accepted 2026-12-18 for LIRA-51. Before this change only 8 of 28 fixtures survived Lira → TypeScript → Lira, because the frontend refused the backend's own output.

- The frontend accepts named and namespace imports, `export { … }`, `T | null`, `Record<K, V>`, `{}`, `for (const x of xs)`, `throw new Error("literal")`, `extends`, `implements`, `abstract`, interface property signatures and `Promise<T>` on async callables.
- `console.log(x)` with one argument maps to the print builtin when `console` is not declared in the file. `xs.push(x)` as a statement maps to append when the checker proves `xs` is an array. Look-alikes stay ordinary calls.
- A field with neither type nor value is `name: unknown` in TypeScript in both profiles. A TypeScript implicit-any field keeps `type: null`, like an omitted parameter type (D039), so its omission and diagnostic survive.
- The Lira printer spells an explicit void result by omitting the arrow, which is the Lira default and means the same thing.
- TypeScript units reach Python by printing Lira and running the authored-Lira checks. This replaces the narrow numeric allow list from D039 (tools/bidirectional/python.mjs is removed). Python output for a TS unit is identical to Python output for the equivalent Lira.
- Refusals name the construct in the message, not only in the kind field.

All 28 fixtures and the soundness corpus now round-trip with equal IR, and their Python output through TypeScript equals direct Python output ([closure tests](../../test/bidirectional/closure.test.mjs)). The 20 positive TS catalog rows remain blocked for Lira and Python because they use omitted annotations (LIRA-25).

## D056 — Recognize every language feature through language plugins

Accepted 2026-12-18 by the owner, replacing the earlier choice between a strictly portable IR and partial trees. Lira should recognize all features of each supported language, starting with TypeScript, then Python. Each language plugin declares which shared Lira keywords it reads and writes and which language-specific keywords it adds. Constructs a plugin does not model yet are kept as opaque nodes with their original text and range, never dropped. Converting to a target is disabled with a precise error when the program uses a keyword the target's plugin lacks; the error names the keyword, node and location. A report of blocked keywords per target guides new shared keywords. Generated output keeps the D053 guarantee. Design and IR versioning follow in a new milestone; it does not need to be complete at once.

## D057 — Base constructor call

Accepted 2026-12-18 for LIRA-48. `call super(args)` is a statement with IR `{ op: "super", args }`. It is required as the first statement of a constructor in a class that extends another class, and allowed nowhere else (`missing-super-call`, `invalid-super-call`). Arguments are checked against a local base constructor. TypeScript emits `super(args);`. Python emits `super().__init__(args)`, then the field defaults, then the rest of the body, which is TypeScript's order. A derived class without its own constructor gets a Python `__init__(self, *args, **kwargs)` that forwards to the base, matching TypeScript's implicit constructor. This lifts the D045 refusal of field defaults in derived classes. The TypeScript frontend reads `super(...)` statements.

## D058 — TypeScript number meaning in Python

Accepted 2026-12-18 for LIRA-49. Python output defines two small helpers only when used. `_lira_div(a, b)` returns an int when the quotient is integral and within 2^53, so `10 / 2` prints `5` and `xs[4 / 2]` indexes as in TypeScript. `_lira_str(v)` formats booleans as `true`/`false` and numbers with ECMAScript Number-to-String rules (integral floats without `.0`, exponent thresholds 1e21 and 1e-7). `print` uses it unless the checker proves the argument is a string, so prints of imported values are wrapped. The alternative of rejecting `print` of numbers was rejected because printing numbers is basic portable behavior. The two app goldens change by the helper. Division by zero, integers beyond 2^53 and non-integral indexes remain documented divergences.

Phase 1 landed 2026-12-18: [tools/keywords.mjs](../../tools/keywords.mjs) maps every IR node and modifier to a keyword, declares the shared set, the first TypeScript language keywords and each writer's supported set, and the API disables a target with one issue per blocking keyword. `npm run report:keywords` writes [keyword-coverage.md](keyword-coverage.md). The unused vocabulary registry stays until phase 2 decides whether it becomes the keyword table.

## D059 — Opaque nodes keep unmodeled source text

Accepted 2026-12-18 for LIRA-54, implementing phase 2 of D056. The TypeScript reader no longer refuses a file because of one unmodeled construct. The smallest enclosing type, parameter, expression, statement, member or module item it cannot model becomes an opaque node `{ kind|op: "opaque", language: "ts", syntax, text }`. `syntax` is the TypeScript syntax kind, named by its real member rather than range markers such as `FirstStatement`, and refined by the operator for binary, unary and optional-chain forms. Facts recorded while trying to model the node are rolled back, so no link points into discarded IR; a name declared inside opaque text is linked as `opaque`, never as `external`.

- The TypeScript writer prints opaque text verbatim, wrapping an expression in parentheses (spread and holes excepted). The checked TS emitter still reparses its output and requires equal IR, so forged, modelable or position-dependent text is refused rather than emitted.
- Every other writer lacks `ts.syntax.*` keywords, so Lira and Python are refused with one located issue per opaque node (D056). Loose equality keeps the D054 hint.
- Exchange version 2 is written only when the IR contains an opaque node; version 1 documents keep their meaning and reject opaque nodes.
- Source directives and syntax errors still fail the whole read (directives narrowed by D096).

Breaking changes: TS inputs that used to fail with `unsupported-typescript` now import, round-trip to TypeScript and report target refusals instead. All 28 corpus rows import; the seven former refusals are kept as opaque nodes at the same source ranges. Opaque text hides references from analysis; consumers that rename must treat it as a possible use.

## D060 — Inferred result types

Accepted 2026-12-18 for LIRA-25, revising the D039 note that omitted annotations have no Lira spelling. TypeScript code usually leaves result types to inference; 15 of the 28 corpus rows were blocked for Lira and Python by that alone.

- Lira spells an inferred result `-> inferred`. The IR uses `returns: null` in both profiles, so an omitted TypeScript result and a Lira `-> inferred` are the same node and TS → Lira → TS keeps the omission. The keyword is the shared `type.inferred`. An omitted parameter or field type stays `ts.annotation.omitted`, because TypeScript reads it as `any`, which has no portable meaning.
- The checker infers the type from the return statements, never from guesses: every return must have the same type (`null` next to `T` gives `T?`), no returns gives void, and anything else is refused with `uninferable-result` (different types, value and bare returns mixed, falling off the end, empty collection literals). Results of imported calls stay unknown, as everywhere else (D053).
- Inference runs in silent passes until nothing new is learned, so a call may come before the callee. A result that depends on a callable still being inferred, including direct or mutual recursion, is refused, like TypeScript's TS7023. This over-approximates: it also refuses some cycles TypeScript accepts.
- Constructors, abstract methods and interface methods cannot use `-> inferred` (`invalid-inferred-result`). `inferred` is reserved as a declaration name.
- TypeScript and Python output omit the annotation.

The same change fixes a soundness gap found while testing: a nullable value could be assigned, passed or returned where a non-null type was expected, which strict TypeScript rejects. The checker now reports it.

Result: 8 of the 20 positive corpus rows now reach Lira and Python with equal IR after TS → Lira → TS. The soundness corpus adds one accepted program (strict TypeScript, same output in both targets) and eight rejected ones.

## D061 — Definite assignment and typed empty collections

Accepted 2026-12-18 for LIRA-50. Probes found programs the checker accepted although strict TypeScript rejects them or the targets disagree at run time (TypeScript reads `undefined`, Python raises or reads `None`). The checker now reports:

- `unassigned-read` — a local variable without a value read before it is assigned on every path. Branches intersect, a branch that always exits does not count, and loop bodies may not run. Inside a constructor the same applies to `this.field` for typed fields without a value, and the constructor may not call a method on `this` or use `this` as a value before those fields are assigned (TypeScript allows this, but the targets would then disagree).
- `uninitialized-field` — a typed field without a value that the class's own constructor does not assign on every path (TypeScript TS2564), or a typed static field without a value.
- `untyped-field-read` — reading a field that has neither type nor value. Such a field stays a bare declaration (D045), so writing it is still allowed.
- `missing-initializer` — a module variable without a value.
- `untyped-empty-collection` — `list()` or `map()` as the value of an untyped variable, constant or property, whose element type TypeScript cannot know (TS7053, TS7005, never[]).

Breaking: `set name = value` with a plain name is now refused with a pointer to `assign name = value`. Both spelled the same meaning, and the TypeScript reader always produced `assign`, so a TS round trip changed the IR. `set` keeps member and index targets.

Not changed, by design: narrowing through a member path (`if a.b != null`) is still refused as `nullable-access`; copy the member into a local first. Method values remain `unsupported-member-value`. Statements after `return` are allowed, because TypeScript only reports them as suggestions and neither target runs them.

## D062 — Source maps from emitter tracing

Accepted 2026-12-18 for LIRA-36. `convert(…, { sourceMap: true })` adds a map to each TypeScript and Python file. Each entry is an output range, the IR path that produced it and, where the input recorded one, the source range of that node or its nearest ancestor.

- The emitters stay string builders. While tracing, each expression, statement, member and declaration emitter wraps its text (without surrounding whitespace) in private-use markers that carry the node's IR path; the markers are then removed and their offsets become the map. The API generates the plain file as before and returns a map only if the traced text, with markers removed, equals it exactly, so tracing can never change output. Input containing the marker characters gets no map and a non-blocking `source-map-unavailable` issue.
- Lira input now records the source range of each declaration and statement (its line without indentation). TypeScript input already recorded every modeled node, so TS → Python maps point into the original TypeScript.
- Identity is the IR path within one revision. Edits renumber paths; regenerate the map. Provenance is kept out of the IR and out of semantic comparison, so formatting changes move source ranges but never change IR, links, output or output ranges.
- Not yet: maps for the lira target and the description, and a standard Source Map v3 encoding. Both can be derived from these entries.

## D063 — while loops

Accepted 2026-12-18 for LIRA-30, the first shared keyword chosen from the keyword coverage report. `while condition` with an indented body; IR `{ op: "while", condition, body }`; keyword `stmt.while`. TypeScript writes `while (c) { … }` and Python `while c:`. The checker applies the `if` condition rules (collections are refused because their truthiness differs) and treats the body as possibly not running for definite assignment. The TypeScript reader models `while` statements inside functions; a module-level `while`, `do … while` and classic `for` loops stay opaque. `break` and `continue` (without labels) leave or restart the nearest loop of the same callable; they are refused outside a loop body. Labeled statements stay opaque.

## D064 — Fixes from the independent review of December 2026

Accepted 2026-12-18 for LIRA-56. Codex reviewed 351ff36 and its test file (test/review/lira-review.test.mjs) is part of the suite. Every finding reproduced; none is disputed. Each fix was widened to the class of the finding, with cases in the soundness corpus and test/bidirectional/review.test.mjs.

- **Module syntax that changes loading** (LIRA-57, LIRA-58). `export { type A }`, `import defer` and `import { type T }` stay opaque, so TypeScript output keeps them and other targets are refused. Python puts imports used only in annotations under `if TYPE_CHECKING:`, matching TypeScript's elision of type-only imports; annotations are lazy there. Imports used at runtime (calls, `construct`, bases, exports) and unused imports stay eager.
- **Optional receivers** (LIRA-59). `console?.log(x)` and `xs?.push(x)`, and any call whose receiver is inside an optional chain, are never lowered to print or append.
- **Equality in version 1 documents** (LIRA-60, revises D054 and D059). Equality now makes the exchange version 2; see the [IR contract](../ir-contract.md). Deviation: unwrapped IR is read with current semantics, so unwrapped IR saved before D054 is not detected.
- **Helper names** (LIRA-61). Module names starting with `_lira_` and `TYPE_CHECKING` are reserved.
- **Async entry** (LIRA-62). Python runs an async `main` with `asyncio.run`, imported as `_lira_asyncio` inside the entry block.
- **Module initialization order** (LIRA-63). Python hoists function definitions above the first statement that runs code at load time, like TypeScript. Reading a later class, variable or constant while the module initializes, directly or through calls, is refused with `init-order` (tools/semantics/init_order.mjs). The search follows local calls, every member of a named local class and lambda bodies, so it can refuse a program whose later read never actually runs.
- **Nullable elements** (LIRA-64). TypeScript writes `(T | null)[]`.
- **Narrowing after writes** (LIRA-65). The rest of a block after `if x == null` with an exiting then branch stays narrowed only if the else branch kept `x` non-null. A loop widens every name it may assign a possibly-null value before the condition and body; a literal, construct, list, map, unary or binary value keeps the narrowing.
- **String index writes** (LIRA-66) are refused with `immutable-binding`.
- **List literals** (LIRA-67). Items must share a base type (`mixed-list`); null items make the element nullable.
- **and/or** (LIRA-68). Both return an operand, so both operands need one base type. `a or b` is nullable only if `b` is; `a and b` if either is.
- **Null checks on collections**. `xs != null` on a nullable list or map is allowed; it was refused as a collection comparison, though it is the same in both targets.
- **Number truthiness and division by zero** (found while widening the review, revises D058). A number as a condition or as an operand of `and`, `or` or `not` is refused, because NaN is false in TypeScript and true in Python. `_lira_div` returns IEEE Infinity or NaN for a zero divisor instead of raising ZeroDivisionError.
- **Browser test** (LIRA-69). test/browser runs the served playground in Chromium through Playwright and fails on any missing module route. It is skipped where Playwright is not installed.

Breaking changes: Python output for modules with type-only imports changes (six goldens), saved documents with equality are now version 2, and programs using the refused forms above no longer convert.

## D066 — Lira numbers are Python floats

Accepted 2026-12-18 for LIRA-56 after Codex's recheck, revising D058. Python integer arithmetic lost the sign of zero (`0 * -1`, and `_lira_div` turned `-0.0` into `0`), so `1 / (0 * (0 - 1))` printed Infinity in Python and -Infinity in TypeScript.

- Every Lira number literal is a Python float (`1.0`), so arithmetic is IEEE double arithmetic as in TypeScript, including signed zero and rounding past 2^53.
- `_lira_div` is plain IEEE division with TypeScript's results for a zero divisor.
- A list or string index that is not a literal goes through `_lira_index`, which raises for a non-integral number; a literal index is a checked non-negative integer and prints as one.
- `_lira_str` keeps TypeScript formatting, so printed output is unchanged.

Breaking changes: Python output prints number literals with `.0`, and Python callers of generated functions get floats back (`twice(21)` returns `42.0`). Values imported from other Python modules may still be ints; their sign of zero is not tracked (D053 treats imports as unknown).

Also in the recheck: `init-order` (LIRA-63) follows lexical block and loop scopes instead of collecting every local of a function, and the playground's Generate selects the source range of a target refusal (LIRA-69).

## D067 — Optional Python profile and checked native emission (LIRA-55)

2026-12-18, first implementation for review. Keep the independent source profiles and shared operations of D056. Use the approved optional Lezer parser. Preserve Python-only integer annotations and literals, explicit receivers, Python classes and unmodeled syntax. A Python unit always uses exchange v2 with a distinct sourceKind and top-level whitespace gaps. Existing TypeScript and portable payloads keep their version rules.

The design draft proposed sharing float division. D066 returns Infinity or NaN for portable division by zero, whereas Python raises. Native Python division therefore stays opaque. Calls, imports and other constructs without proven shared semantics also block portable translation. The native writer reparses generated Python and refuses structural drift. This checks representation, not CPython validity. The playground now accepts Python previews as input. The original browser test checks that new direction while retaining the diagnostic and selection cases.

## D068 — String ordering follows TypeScript (LIRA-79)

2026-12-18, milestone 1. TypeScript orders strings by UTF-16 code unit and Python by code point, so `"\uffff" < "\ud83d\ude00"` was false in TypeScript and True in Python. Found in the LIRA-55 review.

- Lira ordering (`<`, `>`, `<=`, `>=`) on strings means UTF-16 code unit order, as in TypeScript. Python output compares `_lira_utf16` keys (big-endian UTF-16 bytes) unless the checker proved both operands are numbers.
- Python source keeps its own meaning. Ordering that is not between two known numbers is refused for TypeScript and Lira with keyword `py.str.order` at its source range. The native Python writer is unchanged.
- Equality is unaffected: both runtimes compare the same code point sequence.

## D069 — List and string positions are non-negative integers (LIRA-80)

2026-12-18, milestone 1. Codex's follow-up to the LIRA-56 recheck: with `i = 0 - 1`, `set xs[i]` wrote the last element in Python and a `"-1"` property in TypeScript.

- A computed list or string position must be an integer in `[0, length)`. This stays a documented precondition, as in [target mapping](target-mapping.md#behavior-measured-by-lira-16), because the checker cannot prove runtime values.
- Python output never gives a wrong element: `_lira_index` raises `IndexError` for negative as well as fractional positions, on reads and writes. TypeScript still returns `undefined` or writes a property. Making TypeScript fail too needs runtime checks in TypeScript output that the TypeScript reader understands; that is left for a later milestone.
- Number map keys are values, not positions, so they no longer go through `_lira_index` (D066 refused fractional map keys in Python by mistake).

## D070 — Projects are explicit file maps (LIRA-28)

2026-12-18, milestone 2. A project is a map from project-relative POSIX paths to sources plus an optional entry. `resolveProject` resolves relative imports inside the map only and never reads disk or network, so results are deterministic and safe for consumers such as Recognizer and Pointer. Files are parsed one at a time with the existing single-file parsers, so the isolated TypeScript compiler host and all diagnostic baselines are unchanged. Cycles are reported without blocking, because ES modules allow them. Python files are reported as unsupported until the Python reader models imports.

- Review correction (milestone 2): a name not declared in the modeled export list is non-blocking `import-unverified` only if a top-level opaque export may supply it. Named lists and namespaces contribute only their exported names, `export default` only contributes `default`, and `export *` excludes `default`. Unrecognized export forms remain conservative. The original source is preserved, and no link is inferred from an opaque export. Proven absence is blocking `import-not-exported`.
- Project issues carry an IR `path` only when one exists. Across files a symbol is identified by `(file, symbolId)`, because module names need not be unique in a project.

## D071 — Expression lambdas and function types (LIRA-27)

2026-12-18, milestone 3. Lambdas block 78 of the 156 Recognizer catalog snippets (PR 3), mostly `const f = (x: T) => expression`.

- Lira spelling: `lambda(x: number) -> number: x * 2` (result may be `inferred`) and the type `function(number) -> number`. IR: the existing lambda node with `expression`, and `{ kind: "function", params, returns }` types. Keywords `expr.lambda` and `type.function` are shared; a block-bodied lambda keeps `ts.lambda` and stays TypeScript-only.
- TypeScript: arrow functions and function types (`(a: number) => number`); parameter names inside a function type carry no meaning and are not kept. Python: `(lambda x: e)` and `Callable[[float], float]` from `collections.abc`.
- Both targets bind captured names late, so reading a variable that changes later gives the same result. TypeScript gives each loop iteration fresh block bindings and Python does not, so a lambda may not capture a name declared inside an enclosing loop (`unsupported-capture`). Expression bodies cannot assign, so no `nonlocal` is needed.
- Calls through a function-typed local, parameter or constant check arity and argument types and return the result type. Function-typed properties and methods used as values stay refused.
- Lambda bodies are checked where the lambda is created, so reading a name that is assigned later in the same function is still refused (conservative).

## D072 — Typed facts and forward events (LIRA-87)

2026-12-18, milestone 3. Recognizer (PR 3) needs value types and parameter flow to build function profiles from Lira instead of its own TypeScript walk.

- Facts gain `version: 2`, a `types` map (IR path to checked Lira type) and `forward` events. Types come from the same checker pass that guards conversion, so a recorded type is one the emitters rely on; unknown types are left out rather than guessed.
- `forward` is syntactic: an argument that is a parameter (or captured parameter, for lambdas) or a `this` path. Shadowing by a local stops forwarding for the rest of the callable, preferring a missed fact over a false one. Facts stay free of role guesses.

## D073 — Conditional expressions and statement updates (LIRA-83)

2026-12-18, milestone 3. The Recognizer catalog (PR 3) uses `?:` in 5 snippets and `++`/`+=` in 3.

- `{ kind: "conditional", condition, then, else }`, spelled `if c then a else b`. TypeScript `c ? a : b` and Python `a if c else b` both evaluate the condition first and then one branch. Branch types must agree like the operands of `and`/`or` (LIRA-68).
- `{ op: "update", target, operator, value }` for `+=`, `-=`, `*=`, `/=` on a name or property, as a statement only. `x++` and `x--` read as `x += 1` and `x -= 1`; as statements their result is unused, so nothing is lost. A separate op (not a flag on assign) keeps an older reader from mistaking an update for a plain write.
- Evaluation order matches: both targets read the target (evaluating the receiver once), then the value, then write. Python `/=` becomes `x = _lira_div(x, v)` for IEEE division, which reads the receiver twice, so it is refused on nested properties. Index targets and `%=`, `**=` and increments inside expressions stay TypeScript-only.
- A Python function that updates a module variable would make it local, so this is refused like an assignment (`unsupported-global-write`).

## D074 — Templates and number-to-text (LIRA-83)

2026-12-18, milestone 3. Template literals block 14 Recognizer catalog snippets, and `n + " files"` 3 more.

- `{ kind: "template", parts }`, spelled `template(...)`. String literal parts are text; every other part is converted like `String(v)`. TypeScript prints a template literal, escaping `` ` ``, `${`, `\` and CR (a raw CR would read back as LF). Python joins with `+`.
- Number-to-text has one contract: ECMAScript `Number::toString` (shortest round-trip digits, plain notation for exponents from -7 to 20, else `1e+21` style, `NaN`, `Infinity`, `-0` as `0`). Python reproduces it with the existing `_lira_str` helper, checked against Node on edge values and 2,500 random doubles. Booleans are `true`/`false`.
- Only string, number and boolean parts are accepted. null, nullable values, collections and objects format differently (`None`, `[1.0]`, object reprs) and are refused. Tagged templates stay TypeScript-only.
- `toFixed` and other number members belong to the portable library (LIRA-86). JavaScript rounds exact ties up where Python's format rounds half to even, so it needs its own helper.

## D075 — Records are TypeScript objects and Python dicts (LIRA-84)

2026-12-18, milestone 3. Object literals block 14 Recognizer catalog snippets, nearly all returned from functions without a declared type (`return { id: row.id, handle: row.username }`), so records need structural, inferable types rather than a named type first.

- Expression `{ kind: "record", fields: [{ name, value, shorthand? }] }`, type `{ kind: "record", fields: [{ name, type }] }`. Lira spells them `record(x: 1, y)` and `record[x: number, y: number]` (brackets, like list and map, so existing splitters keep working).
- TypeScript: object literals with plain or shorthand fields and type literals with plain required fields. Spread, computed or quoted keys, methods, accessors, optional and readonly fields stay TypeScript-only. A record body of an arrow is printed in parentheses.
- Python: a dict with string keys, matching Lira maps (already TypeScript `Record` objects and Python dicts). The checker records which member path parts are record fields, and the emitter writes them as `p["x"]`; other parts stay attributes. Python annotations say `dict[str, object]`.
- Matching is exact and invariant: same field names, field types matching both ways, never a class or interface. This is stricter than TypeScript, which accepts extra fields on non-literal values.
- Refused because the targets differ: `==` (identity vs contents), records as conditions, calling a function stored in a field (`p.run()` is a method call in Python), and record or other non-primitive map keys (also invalid TypeScript `Record` keys).
- Named record types (`type User = { ... }`) follow separately.

## D076 — Externals are explicit, unknown and TypeScript-only for now (LIRA-85)

2026-12-18, milestone 3. 14 Recognizer catalog snippets use names defined elsewhere (`User`, `Order`, `repository`, `parse`). Real modules do the same through imports Lira cannot resolve.

- `module.externals: [{ kind, name }]`, spelled `external type User` / `external value parse`. It lives on the module, not in the body, so IR paths of TypeScript input keep matching its spans.
- TypeScript input records externals only with the `externals: true` input option, from TS2304 and TS2552 diagnostics. A name used as a value anywhere is a value. `console` is never external.
- The checker treats an external like an import: unknown type, members and results, and immutable. Facts mark events on externals with `external: true`.
- Python output is refused (`decl.external`): whether `user.firstName` is an attribute or a dict entry, and how the name gets into scope, depend on what the environment provides. A later decision can add declared signatures and a Python import mapping.

## D077 — throw takes any known string message (LIRA-32, first step)

2026-12-18, milestone 3. 10 Recognizer catalog snippets throw, mostly `throw Error("...")` without `new` and some with a template message.

- TypeScript `throw Error(m)` and `throw new Error(m)` read as `{ op: "throw", value: m }` for any single message expression; TypeScript output always writes `new Error(m)` (the same object). Python raises `Exception(m)`.
- The message must have the known type `string`. Unknown (for example external) and other types are refused, because `Error(x)` and `Exception(x)` format non-strings differently. Other thrown values, other error classes, `cause` options, `try`/`catch`/`finally` and `never` stay open in LIRA-32.
- An uncaught error stops both programs with a nonzero status after the same standard output; the error report on standard error is runtime-specific.

## D078 — List callbacks with contextual parameter types (LIRA-86, first part)

2026-12-18, milestone 3. Most Recognizer catalog lambdas are callbacks such as `people.map((p) => p.name)` and `items.reduce((sum, item) => sum + item.price, 0)`, with parameter types TypeScript infers from the call.

- `map`, `filter`, `some`, `every` and `reduce(callback, start)` are member calls on list values, spelled as in TypeScript. Python calls helpers (`_lira_map`, ...), which take the length at the start like TypeScript and raise if the list shrinks (TypeScript would skip positions; failing is preferred over differing).
- The callback must take exactly the arguments Lira describes (one element; for reduce the running value and one element). TypeScript would pass the position and the list to extra parameters, so a two-parameter map callback is refused.
- A lambda passed directly to one of these methods may omit parameter types: IR `type: null`, keyword `type.contextual`, Lira `lambda(p) -> inferred: ...`. The checker types them from the list element (and the start value). Anywhere else an untyped lambda parameter is refused (`unsupported-lambda`). Function and method parameters still need types (`ts.annotation.omitted`).
- `filter`, `some` and `every` need boolean callbacks, because TypeScript tests truthiness. `find` waits for an undefined-to-null contract.

## D079 — Named record types (LIRA-84)

2026-12-18, milestone 3. `type User = { firstName: string, lastName: string }` appears in Recognizer catalog snippets and in real modules.

- IR `{ op: "define", kind: "type", name, modifiers, type }` with a record type, spelled `define [export] type User = record[...]`. TypeScript `type User = { ... };`, Python `User = dict[str, object]` (a module-level alias; annotations stay strings under `from __future__ import annotations`).
- A name is an alias, not a nominal type: the checker expands it wherever it compares types, reads fields or applies the record rules (equality, conditions). Two names for the same fields match each other and matching record literals.
- Only record types can be named for now; generic, union and primitive aliases stay TypeScript-only (LIRA-33). Recursive record types are refused (`recursive-type`) until structural recursion is designed.


## D080 — Untyped properties take their initializer's type (LIRA-88)

2026-12-18. Found by the Recognizer comparison (LIRA-82). `prefix = "Chapter "` had no type, so `this.prefix + n` was typed number: facts reported number, Lira accepted `-> number`, and Python emitted `self.prefix + n`, which raises TypeError.

- A property without a declared type has the type of its initializer, as in TypeScript. The checker visits a class body's properties before its methods and constructor, so a method sees the type of a field declared below it, whatever the initializer (Codex review of PR 5: `prefix = "Ch" + "apter "` below the method). Properties keep their declared order among themselves, because TypeScript rejects a field initializer that reads a later field.
- The emitted code does not change for TypeScript. Python now formats the number with `_lira_str` (D074), and writes of another type to the field are refused.

## D081 — Standard members of strings, lists and numbers (LIRA-86, second part)

2026-12-19, milestone 3. The Recognizer recheck ranked the standard members it meets most: length, trim and case changes, includes, split, slice, join, Math and Number functions, toFixed. Each is spelled as in TypeScript and maps to a Python helper that gives TypeScript's result, so the mapping is exact rather than "similar".

- Strings: `length`, `trim()`, `toLowerCase()`, `toUpperCase()`, `includes(s)`, `startsWith(s)`, `endsWith(s)`, `split(s)`, `slice(start[, end])`. Lengths, positions and searches count UTF-16 code units as TypeScript does (Python helpers work on UTF-16 bytes and only accept matches on unit boundaries). `trim` strips exactly TypeScript's whitespace and line terminators; Python's own `strip()` also strips U+001C..U+001F and U+0085 and keeps U+FEFF. Case changes use the runtimes' Unicode tables, which agree on special casing and the final sigma; they can differ only for characters added in a newer Unicode version.
- Lists: `length`, `join(s)` for lists of text only (TypeScript formats other values and null differently; a list whose element type is unknown is refused with `unknown-element-type`, also for includes), `includes(v)` for lists of strings, numbers or booleans with SameValueZero (NaN is found, 0 equals -0; collections and records would compare identity), and `slice(start[, end])`, which copies.
- Numbers: `toFixed(digits)` rounds the exact binary value with halves away from zero (Python `Decimal` with `ROUND_HALF_UP`), keeps `-0.00` for small negatives, formats values from 1e21 and NaN like `String(x)`, and raises for digits outside 0..100 as TypeScript does. Python's `round` and format rounding are not used.
- `Math.min`, `Math.max` (any count; NaN wins; -0 is less than 0), `Math.floor`, `Math.ceil`, `Math.round` (halves toward +Infinity), `Math.trunc`, `Math.abs`, `Number.isInteger`, `Number.isFinite`. Results keep NaN, infinities and the sign of a zero.
- They apply only when `Math` or `Number` is not a declared name of the program. A member outside this set is still refused with its name (`unresolved-member`). `length` cannot be assigned (`immutable-binding`). Optional TypeScript arguments that change behavior (split limit, startsWith position) are not accepted.
- A call on a receiver that is not a name path, such as `s.trim().toLowerCase()` or `(a * b).toFixed(2)`, stays refused until chained calls (LIRA-29).
- Not included yet: `find` (needs an undefined contract), `Number(text)`, `JSON`, `Date`, regular expressions, `flat`.

## D082 — await on direct calls (LIRA-31)

2026-12-19, milestone 3. Five Recognizer catalog snippets await calls (`const hold = await reserve(cart)`, `await invite(u)`). An async TypeScript function starts running when called; a Python coroutine runs only when awaited. Lira keeps the two equal by allowing exactly the form where they agree.

- `await call f(x)` is an expression (IR `{ kind: "await", expr: <call> }`) and a statement (IR `{ op: "await", value: <call> }`). The operand is one direct call; TypeScript input that awaits anything else stays opaque (`ts.syntax.AwaitExpression`).
- Only in the body of an async function or method, not in a lambda, a constructor or at module level (`invalid-await`), as both languages require.
- The callee must be async when Lira knows it. Awaiting a known plain function, a function value or a builtin is refused (`invalid-await`): TypeScript awaits the plain value, Python fails. Callees Lira cannot see (imports, externals) stay unknown, as for every other call.
- A call to an async callable without await stays refused (`unsupported-async-call`). So every started call is awaited at once, nothing runs concurrently, and both runtimes run the same single sequence: the callee runs, then the caller continues with its result. Statements before and after an await print in the same order (soundness program `await.lira`).
- A rejection propagates through each await to the async `main` in both. Uncaught, both stop with a nonzero status after the same standard output (D077).
- TypeScript prints `(await f(x))` and `await f(x);`, Python `(await f(x))` and `await f(x)`. Facts report an `await` operation for the callee after its `call`.
- Not included: `Promise` values, `Promise.all`, fire-and-forget calls, `for await`, async lambdas.

## D083 — Writes keep TypeScript's evaluation order in Python (LIRA-90)

2026-12-19, milestone 3. Found while planning LIRA-81: `set xs[call pos(0)] = call val(5)` printed "index, value" in TypeScript and "value, index" in Python, because Python evaluates the right side of an assignment before its target.

- When the value of a `set` may run code (a call, a construction or an await) and the target is an index or a member of a member path (`a.b.c`, whose `a.b` the value could replace), Python writes through a helper call, whose arguments run in TypeScript's order: `_lira_put_at(xs, i, v)` for list positions (checked by `_lira_index` after the value, D069), `_lira_put(m, k, v)` for map keys and record fields, `_lira_put_attr(obj, "name", v)` for attributes.
- Other writes keep plain Python assignment: a value without effects cannot observe the order, and a plain name or `this.x` cannot be replaced by the value (Python refuses writes to module variables from functions).

## D084 — Positions are checked in TypeScript too (LIRA-81)

2026-12-19, milestone 3. D069 left a list or string position outside `[0, length)` as a precondition: Python raised, TypeScript returned undefined or wrote a property. Lira-authored TypeScript output now fails the same way.

- Reads of a list or string position print `_lira_at(xs, i)` or `_lira_char(s, i)`; writes to a list position print `_lira_put(xs, i, v)`. The helpers throw `RangeError` unless `i` is an integer in `[0, length)`, and are declared once per file after the imports. Map keys are not positions and stay `m[k]`.
- Python reads a string position as one UTF-16 code unit (`_lira_char`), like TypeScript. It used to index code points, so `"a\ud83d\ude00b"[3]` was out of range in Python and `"b"` in TypeScript.
- The TypeScript reader recognizes the three helpers only when their declaration is exactly Lira's text, drops the declarations and reads the calls back as index nodes, so Lira -> TypeScript -> Lira keeps the IR. It also reads nested positions such as `grid[i][j]`.
- TypeScript input printed back as TypeScript keeps its own indexing; only Lira-authored IR (no `sourceKind`) gets the checks.
- Evaluation order is unchanged: the helper's arguments run target, position, value, as the plain TypeScript expression did (D083).

## D086 — Field initializers read only fields initialized above them (LIRA-91)

2026-12-19, milestone 3. Found while adding parameter properties (LIRA-26): `define property y: number = this.x + 1` was accepted when `x` was declared below it or only assigned in the constructor. Strict TypeScript rejects that (TS2729), and Python raised AttributeError, because field initializers run in declaration order before the constructor body.

- An instance field initializer may read `this.f` only when `f` is an own instance field with an initializer declared above it, or a field of a base class (initialized before the derived class's fields). Otherwise `unassigned-read`.
- Calling a method on `this` or using `this` as a value in an initializer is refused while any own instance field, including the one being initialized, is not ready, because the method could read it (TypeScript would read undefined, Python fails). This mirrors the constructor rule of D061.

## D085 — Constructor parameter properties (LIRA-26, first part)

2026-12-19, milestone 3. Two Recognizer catalog snippets declare fields in the constructor signature: `constructor(private prefix: string) {}`.

- The TypeScript reader turns each parameter with `public`, `protected`, `private` or `readonly` into a property with those modifiers and the parameter's type, a plain parameter, and `set this.name = name`. The writes come first in the constructor body, right after `call super(...)`, which is when TypeScript assigns parameter properties. The properties precede the constructor among the class members.
- Lira, Python and TypeScript output use this explicit form; it reads back to the same IR. Field initializers still cannot read these fields, since they run before the constructor (D086).
- Optional, defaulted, rest and destructured parameter properties stay opaque (`ts.syntax.Constructor`).
- Superseded by D114 (LIRA-116): parameter-property constructors now keep their exact text, and the explicit form is written in the source.

## D087 — Chained calls on computed receivers (LIRA-29)

2026-12-19, milestone 3. The Recognizer catalog chains calls (`s.trim().toLowerCase()`, `xs.filter(...).map(...)`, `builder.add().build()`); the TypeScript reader kept them opaque because a call's callee had to be a name or a member path.

- New expression `{ kind: "invoke", receiver, name, args }`: a method call on any expression. DSL `call a.f().g()` chains after a call, `call (expr).m()` takes any other receiver.
- The checker resolves the method on the receiver's type in the same order as path calls: standard members (D081), list callbacks (D078), then class methods (static, accessibility and kind checks as for path calls). An unknown or nullable receiver type is refused.
- The receiver runs once, before the arguments, in both targets. Python reuses the standard-member helpers, so `call (x).toFixed(2)` prints `_lira_to_fixed(x, 2)`.
- The TypeScript reader turns a property-access call whose object is a call, a parenthesized expression or an element access into `invoke`. A chained call as a statement stays refused for now; store the result.

## D088 — Getters and setters (LIRA-26, second part)

2026-12-19, milestone 3. Three Recognizer catalog snippets use accessors (`get caption()`, `set value(v)`); the TypeScript reader already modeled them but no target except TypeScript accepted them.

- `getter` and `setter` are shared declaration kinds (`decl.getter`, `decl.setter`), spelled `define getter name() -> T` and `define setter name(v: T)` in Lira. A getter may infer its result (D060); a setter has no result.
- A getter and a setter of the same name form one accessor: same type, same access level. Reads need a getter, writes need a setter, `set x.a += 1` needs both. Calling an accessor is refused.
- Python spells an accessor with `property`: the first declaration of a pair creates it (`@property`, or `name = property()` followed by `@name.setter` when the setter comes first) and the second extends it (`@name.setter`, `@name.getter`), so TypeScript member order is kept.
- Static accessors are refused (Python's property has no class form); abstract and interface accessors too, until Lira has a portable way to declare them. The DSL parser rejects `static` and `abstract` on accessors; the checker reports `unsupported-accessor` for the rest.
- A subclass member must keep the kind of the member it replaces when either is an accessor: TypeScript refuses a field over an accessor (TS2610, TS2611), and Python's property would silently shadow or be shadowed by an instance attribute.
- Accessors on `this` are treated like method calls during construction: refused in field initializers and before every field is assigned (D061, D086).

## D089 — Base method calls through super

2026-12-19, milestone 3. A Recognizer catalog snippet calls `super.title()` from an overriding method; the TypeScript reader kept it opaque.

- IR: an ordinary call whose callee is the member path `["super", name]`. DSL `call super.name(...)`, TypeScript `super.name(...)`, Python `super().name(...)`.
- Allowed only in instance methods and accessors of a derived class, where both targets bind the receiver the same way. Refused in constructors (the base constructor call stays `call super(...)`), static methods (Python's static methods have no `super()`), lambdas (Python's zero-argument `super()` would look for the lambda's own first argument) and for anything but a call of a concrete, accessible instance method of the base chain (`invalid-super-call`).

## D090 — try, catch and finally (LIRA-32, second step)

2026-12-19, milestone 3. The Recognizer catalog has two snippets with `try`/`catch` (deliver, silent-failure); LIRA-32 step 1 (D077) only covered `throw`.

- IR `{ op: "try", body, catch: { name, body } | null, finally: Statement[] | null }`; DSL `try` with `catch [name]` and `finally` at the same indent. TypeScript prints `try`/`catch`/`finally`, Python `try`/`except Exception`/`finally`.
- What is caught: TypeScript catches every thrown value; Lira programs only fail with exceptions (D077 errors, checked positions D084, helper failures), all of which are `Exception` subclasses in Python, so `except Exception` catches the same failures. Resource limits still differ (Python's recursion limit is lower), as without try.
- The catch binding is kept (`catch (e)` reads back unchanged) but cannot be read: TypeScript gives it `unknown`, and messages and types of runtime failures differ (RangeError vs IndexError). Typed or destructured bindings stay opaque.
- `return` in a finally block, and `break`/`continue` leaving one, are refused (`unsupported-finally-exit`): they discard errors and Python 3.14 warns about them (PEP 765).
- Flow: catch and finally see only what was assigned and narrowed before the try; writes anywhere in the try statement widen narrowed names first. After the statement, a variable is assigned if the body and the handler both assign it, or the finally does. A try statement always exits when its body and handler both exit, or its finally exits.
- Python deletes an `except ... as e` name after the handler; shadowing an outer name with the binding is refused for Python (`unsupported-shadow`), so nothing visible is deleted.

## D091 — Generic functions with inferred type arguments (LIRA-33, first slice)

2026-12-19, milestone 3. Three Recognizer catalog snippets are small generic helpers (`first<T>(items: T[])`, `last<T>`, `identityFn<T>`), and generics were the largest remaining blocker after accessors and try.

- IR: a function may carry `typeParams: ["T", ...]`; types refer to a type parameter by name (`{ kind: "list", element: "T" }`). DSL `define function first[T](items: list[T])`, TypeScript `function first<T>(items: T[])`, Python `T = TypeVar("T")` once per name at module level and plain annotations.
- Only module functions, only unconstrained parameters without defaults, and each type parameter must occur in a parameter type. Calls never write type arguments: the checker infers them structurally from the argument types (lists, maps, records, nullable and function types) and checks arguments and the result with the inferred types. Two different inferences for one parameter would make TypeScript infer a union and are refused, as are uninferable ones (`uninferable-type-argument`).
- A value of a type parameter is opaque inside the function: no members, indexing, arithmetic, ordering, `+`, conditions, printing or templates, and no `==` between two such values (the argument could be a list, which TypeScript compares by identity and Python by contents). Comparing with `null`, storing, passing and returning are portable.
- Using a generic function as a value is refused; TypeScript would need an instantiation expression and Python has none. Constraints, defaults, explicit type arguments, generic methods and classes stay opaque in the TypeScript reader and remain open in LIRA-33.

## D092 — Python locals, calls and elif (LIRA-77, first step)

2026-12-19, milestone 4. Typed Python functions with local variables, calls and `elif` chains were opaque, so almost no real Python function reached TypeScript.

- An assignment `name = value` or `name: T = value` inside a function reads as a Lira variable definition when the name is not yet bound in the function (Python scoping is per function, not per block), and as `assign` when it is bound and the statement has no annotation. The reader keeps it native when the value is opaque, the name is re-annotated, the assignment is chained or augmented, or the name is a module-level `def` or `class` (rebinding it locally would change the meaning of other references).
- A positional call of a plain name (`f(a, b)`) reads as a Lira call, as an expression or as a statement. Keyword, star and generator arguments, and calls of `print` and `append` outside the existing builtins, stay native.
- `elif` reads as an `if` nested alone in the `else` branch; the writer prints such a nested `if` back as `elif`, so Python round trips keep their shape and the IR is the same as for Lira or TypeScript `else if`.
- Python reaches TypeScript only through the shared checker, as before (D053); the test corpus runs each typed sample in CPython and Node and compares the output.

## D093 — Refuse Python that CPython rejects (LIRA-77)

2026-12-19, milestone 4. Lezer recovers from or accepts some invalid Python (inconsistent tabs, unterminated strings, `print x`, positional arguments after keyword arguments), so the reader could report a modeled unit for a file CPython would not even compile.

- When Lezer reports no error, the reader runs its own CPython-compatible checks: a tokenizer pass (indentation stack with CPython's tab rules for 8 and 1 column tabs, unterminated strings, unmatched brackets, leading-zero decimal integers, line continuations) and tree checks (Python 2 `print`, annotated chained assignment, unparenthesized generator arguments, `*` after `**`, positional after keyword arguments, defaults before non-defaults, invalid `+=`/`del` targets).
- A failure is a blocking `py-syntax` issue "Invalid Python: <message>." with the exact range, the same code as a Lezer error.
- Measured: all 30 invalid samples are refused, and over 7218 CPython standard library files the checks refuse no file CPython accepts. Lezer itself still fails on 318 valid stdlib files (bare `yield` expressions, `match`, float literals such as `24.*3600.`); those are refused, never misread. All 6900 files that read produce a Python AST equal to CPython's after Python → IR → Python.
- The checks are not a full compiler: name resolution, `return` outside functions and similar compile-time errors remain CPython's job. CPython stays a test oracle only; the reader never runs Python.

## D094 — Comments and tuple returns keep Python functions modeled

2026-12-22. Any `#` inside a top-level declaration made the whole declaration opaque, and so did `return a, b`. In CPython 3.12 `colorsys` only `rgb_to_yiq` and `_v` were modeled; the other five functions were opaque because of ordinary comments or tuple returns.

- An own-line comment at its suite's indentation becomes an opaque `py.syntax.Comment` statement with the exact text. A comment after code stays in that statement's native text, which keeps it on its line. A comment inside brackets keeps the enclosing expression or statement as exact native text, so boolean grouping, chained comparisons and argument lists are never rebuilt around it. Every other placement keeps the declaration opaque, as before.
- `return` with several items or a trailing comma stays a native statement.
- Comments carry no semantics: CPython parses the Python output to the same AST, and the reparse check refuses a forged or moved Comment statement. They are not translated: Lira and TypeScript are refused at the comment's path. Facts show an `opaque py.Comment` event and never guess types (LIRA-93 rules apply unchanged).

## D095 — TypeScript ESM `.js` specifiers name their `.ts` source (LIRA-96)

2026-12-22. TypeScript ESM projects such as Ky import `./is.js` for the source `is.ts`. `resolveProject` appended extensions to the written path, so it reported `import-missing` with the real `is.ts` present and would link a file named `is.js.ts`.

- A relative specifier ending in `.js` names exactly `<stem>.ts`, one ending in `.mjs` exactly `<stem>.mts`, in the explicit file map. No extension is appended to such a specifier, and nothing else is tried: a decoy `is.js.ts` is never the source, with or without the real file, and without `is.ts` the import stays `import-missing` naming the one candidate.
- This follows TypeScript's ESM (`node16`/`nodenext`) rule for the two extensions Lira reads. `.cjs`/`.cts`, `.jsx`/`.tsx`, `.d.ts`, `paths`, package `exports` and directory indexes are not resolved; nothing is read from disk, and a `.js` file in the map stays an unsupported project file.
- Written `.ts`/`.mts` paths, extensionless and dotted extensionless specifiers keep their earlier candidates. Type-only imports stay opaque `unsupported-import` edges.

## D096 — TypeScript directives come from compiler tokens (LIRA-97)

2026-12-22. The reader refused a whole file when any text matched `@ts-`, `@jsx`, `#!`, `///<` or `@sourceMappingURL`, including strings and ordinary comments. Immer's `src/utils/common.ts` was unreadable because of one `// @ts-ignore` inside `get()`.

- Directives are what TypeScript 5.9.3 itself records: comment directives from its scanner (`@ts-ignore`, `@ts-expect-error`), pragmas from the file's leading comments (`/// <reference>`, `amd-*`, `@ts-check`, `@ts-nocheck`, `@jsx*`), the shebang, and source map comments among real comment tokens. Strings, templates and other comments are never directives.
- A `@ts-ignore` or `@ts-expect-error` is kept when it and the line it governs (the checker's rule: the next line that is neither blank nor a `//` line) lie inside the text of one top-level statement. That statement becomes an opaque node with its exact text, so the directive governs the same code in TypeScript output and native diagnostics (including TS2578 for an unused `@ts-expect-error`) round trip unchanged. Siblings stay modeled. Lira and Python refuse the opaque statement as for any opaque TypeScript.
- Every other directive is refused at its own range with `unsupported-typescript` and the comment kind: file pragmas and the shebang have no place in the IR, a directive in leading trivia is not part of any statement's text, and one that governs code outside its statement could govern different code after regeneration. All refusals of a file are reported.
- `tools/ts_directive_gate.mjs` reports per file whether it is accepted, read with kept directives (`opaque`) or refused, every directive with its line and outcome, the native diagnostics and whether the TypeScript round trip keeps IR, links and diagnostics.

## D097 — Module diagnostics survive reprinted quotes (LIRA-98)

2026-12-22. Ky's `source/utils/merge.ts` failed `roundTrip` with `diagnostics-changed` although every code and message matched: the printer writes `from "./is.js"` for `from './is.js'`, so the excerpt of TS2792 changed.

- `roundTrip` compares diagnostics by `[code, message, excerpt]` with multiplicity, as before, except for TS2307 and TS2792 when the diagnostic spans exactly the string literal that is the module specifier of an import or export declaration and the excerpt is that literal's raw text. Such a diagnostic is identified by code, message, the specifier's value and the declaration's syntax shape (kinds, names, literal values, type-only and phase flags), not by quote style. The literal is found in the parsed source and in the parsed output, never by matching excerpt text.
- A different module, binding list, declaration kind or type-only flag, a different count, a diagnostic on any other string or span, and any other code still count as changed. Public diagnostics keep their exact text and spans in each text.
- This is diagnostic identity only, not a semantic proof. `tools/ts_directive_gate.mjs` reports the raw AST shape, the raw diagnostic identity and the canonical identity separately. Diagnostics that depend on project context (other files, resolution settings) are outside this single-file comparison; a project-level checker would be separate work.

## D098 — Frozen TypeScript project slices are measured, not vendored (LIRA-100)

2026-12-22. LIRA-99 needs a native TypeScript baseline on real multi-file source before any readiness claim.

- Three small MIT slices (Ky, Immer, VS Code) are pinned in `test/frozen/typescript-slices.json` by commit, blob SHA-1, size and SHA-256 and are fetched on demand; no third-party source is committed. Unpinned or mismatching files are not measured.
- `tools/ts_project_gate.mjs` compiles each explicit file map with a read-only strict NodeNext TypeScript 5.9.3 host and reports original and generated project diagnostics (raw and canonical), graph and binding parity with `resolveProject`, intentional and unexpected omissions, and file and keyword coverage. It changes no reader or resolver. Details: [typescript-project-gate.md](typescript-project-gate.md).

## D099 — Lowered parameter properties link like their explicit form (LIRA-101)

2026-12-22. `export class P { constructor(private xs: number) {} }` failed `roundTrip` with `structure-changed`: D085 lowers the parameter property to the same IR as `private xs: number` plus `this.xs = xs`, but only the value `xs` was linked, while the reprinted explicit form also links its `this` target to the constructor.

- The lowered `set` now records the receiver link `this` → constructor with `capture: false`, followed by the value link to the parameter, at the position the explicit statement has: after the references of a leading `super(...)`, before the rest of the body.
- The synthetic target has no source token, so it has no span; the write and its value keep the parameter's spans. Explicit assignments, modifiers, member order, opaque fallbacks and portable checks are unchanged.
- Equal IR and links make the lowered form round trip; they say nothing about raw AST shape, which still differs (the reprint is the explicit form).

## D100 — TypeScript type-only imports are modeled with a separate type lane (LIRA-102)

2026-12-22. `import type { T }`, `import { type T, x }`, aliases and `import type * as ns` were kept as opaque text, so the project resolver saw no edge or link for them. Their meaning is pinned to TypeScript 5.9.3 with NodeNext and `verbatimModuleSyntax`, checked with `transpileModule` output only (nothing is executed).

- The reader records `typeOnly: true` on the whole import or on one named item; the TypeScript writer reprints exactly that syntax. Default type imports and `import type { type T }` stay opaque. Lira and Python refuse the feature with keyword `ts.import.type`.
- A whole `import type` clause emits nothing, so its edge has `lane: "type"` and is left out of cycles and `reachable`. A clause whose items are all `type` emits `import {} from`: it still loads the module, so it stays a runtime edge and cycle candidate with no value links. A mixed clause keeps its value edge.
- Type links carry `lane: "type"` and the exported declaration's meaning: interface and type alias are `type`, const and function `value` (a type may use it through `typeof`), class `both`. A same-name type and value do not count as a duplicate export. A value import picks the value; a type-only import of such a pair (or of any name with several possible declarations) is `import-unverified` without a link, because it may mean either (`typeof Foo` or `Foo`) and links are not usage-specific yet.
- A TypeScript value import of a type-only export does not create a value link and adds the non-blocking `import-type-as-value`. Opaque or missing targets get the existing diagnostics and no guessed link. Remote named re-exports, `export type` and star barrels are not modeled.

## D101 — Explicit TypeScript named exports and re-exports are followed to their declaration (LIRA-103)

2026-12-22. Named re-exports (`export { f as g } from "./a.js"`) were opaque, so imports through them were only unverified, and a local `export { I }` of an imported interface looked like a value to the importer. Semantics are pinned to TypeScript 5.9.3 NodeNext, with and without `verbatimModuleSyntax`; emit is checked with `transpileModule` only.

- The reader models `export type { A }`, `export { type A }` and static `export { a as b } from "m"` (with `source`, whole `typeOnly` or per-item `typeOnly`); the TypeScript writer reprints them exactly. `export *`, `export * as ns`, `export type *`, `export {} from`, `default` re-exports, attributes and `export type { type A }` stay opaque. Lira and Python refuse the new forms with `ts.export.type` and `ts.export.from`.
- A re-export statement is an edge. Like an import, `export type { } from` emits nothing (type lane, no runtime edge or cycle), an ordinary list of only `type` items emits `export {} from` and still loads the module, and a mixed list keeps its values. Local exports add no edge.
- The resolver follows explicit named exports by lane, file and name: local declarations, forwarded import items and named re-exports, through any number of aliased hops. A link keeps its first hop as `to` and `declaration` (the previous contract) and adds `origin` and `via` when the declaration is reached through forwarding. Re-export items are links with `binding: "reexport"`. `export type`, a `type` item or a type-only import limit a name to type uses.
- Nothing is guessed: a hop whose module is missing, external or unreadable, a hop name its module does not export, opaque alternatives, several possible declarations (including a same-name type and value for a type use) or a repeated lookup key (a cycle, including a self re-export) leave the import `import-unverified` without a link. The failing hop reports its own issue; importers are not told the name is missing. An opaque local declaration rules out other names only when its header name is a complete plain ASCII token; an escaped (`F\u006fo`) or non-ASCII name may be any name, so `export { Foo }` next to it is unverified, never an unresolved export or a guessed link.
- The project gate compares forwarded links at their origin and reads native bindings of named re-export items as well, so the frozen measurement changes where slices use named re-exports; that baseline is recorded separately.

## D102 — Static TypeScript star re-exports are followed to one proven origin (LIRA-104)

2026-12-22. Frozen Immer's `src/internal.ts` is eleven opaque `export * from` lines, so every import through it was unverified for an unknown reason. Semantics are pinned to TypeScript 5.9.3 NodeNext, with and without `verbatimModuleSyntax`; emit is checked with `transpileModule` and whole-map type checks only.

- The reader models `export * from "m"` and `export type * from "m"` as `{ op: "export", source, style: "star", typeOnly?, items: [] }`; the TypeScript writer reprints them exactly. `export * as ns` and `export type * as ns` stay opaque (namespace barrels are separate work; modeled since D103). Lira and Python refuse stars with `ts.export.star` (and `ts.export.type` for the type form).
- `export *` emits a module load (runtime edge); `export type *` is erased (type edge). The edge exists whatever names it provides.
- A star never provides `default`, and any explicit export of the name in the barrel shadows all stars, in every lane (as TypeScript's export table is keyed by name). Without one, all stars are consulted. One proven declaration, reached through any number of stars (a diamond), is linked with the first star's `via` in source order; distinct declarations, or a value next to a type-only provider of another declaration, are ambiguous. A missing, external or unreadable star module, or an unverified answer from any star, is uncertainty: the name stays `import-unverified` even when another star proves it. Through `export type *` a name serves only type uses.
- Star cycles follow the ECMAScript resolve set: a star leading back to a lookup in progress provides nothing on that path, so cycles terminate and names reachable from the cycle still link. Only a repeated route made entirely of star hops is skipped; a route through a named re-export, import or seed item stays an unverified cycle (TypeScript reports TS2303/TS2308 there). A declaration reached only through `export type *` keeps its identity, so the same declaration also reached by a runtime star is one origin, not a collision; explicit `export type { }` names stay conservative. Lookups are memoized only when no in-progress key was hit, so outcomes never depend on lookup order.
- Measured effect on frozen Immer: `src/internal.ts` becomes modeled; one star resolves to the supplied `src/utils/common.ts`, the ten omitted siblings are `import-missing` (intentional omissions), and imports through the barrel stay `import-unverified` with no fabricated link.

## D103 — TypeScript namespace re-exports name one module, never its members (LIRA-105)

2026-12-22. `export * as ns from "m"` and `export type * as ns from "m"` were opaque, so every import of `ns` was unverified. Semantics are pinned to TypeScript 5.9.3 NodeNext, with and without `verbatimModuleSyntax`; emit is checked with `transpileModule` and whole-map type checks only. Default type imports are separate (LIRA-106).

- The reader models them as `{ op: "export", source, style: "namespace", typeOnly?, namespace: { name }, items: [] }`; `namespace` carries the span of `* as ns`. The TypeScript writer reprints them exactly. A string or escaped name, `as default` and attributes stay opaque. Lira and Python refuse them with `ts.export.namespace` (and `ts.export.type` for the type form).
- `export * as` emits a module load (runtime edge, part of cycles and `reachable`); `export type * as` is erased (type edge).
- `ns` is one export of the barrel. It is never flattened into the barrel's names, binds no local name there, collides with another export of the same name, and like any explicit name shadows stars; onward `export *` provides it.
- A link to `ns` carries `namespaceModule`, the resolved module. `declaration` (or `origin.declaration` after forwarding hops) is the defining statement: the source module has no declaration of `ns`, and none is pretended. Members (`ns.f`, `ns.T`) are not linked; the existing API has no proven member identity across a project.
- Identity is the module: two namespace exports of one module reached through a star diamond are one origin (TypeScript resolves both aliases to the module symbol); of distinct modules they are ambiguous (TS2308). An erased and a runtime route to one module's namespace are distinct aliases, and the compiler keeps the first it meets (type first gives TS1485/TS1362 for a value use, value first is valid). That order is not modeled, so a value import there is `import-unverified`. A missing, external or unreadable target is `import-unverified` with no link.
- Namespace cycles need no lookup of members and terminate; runtime ones are reported as `import-cycle`, type-only ones are not.
- The frozen gate compares a namespace link with the compiler's alias resolution by module (the compiler ends at the target's module symbol), not by declaration span. Frozen slices change only where they contain a namespace re-export; the frozen run records that delta.

## D104 — TypeScript type default imports link proven default declarations for type uses only (LIRA-106)

2026-12-22. `import type D from "m"` was opaque, so its type edge and binding were unknown. Semantics are pinned to TypeScript 5.9.3 NodeNext, with and without `verbatimModuleSyntax`; emit is checked with `transpileModule` and whole-map type checks only.

- The reader models only the whole-clause form, as `{ op: "import", source, style: "default", typeOnly: true, items: [{ name: "default", alias: D }] }`. The item's span is the local name; the import clause declares it, so references resolve to the item. The TypeScript writer reprints it exactly. Lira and Python refuse it with `ts.import.default` and `ts.import.type`. Runtime default imports (`import D from`, `import D, { type A }`), the invalid mixtures `import type D, { A }` and `import type D, * as ns` (TS1363), attributes and escaped names stay opaque; no second form is invented for them.
- The edge is a type edge: the whole clause is erased with its module load.
- The default is proven by `export { X as default }` (a local declaration or a forwarded import, as in D101) or by an `export default class`, `interface` or `function` statement. The reader keeps those statements as opaque text, but the compiler's statement kind fixes their meaning (`both`, `type`, `value`), and the link's declaration is the whole statement, which is also the compiler's declaration span. They prove the default only for type uses: value imports of `default`, duplicate checks and the public `exports` list are unchanged, so nothing at run time is broadened.
- `export default <expression>` stays an unproven opaque export (`import-unverified`). Several default declarations (overloads, interface merges, TS2528) and a default with both a type and a value meaning are `import-unverified`, not guessed. `export *` never provides `default` (`import-not-exported`, TS1192). A missing or external module gives no link.
- The frozen gate records the native binding of `import type D` only (runtime default imports are not listed), so existing frozen bindings are unchanged; a slice with `import type D from` records its own delta.

## D105 — TypeScript structural annotations are TypeScript-only type kinds that reprint exactly (LIRA-107)

2026-12-22. Under LIRA-99, the frozen slices' most frequent opaque annotations were type references with arguments, unions and explicit `any`. This slice models them under already supported declarations (parameters, results, fields, variables and nested types), pinned to TypeScript 5.9.3. It is related to LIRA-33 but adds no generic callables.

- New TypeScript-only kinds: `ts.any`, `ts.unknown`, `ts.generic` (`Name<A, B>` with a plain name and recursive, ordered arguments; `Array<T>` stays distinct from `T[]`), `ts.union` (every union except `T | null`, members in source order) and `ts.readonly` (`readonly T[]` only). Portable contracts are unchanged: primitives, names, `T | null` (nullable), `T[]`, `Record<K, V>` (map), records and function types. Explicit `any`, explicit `unknown` and an omitted annotation (`null`, `ts.annotation.omitted`) are three different things; an untyped field keeps D042's `name: unknown`.
- Exactness: the native reprint must have the same syntax tree as the source. Below a TypeScript-only kind, explicit parentheses are a `ts.paren` group (that is how a union keeps grouping such as `(A | B) | C`), and a part the writer would respell stays opaque text: a function type (the writer renames its parameters and adds parentheses) and a list or nullable type with an opaque part (the writer would parenthesize it). Above them, the earlier handling stays: parentheses are dropped, and the writer adds the ones grouping needs (`(A | B)[]`, `(A | B) | null`, `(readonly T[])[]`).
- Still opaque: qualified references (`N.G<T>`), mapped, indexed, conditional, query, tuple and other operator types (`keyof`, `readonly [T]`), literal types and every other unmodeled kind, also as union members or arguments. (`keyof` and indexed access types: D110.)
- These kinds carry source spans; portable types keep their earlier span-free form. Names stay names: a function's own type parameter is visible through its `typeParams` (D091), and a reference the compiler cannot find keeps its diagnostic and, when asked, becomes a module external (LIRA-85). Nothing is inferred and no reads are added. Lira and Python refuse each kind with `ts.type.<kind>`; Python gets no new mapping.
- These documents stay exchange version 2, as their opaque form was, and version 1 refuses them.
- The frozen slices are a measurement (VS Code references and unions, Immer `any`); forms such as qualified or function-typed arguments may remain opaque there. The frozen run records the delta.

## D106 — Optional, default and rest parameters and plain type parameters of arrows and methods are TypeScript-only callable forms (LIRA-108)

2026-12-22. Opaque parameters and generic arrows and methods are frequent in the frozen slices (Ky `validateAndMerge` and `deepMerge`, VS Code `tail` and `equals`, Immer `original`). This slice models their simplest proven forms, pinned to TypeScript 5.9.3.

- An identifier parameter keeps `rest: true` (`...xs: T[]`), `optional: true` (`x?: T`) or `default` (`x: T = value`, also untyped `x = value`). The default is an ordinary expression, read after the parameter's own name is declared. Its reads link like any other read: to an earlier parameter, to an outer name, or as a capture when an arrow's default reads a local of an enclosing function. Facts never evaluate or reorder a default. Rest forwarding is only what the source spells, such as `f(...xs)`. The writer prints a default as an initializer, with no parentheses of its own around opaque text or a lambda; a parenthesized opaque default (such as `(a(), 2)`) therefore keeps the whole parameter opaque. In a constructor with parameter properties, links follow TypeScript's order: parameter defaults, a leading `super(...)`, the lowered writes, then the rest of the body.
- Still opaque: destructuring, `this` parameters, parameter modifiers (parameter properties keep LIRA-26), and combinations TypeScript rejects, `x?: T = v` (TS1015) and `...xs = v` (TS1048), whose diagnostics are kept.
- Plain type parameters (no constraint, default or `in`/`out`/`const` modifier) are kept as `typeParams` on arrows and on methods, with or without a body. They are names in their callable's annotations only. No instantiation, inferred type or cross-scope identity is recorded. Constrained or defaulted type parameters keep the whole callable opaque; that is a separate slice (now D107). Module functions keep D091 and its shared `decl.type_parameter`. Methods and arrows use the TypeScript-only `ts.type_parameter`, because D091's portable checks do not cover them.
- `ts.undefined` is an explicit `undefined` annotation, distinct from `null`, `void` (a missing result) and an omitted annotation.
- Lira and Python refuse `ts.param.rest`, `ts.param.optional`, `ts.param.default`, `ts.type_parameter` and `ts.type.undefined` at their paths. These documents are exchange version 2, as their opaque form was, and version 1 refuses them.
- The probes are authored shapes of the named library functions, not their sources, and nothing is executed. The frozen run records the delta. No generic claims follow from what remains opaque.

## D107 — Type parameter constraints and defaults are TypeScript-only bounds beside the names (LIRA-109)

2026-12-22. This follows D106, which kept constrained or defaulted type parameters opaque. It covers the same callables: module functions, arrow functions and methods, pinned to TypeScript 5.9.3.

- `typeParams` stays the list of names, so plain generics (D091, D106) keep their exact form, keywords and exchange version. When any type parameter has a constraint or a default, `typeBounds` holds one bound per name in declaration order: `{ constraint?, default? }`, with `{}` for a plain one. Each bound has the source range of its whole declaration.
- Bound types are read exactly, as below TypeScript-only kinds (D105). Explicit parentheses are `ts.paren`, and parts the writer would respell are opaque text. Operators such as `keyof T`, indexed access `T[K]`, literal types and `object` are opaque subnodes, reprinted verbatim. The writer prints `T extends C = D` in order.
- Bounds are annotations only. A bound naming an earlier type parameter, or an outer one shadowed by a nested callable, stays a plain name. No type identity, inferred type, instantiation, read or link is recorded. Value links are those of the unbounded form.
- Invalid bounds (TS2706, TS2313, TS2344) are modeled and keep their diagnostics in the native reprint.
- Still opaque: type parameter modifiers (`const`, `in`, `out`), generic classes (modeled since D113), generic type aliases and overload declarations. An overload's implementation is modeled on its own; signatures are never merged. Immer's `each` overloads stay opaque declarations (since D111 they are non-executable signatures).
- Lira and Python refuse `ts.type_parameter.constraint` and `ts.type_parameter.default` at their paths. Documents with bounds are exchange version 2, and version 1 refuses them.
- The frozen run records the delta. Nothing here claims complete generic support.

## D108 — C-style for loops are a TypeScript-only statement kept clause by clause (LIRA-111)

2026-12-22. Opaque `ForStatement`s are the most frequent opaque statements in the frozen VS Code slice. This slice models their common simple form, pinned to TypeScript 5.9.3, as the TypeScript-only statement `ts.for`.

- The loop keeps `init`, `condition`, `update` and `body` as written. It is not desugared into a `while` loop, because `continue` runs the update, and a `let` declarator gets a new binding for each iteration that closures keep.
- `init` is missing (`[]`), one or more `let` or `const` declarators with plain names, or a comma list of steps. Declarators are `define` nodes, so reads in the loop link to them through the existing scope resolution, captures included. Same names in sibling or nested loops bind to their own declarators.
- A step is `++` or `--` with its prefix or postfix form, a compound or plain assignment to a name or a property, or a call. The form is recorded only in for clauses; a statement `i++` keeps its existing LIRA-83 form (`i += 1`).
- The writer prints clause values without the outer parentheses it adds elsewhere. A clause value that had explicit parentheses keeps the whole loop opaque, so grouping never changes. So does a clause value the reader cannot model at its root (`a?.[0]`, `i in a`): the writer would parenthesize that text, and the reprint would read back differently. An unmodeled part below a modeled value (`i < (a?.length ?? 0)`) stays opaque text in a modeled loop.
- Still opaque: `var` (function scope), destructuring, a missing `const` value, labeled loops and labeled `break`/`continue`, element-access and logical-assignment steps, `for await`, `for in`, and every non-plain `for of`. Unlabeled `break` and `continue` inside a modeled loop keep their existing support.
- Facts visit each clause once, in source order: init, condition, a `loop` event, body, update. They claim no iteration counts or runtime effects.
- Lira and Python refuse `ts.for` at its path. These documents are exchange version 2, as their opaque form was, and version 1 refuses them. A saved document with an opaque `for` that the reader now models is refused as modelable text (D059); save it again.
- The frozen run records the delta. The runtime tests run only authored sources and their reprints.

## D109 — A parameter-property constructor whose default reads this keeps its text (LIRA-110)

2026-12-22. TypeScript evaluates parameter defaults before it assigns parameter properties, and `constructor(private x: number, y: number = this.x) {}` has no diagnostic. The explicit lowering (D085), with a declared field and `this.x = x` in the body, makes the same read a use before assignment (TS2565). That changes the native program's diagnostics and structure.

- A constructor with parameter properties keeps its exact text, as an opaque member, when any parameter default contains `this` or `super`. This covers direct reads and reads inside arrows; nested functions are included conservatively.
- Every other parameter-property constructor keeps the lowering, with its link order (LIRA-101, LIRA-108) and its portable form. Constructors without parameter properties are unchanged.
- No diagnostics are changed or suppressed. Field initializers that read parameter properties are not part of this decision.

## D110 — keyof and indexed access types are TypeScript-only kinds with exact operands (LIRA-112)

2026-12-22. In the frozen Ky slice, `newHookValue<K extends keyof Hooks>` and its result `Required<Hooks>[K]` were the remaining opaque type leaves of that declaration. This decision extends D105, pinned to TypeScript 5.9.3.

- `keyof T` is `{ kind: "ts.keyof", type }` and `T[K]` is `{ kind: "ts.indexed", object, index }`. Their operands are read exactly, as below the other TypeScript-only kinds. Explicit parentheses are `ts.paren` and parts the writer would respell stay opaque text, so `keyof (A | B)`, `keyof A | keyof B`, `keyof A[]`, `(keyof A)["length"]` and chains such as `Box["a"]["b"]` reprint as written.
- Above them, in portable kinds, parentheses are dropped as before (D105). The writer restores the ones a list needs, for example `(keyof A)[]`.
- No key set, property type or identity is computed; names stay names. Literal index types (`A["k"]`) stay opaque operands. Mapped, conditional and query types, `unique symbol`, readonly tuples and literal types stay opaque, as operands too.
- Lira and Python refuse `ts.type.keyof` and `ts.type.indexed`. These documents are exchange version 2, and version 1 refuses them.
- The frozen run records the measured delta; this decision claims no other readiness.

## D111 — Top-level bodyless function signatures are non-executable TypeScript-only items (LIRA-113)

2026-12-22. Overload signatures were opaque text in the frozen slices (VS Code `isNonEmptyArray`, `range` and similar; Immer `original`, `each`, `freeze`). This decision models them, pinned to TypeScript 5.9.3, as `ts.signature`.

- A top-level `function` declaration without a body becomes `{ op: "ts.signature", name, modifiers, params, returns, typeParams?, typeBounds? }`, in source order and with its own source range. Annotations, rest and optional parameters, and type parameters with bounds reuse D105–D110. Type predicates and assertions stay opaque leaves (since D112 a proven result predicate is modeled).
- A signature's parameter and result types are read exactly, as below a TypeScript-only kind (LIRA-107): a function type, also nested, stays its verbatim text, so its parameter names are not renamed (D071 would rename them to `p0`, while a predicate `input is string` inside still names `input`). This adds opaque type leaves, which the type opacity census reports. Ordinary function types outside signatures are unchanged.
- It is not executable. It is not a `define`: it declares no binding, adds no facts or runtime, and is never merged with the implementation. The number of executable functions is unchanged.
- Links: a read of an overloaded function binds to its implementation, the one declaration with a body in the compiler's symbol; before, it bound to the opaque first signature. Without exactly one body (`declare function`, a signature at the end (TS2391), an adjacent body with another name (TS2389), or duplicate bodies (TS2393)), the binding is `"signature"`. The rule applies whenever the symbol has a modeled signature, whichever declaration comes first, so a body before its signatures does not win. Functions without signatures keep their earlier binding. Nothing is guessed beyond the compiler's symbol.
- Modifiers: only `export` and `declare`, in this order. The invalid order `declare export` (TS1029) keeps the whole signature as opaque text, so the reprint keeps the diagnostic. `export default`, `async`, generators, parameter initializers (TS2371) and type parameter modifiers keep the signature opaque.
- Invalid groups are modeled and keep their diagnostics in the exact reprint: a missing or non-adjacent implementation (TS2391), a wrong implementation name (TS2389), duplicate implementations (TS2393), mixed export (TS2383) and incompatible signatures (TS2394). Call-site overload selection stays the compiler's (TS2769).
- Project resolution treats a signature exactly as its opaque text before: an exported signature is a possible provider of its name and proves no binding.
- Method, constructor and nested function signatures keep their existing behavior. Abstract methods and interface method signatures are unchanged.
- Lira and Python refuse `ts.signature` and `ts.declare`. These documents are exchange version 2, and version 1 refuses them.
- The frozen run records the measured delta.

## D112 — Proven result type predicates and assertions are TypeScript-only types (LIRA-114)

2026-12-23. Type predicates were opaque `TypePredicate` leaves in the frozen slices (Ky `isObject`; Immer `isMap`, `isSet`; VS Code `isNonEmptyArray` signatures and implementation, a `filter` callback `e is T`, and an assertion on `array`). This decision models them, pinned to TypeScript 5.9.3.

- The result type of a function, a method (also abstract or in an interface), an arrow function or a `ts.signature` may be `{ kind: "ts.predicate", parameter: "x" }` or `{ kind: "ts.predicate", receiver: true }`, with `asserts: true` for an assertion and an optional `type`. It covers `x is T`, `this is T`, `asserts x`, `asserts x is T` and `asserts this is T`. It has its exact source range. Its operand is read exactly, as below the other TypeScript-only kinds, so unions, `ts.paren` groups, `keyof` and nested types reprint as written, and a function type there stays text.
- The subject must be proven from the syntax tree, not guessed. A named subject is a parameter of the same callable, with a plain name that is unique among that callable's parameters. It is not a rest element and not a name inside a destructuring pattern. `this` is the receiver only in a non-static method of a class or interface.
- Every other case keeps the predicate as opaque text, so the reprint keeps the compiler's diagnostics. This covers an outer or global name (TS1225, also when a nested callback names its enclosing function's parameter), a rest element (TS1229), a destructured name (TS1230), a duplicate parameter (TS2300), `this` in a function, an arrow function or a static method (valid TypeScript, but that receiver is not modeled), an accessor and an async result. A nested callback's predicate names its own parameter.
- No runtime meaning: a predicate adds no references, links, facts or narrowing. Expression type facts keep the earlier `"opaque"` result for a call of a predicate function. Call-site checks stay the compiler's, for example TS2775 for an assertion called through an untyped `const`.
- Ordinary functions, arrows, methods and LIRA-113 signatures keep their identity, order and non-executable semantics. A function type whose direct result is a predicate or an assertion, such as a callback parameter `cb: (x: unknown) => x is string`, stays its whole exact text. D071 would rename `x` to `p0` while the predicate still names `x`. Its parameter is not modeled or inferred. Other function types keep D071, and for a signature D111 already keeps every function type as text.
- A predicate names exactly one subject (`parameter` or `receiver`) and has a `type` unless it asserts. The TypeScript writer refuses any other shape, so a version 2 document with a malformed predicate is refused rather than printed as another type.
- Lira and Python refuse `ts.type.predicate` and `ts.type.asserts`. These documents are exchange version 2, and version 1 refuses them.
- The frozen run records the measured delta.

## D113 — Generic classes are TypeScript-only class type parameters (LIRA-115)

2026-12-23. Generic classes were whole opaque declarations in the frozen slices (VS Code `ArrayQueue<T>`, `CallbackIterable<T>` and `MonotonousArray<T>`). This decision models them, pinned to TypeScript 5.9.3.

- A class declaration may have `typeParams` and `typeBounds` (D091, D106, D107): plain, constrained and defaulted type parameters. The bounds are read exactly, with their own source ranges. Type parameters are annotations only. They add no references, links, facts or type identity, and nothing reads them at runtime.
- Members keep their order and their static and instance scope. Inheritance, `super` and receiver links are unchanged. A generic class may extend or implement plain names.
- Still opaque, as the whole class declaration:
  - a heritage clause with type arguments (`extends Base<T>`, `implements Face<T>`), since the IR names a base only by its name;
  - type parameter modifiers (`const`, `in`, `out`);
  - generic interfaces.
- Parameter properties in a generic class: a constructor with parameter properties keeps its exact text as an opaque member. The other members stay modeled. No field, write or receiver link is synthesized, and a read such as `this.items` stays an unproven member access. The explicit lowering (D085) would declare the fields at the constructor's position. That changes own-key order (`Object.keys` of `Box<T> { a = 1; b = 2; constructor(public value: T) {} }` is `value, a, b` in TypeScript under every class-field configuration) and how field initializers see the parameter properties. For example, `private lastIdx = this.items.length` next to `constructor(private readonly items: readonly T[])` has TS2729 and a runtime TypeError only with ES2022 define semantics, and none under ES2015 or assignment semantics. The kept text preserves all four configurations. A generic class constructor without parameter properties stays modeled.
- Non-generic classes keep the D085 lowering and their portable form unchanged. Their pre-existing own-key order drift is tracked separately (LIRA-116; D114 now keeps their parameter-property constructors as text too).
- Lira and Python refuse class type parameters with `ts.type_parameter` (and the bound keywords). These documents are exchange version 2, and version 1 refuses them. Non-generic classes keep version 1 and their portable form.
- The frozen run records the measured delta.

## D114 — Parameter-property constructors keep their exact native text (LIRA-116)

2026-12-23. `export class Box { a = 1; b = 2; constructor(public value: number) {} }` passed the strict round trip, but `Object.keys(new Box(3))` is `value, a, b` for the source and `a, b, value` for the reprint, in all four class-field configurations (ES2015 or ES2022, `useDefineForClassFields` true or false). TypeScript assigns parameter properties right after `super(...)` and before any instance field initializer. With ES2022 define semantics it also declares their fields ahead of all other instance fields. The D085 lowering declares them at the constructor's position and assigns them in the body, after the field initializers.

- The lowering also differs where no class shape shows it. With ES2015 define semantics TypeScript defines a parameter property once, with its value (`Object.defineProperty(this, "value", { ..., value })`); the lowering defines it as `undefined` and then assigns it. A replaced global `Object.defineProperty`, a base constructor that returns a `Proxy`, or a class re-prototyped at runtime onto a constructing `Proxy` (`Object.setPrototypeOf(Child, new Proxy(Base, { construct ... }))`) observes the difference, even for `class Box { constructor(public value: number) {} }` with no base. An intermediate gate on class shape and ancestry was therefore withdrawn in review: it cannot be proven statically.
- Every constructor with parameter properties keeps its exact text as an opaque member (`ts.syntax.Constructor`), in every class, generic (D113) or not. No field, write, receiver link or write fact is synthesized, the other members stay modeled, and a read such as `this.value` in a method stays an unproven member access. No constructor or field-order metadata is added to the IR. This replaces the D085 lowering, and LIRA-110's narrower rule is now part of it.
- This keeps TypeScript's own-key order, its field initializers' view of the parameter properties (`a: number = this.value` has TS2729 and reads `undefined` only under ES2022 define semantics, `7` in the other three), its diagnostics, accessor definition versus assignment and the property definition itself, in all four configurations.
- Lira and Python refuse a kept constructor at its path with `ts.syntax.Constructor` and a hint that names this decision. Portable coverage drops accordingly: TypeScript classes with parameter properties no longer reach Lira or Python. The portable path is the explicit form written in the source (declared fields, plain parameters, `this.x = x` after `super(...)`), which keeps its links (D099, LIRA-108) and its Lira and Python output. A separately validated portable lowering would need its own reading and IR paths and is not part of this decision.
- Documents that hold the parameter property as a kept constructor are exchange version 2, because of the opaque member. Saved documents with the former lowered (explicit) form stay version 1, load, and print as that explicit class.
- Refined by D115: the supported native form is modeled as `ts.parameter_property` parameters; the opaque constructor remains the fallback.

## D115 — Structured native parameter properties (follow-up to LIRA-116)

2026-12-23. D114 kept every parameter-property constructor as opaque text. That is exact, but the whole constructor (its parameters, defaults and body) had no structure, links or facts. This decision models the native syntax itself, without lowering it, pinned to TypeScript 5.9.3.

- A parameter of a class constructor implementation may be `{ kind: "ts.parameter_property", name, type, modifiers, optional?: true, default? }`. `modifiers` keeps the source order: one of `public`, `protected`, `private`, then optionally `readonly`, or `readonly` alone. Plain parameters next to it keep their D106 form.
- The TypeScript writer prints each one in the actual constructor signature, with its real modifier order. It never adds a field, a `this.x = x` write or anything else, so the reprint is the same TypeScript program, and TypeScript keeps deciding initialization order, own keys, field initializers' view (TS2729 only under ES2022 define), definition versus assignment and the ES2015 `Object.defineProperty` call, in all four class-field configurations. The four-mode tests run the source and the reprint against D114's controls (base and derived classes, a Proxy-returning base, a re-prototyped constructor, a replaced `Object.defineProperty`, inherited and same-class accessors) and add evaluation-order, arity, optional and modifier-order cases.
- The IR declares only the real parameter. Reads of `x` (in defaults and the body) link to that parameter, the parameter's span is its whole declaration with modifiers, and `this.x` links only its receiver. There is no field member, write, receiver link, write fact or symbol for a property. Facts never evaluate defaults (D106).
- The whole constructor keeps its exact text (D114) when the reprint cannot be shown to be the same native program: a decorated, destructured, rest or `this` parameter property, `optional` with a default (TS1015), any other modifier or order (`override`, `readonly public`, a repeated modifier), a default that reads `this` or `super` (LIRA-110, conservatively also inside nested functions), a constructor without a body (an overload signature, TS2369), or any opaque type, parameter, default or body part.
- The TypeScript writer refuses a malformed or misplaced one: modifiers that are not such an ordered list, `rest`, both `optional` and `default`, a missing type key, a name `this`, or a parameter property in a method, function, lambda, signature or bodyless constructor. The checked re-import also refuses any other drift.
- Lira and Python refuse `ts.param.property` (with `ts.param.optional` and `ts.param.default` where they apply) at each parameter's path, from the keyword check before any writer runs. The Lira writer also refuses it itself, so it can never drop the modifiers. The portable path stays the explicit form written in the source.
- Exchange version 2, like the opaque constructor it replaces; version 1 refuses it. Version 3 is not needed: the prior package (4b9172f) checks a TypeScript-profile document by printing and re-reading it, and its reader keeps such a constructor opaque, so the IR differs and the document is refused; its compiler-free entry refuses TypeScript profiles, and its Lira path re-parses the printed DSL and refuses the changed IR.
- Saved explicit documents (D085 output, fields plus writes) are unchanged ordinary version 1 classes. Nothing infers that they came from parameter properties.
- Re-measured the exact pinned frozen files: all six strict round trips, graph stability and canonical compiler diagnostics remain equal. Ky and Immer measurements are unchanged. VS Code modeled declarations 347 to 355 (opaque 10 to 6), modeled types 625 to 636; all four opaque constructor roots are now modeled. One opaque postfix increment expression is now visible inside the modeled constructor. Python and NodeNext behavior are unchanged.

## D116 — Native import evidence is opt-in and kept apart from the virtual graph (LIRA-117)

2026-12-23. The frozen gate's `graphRoundTrip` says only that Lira's virtual graph survives regeneration. It can stay `equal` while the compiler binds something else. In a NodeNext `app.mts`, `import { id } from "./dep"` links to `dep.ts` (or `dep.lira`) in `resolveProject`, but TypeScript reports TS2835 and binds nothing. The default resolver must not change, so the comparison is a separate function.

- `compareNativeImports({ files, entry?, compiler })` in `@mmilad/lira/typescript` compiles the TypeScript files of the map with TypeScript 5.9.3 and compares the checker's targets and declarations with `resolveProject`. Its `virtual` part is the unchanged `resolveProject` result. `resolveProject` and both package entries keep their behavior.
- `module` and `moduleResolution` must be given explicitly, as one entry of a table of module systems. Only `NodeNext`/`NodeNext` is implemented. Adding a system (such as Deno) means adding a table entry with its own host rules and tests, not loosening the check. The other options are a closed list: `target` ES2022, pinned `lib` names, `strict`, `verbatimModuleSyntax` and `allowImportingTsExtensions`. Unknown, malformed or unsupported options are refused.
- The host serves only the map's TypeScript sources and `package.json` files, plus the standard library files already pinned by the analysis platform (the playground serves the same set). There is no disk, network, `node_modules`, `@types` or user-path fallback, so package lookups find only packages supplied in the map. Paths must be canonical (NFC, relative POSIX, no dot segments or characters that some file systems reinterpret). Case-only differences and file/directory clashes are refused, because another file system would merge them.
- Per edge, the checker's module symbol is the native target. Per item, the checker's alias target gives every declaration span. Each comparison records the native state, the virtual state from the documented link and issue fields, a status (`verified`, `mismatch`, `missing`, `unverified`) and a reason. A missing module, a missing named export, an alias that reaches nothing, an unresolved virtual edge and opaque, ambiguous or cyclic virtual answers stay distinct. `verified` needs the same file and an exact span, a virtual declaration that contains the native one (`contains`, reported as such) or the same module for namespaces. Nothing is guessed. Names the virtual map does not model are `nativeOnly`, unmatched virtual links are `virtualOnly`, and unresolved specifiers are `omissions`. Native diagnostics are listed by themselves.
- The frozen gate reports `nativeEvidence` from the original files under its own caps (NodeNext, the manifest's `lib` and synthetic `package.json` type), next to `graphRoundTrip`. `baselineSummary` is unchanged. The measured native evidence from all three exact pinned slices is recorded under `nativeEvidence` in `test/frozen/typescript-baseline.json`; the CLI compares it independently of the unchanged existing snapshot. Ky: 1 verified edge and 1 verified binding (contains), 2 missing edges. Immer: 2 verified edges, 10 missing edges, 11 unverified bindings. VS Code: 2 verified edges, 3 missing edges, 1 exact verified binding and 1 opaque unverified binding. These slices deliberately omit dependencies; none establishes whole-project agreement.
- Review follow-ups (2026-12-23), additive:
  - Directory prefixes that differ only by case (`A/x.ts`, `a/y.ts`) are collisions too.
  - `export * as ns from` is a measured `namespace-reexport` binding at its `* as ns` range. It is compared by module against the module's export list and the edge target (D103). A string name the virtual map keeps opaque is `nativeOnly` (`virtual-unsupported`).
  - A diagnostic without a start keeps only its file.
  - `matched` names the single native declaration that `exact` or `contains` refers to, for example the implementation of an overloaded function. All native declarations stay listed, and `contains` over several declarations is `unverified` (`ambiguous-containment`).
- Not compared: dynamic `import()`, import types, triple-slash references, `paths`, project references, `.cts`/`.tsx`/JavaScript files and other module systems. Agreement is evidence for one configuration and one map, not a readiness claim.

## D117 — Native access chains are a TypeScript-only expression kind (LIRA-118)

2026-12-24. The pinned frozen files keep access chains as opaque text when the ordinary forms (`ref`, `member`, `call`, `invoke`, `index`) cannot express them: Immer's `value.constructor?.[DRAFTABLE]` and `value[DRAFT_STATE].base_`, VS Code's `array.splice(from, 1)[0]` and `results.find(r => r.ok)?.element`. Mapping these onto the shared forms would decide short-circuit, receiver and grouping semantics that TypeScript already defines, and the shared forms have no optional variants. So they stay native.

- `{ kind: "ts.chain", base, segments }`. `base` is a `ref` (a name or `this`) or a nested `ts.chain`, which always means the parenthesized group `( ... )` around an optional chain. Each segment is `{ segment: "property", name, optional }`, `{ segment: "element", index, optional }` or `{ segment: "call", args, optional }` in source and evaluation order. `optional` is always present and is true exactly for `?.`. So `o?.a.b` (one chain, short-circuits as a whole) and `(o?.a).b` (a group: `.b` reads `undefined.b` and throws) are distinct IR.
- The reader keeps the ordinary forms wherever they apply: a node outside an optional chain is read the ordinary way first, and only if that is unsupported does it become a chain. The attempt is rolled back completely (links, declarations, opaque nodes) before the chain is read. Every node inside an optional chain is a chain, so nothing after `?.` is ever split off.
- This fixes a pre-existing defect: `a?.[0].g()`, `a?.b().c()` and `a?.[0][1]` were an `invoke` or `index` on an opaque receiver and printed as `(a?.[0]).g()`, which throws instead of short-circuiting. They are now one chain.
- Rejected and kept as opaque text, as before: generic calls (`f<T>()`), `super` bases, non-null assertions, private names, tagged templates, other bases (literals, `new`, parenthesized non-optional expressions) and statement-level optional calls (`a?.b()` as a statement keeps its D059 opaque statement).
- The TypeScript writer prints the chain exactly as written: `.name`/`?.name`, `[i]`/`?.[i]`, `(args)`/`?.(args)`, and a group in parentheses. A chain is printed bare as an index target or method receiver only where the reader reads the result back as that index or invoke; otherwise it is parenthesized. The writer refuses malformed chains: no segments, a missing or non-boolean `optional`, unknown segment kinds or keys, an invalid name, a base other than a plain `ref` or a chain. The checked re-import refuses everything else that would read back differently (for example a group around a non-optional chain, or an `index` around an optional chain).
- Spans: the chain, its base and each segment (the prefix ending at that segment), each index and argument. Links come only from real name reads: the base name and the names inside indices and arguments. Property names are never linked and no member or call target is resolved.
- Facts follow the evaluation order: the base once, then per segment its index or arguments and the read or call of the prefix. From the first optional segment on, every event of the chain (including those inside later indices and arguments) carries `conditional: true`; arguments of a conditional call are not reported as forwarded. As a `set` target, the last segment is the write. `describe` and `value` print the chain as written.
- One keyword, `ts.chain`, per chain. Lira and Python refuse it at its path and span, with a hint naming LIRA-118, before any writer runs. TypeScript writes it.
- Exchange version 2, like every `ts.` kind; version 1 refuses it. Version 3 is not needed: the prior writer (f16c791) throws on the unknown kind, so its checked JSON path refuses such a document, and its Lira path refuses unknown kinds too. A saved document from before this change keeps `x?.name` as opaque text; the reader now models it, so that document is refused as modelable text (D059) and must be saved again.
- Runtime evidence (authored fixtures only, source and reprint run side by side): null and undefined short-circuit while `""` and `0` do not, an optional index or call argument is not evaluated when skipped, `s.speak?.()` keeps `this`, `(o?.a).b` throws while `o?.a.b` is `undefined`, nested call and index parts run once in source order.
- Frozen effect: all four pinned access roots recovered at the same paths and spans, with no opaque child. Across both LIRA-118/119 the exact six files remain strict; graph stability, native import evidence and canonical compiler diagnostics are unchanged. Expression modeled/opaque counts Ky 87/12 to 92/10, Immer 269/8 to 283/3, VS Code 1199/17 to 1214/12; VS Code modeled types 636 to 638. Remaining access opacity includes generic calls, unsupported parenthesized bases and non-null calls. No claim of complete TS support.

## D118 — Native type tests typeof and instanceof are TypeScript-only (LIRA-119)

2026-12-24. `typeof x` and `x instanceof C` are kept as opaque text in the pinned frozen files (five `typeof` roots in Ky, Immer and VS Code, three `instanceof` roots in Ky and Immer). Their semantics are native: `typeof` of an undeclared name is `"undefined"` but throws in the TDZ, and `instanceof` calls a custom `Symbol.hasInstance`. Python has no equivalent that keeps all of this, so neither maps to a shared form.

- `{ kind: "ts.typeof", expr }` and `{ kind: "ts.instanceof", left, right }`, read from the actual syntax. Precedence is the parser's: `typeof (a + "s")` and `typeof a + "s"` differ, `!v instanceof C` is `(!v) instanceof C`.
- The writer prints `typeof X` bare (it binds tighter than any operand the writer prints bare) and `instanceof` in parentheses, like `binary`; a for clause root and an index target use the same rules as `binary`. The added parentheses are a documented benign normalization: they change the native AST but not the program or the IR. The pre-existing `!(v)` printing of `!` changes a diagnostic excerpt such as TS2358 on `!v`; the strict round trip reports that rather than hiding it.
- Links: an undeclared name is `unresolved`, a TDZ read binds to the later declaration, and a parameter shadowing a module name binds to the parameter. No binding is invented for the right operand of `instanceof`.
- Facts: the operand reads, then a `typeof` event (operand) or an `instanceof` event (the test). Facts do not claim which `Symbol.hasInstance` runs.
- Keywords `ts.typeof` and `ts.instanceof`; Lira and Python refuse them at their path and span with a hint naming LIRA-119. Exchange version 2 and the same compatibility argument as D117.
- Frozen effect: all five typeof and three instanceof roots recovered exactly, with no opaque child. The three-slice snapshot records the measured combined delta described in D117. The installed prior package at f16c791 rejected new version-2 documents containing each of the three variants with invalid-json-ir and no output.

## D120 - Native type-erased expressions and generic invocations (LIRA-122)

TypeScript-only ts.as, ts.angle, ts.satisfies, ts.non_null and ts.new retain native operand/type syntax. Native chain call segments optionally carry ordered type arguments; non-null segments erase without adding runtime reads. Grouped assertion bases preserve receiver and optional short-circuit boundaries. Each type use has an explicit source range and no lexical runtime reference. Unsupported inner types or expressions retain genuine opaque text; no cross-language lowering. Exchange v2, explicit portable refusal. Exact frozen 13 requested roots recovered; Ky exposes two nullish expression children and two literal-type children; VS Code exposes NeverKeyword and unrelated opaque statements. Canonical compiler diagnostics, native graph evidence and six structural round trips remain unchanged. Raw AST normalization of unnecessary parentheses is documented and strict check still verifies IR/diagnostic parity. Literal runtime and compile-time controls use authored specimens only.

### D121 (LIRA-124) Native object and value expressions

Use separate TS-native expressions for `in`, `??` and object literals requiring spread, computed keys or `__proto__` setters; existing simple record shapes remain unchanged. Preserve property evaluation order and genuine spans, no synthetic field/member writes, native compiler coercion/short-circuit and no portable lowering. Keep unsupported whole object methods/accessors and invalid logical/nullish combinations opaque. Five measured native roots in Ky and Immer become structured; six frozen files remain strictly round-trippable and partly opaque.

### D122 (LIRA-126) Native type atoms and compositions

Retain object/never/symbol/bigint as distinct native-only type nodes, literal tokens exactly (not rounded/cooked), intersections as ordered native operands, and tuples as ordered type entries carrying genuine element spans/label/rest/optional flags. Readonly wraps its genuine tuple operand. No invented declarations, type resolution or runtime reads; strict compiler diagnostic and AST/IR gates preserve native meaning, portable outputs refuse. Five frozen roots recovered, Ky is.ts becomes modeled rather than opaque (not a universal readiness claim); other native evidence and graph/diagnostic parity unchanged.

### D123 (LIRA-128) Native function annotations and aliases

Retain native parameter names, exact type operands, this/optional/rest and ordered generic binders in ts.function, including supported named result predicates/assertions. Keep proven portable simple callback shapes and record aliases unchanged. Native type aliases are type-only declarations with exact source spans, generic bounds and explicit opaque unsupported children; no invented runtime declarations, no inferred recursive type resolution or namespace merge. Compiler-diagnosed invalid function modifier/order and default parameters stay authentic opaque text. Eight targeted frozen roots recovered, arraysFind.ts becomes modeled (three frozen files still partly opaque), native evidence and graph/diagnostic parity unchanged.

### D124 (LIRA-130) Native structural type declarations and signatures

Type-only structural syntax is independent of executable class and callable implementation. Preserve ordinary generic native interfaces with ordered plain-name (including parameterized) heritage, property/method/index/call/construct signatures and exact binder/member ranges. Retain the proven plain shared record/interface forms and keep unsupported member syntax explicitly opaque; compiler-diagnosed newly modeled forms remain exact text rather than normalizing diagnostic excerpts. A project-only constraint can be invisible to the isolated checker; preserve exact opaque heritage, signature or dependent binder/type-literal text if a type use depends on an external alias, a transitive same-file type declaration or an inferred local value/class member and its native spelling would change. Valid exact-spelling controls remain structured. This prevents project-only TS2344 excerpt drift without suppressing diagnostics or guessing constraints. Type-level declarations have a type-only export lane, not runtime links or facts. Version 2 only; no portable lowering, inherited member resolution or inferred interface merging. Frozen VS Code IMutableSplice and three index-literal return roots recover at exact spans; all six strict, canonical diagnostics, native graph evidence and graph roundtrip unchanged. The real pinned date-fns virtual closure now exposes all 109 top-level roots with four still partly opaque source files, exact verified type bindings 6 to 28 and no native errors/omitted dependencies. Root coverage is not complete structural support.

### D125 (LIRA-131) Contextual native iterable spread

Model `...operand` as `ts.spread` within argument or array element slots with an authentic operand and exact optional noncanonical spelling. This preserves project-only diagnostic excerpts without guessing the callee signature or iterable type. Checked emission re-imports and compares the entire IR, rejecting stale or inconsistent spelling, and keeps unsupported operands explicitly opaque. Array holes in spread arrays are contextual `ts.array_hole`, including trailing holes. Native argument order, iterator execution, method receiver, optional short-circuit and constructors remain TypeScript syntax; no fixed-arity expansion or portable lowering. Spread calls cannot become single-value console/append builtins. All five frozen Ky and VS Code modeled spread roots recover at exact source ranges, with modeled operand roots. All six strict, canonical diagnostics, native graph evidence and graph roundtrip unchanged. Date-fns real closure remains unchanged. Version 2 only.

### D126 (LIRA-132) Native operator and thrown-value syntax

Model the remaining frozen loose equality, bitwise OR, chained assignment, delete, postfix update and TypeError throw roots as native-only shapes. Native spelling is retained and validated jointly with structured children so compact/project-only diagnostics keep their original excerpts; no diagnostic normalization or coercive portable lowering. A native operator used as a statement preserves original grouping; arbitrary throw preserves the actual value. Existing shared strict equality, portable Error-message throw and explicit compound assignments are not changed. Standalone ++/-- also require exact native syntax, because shared +=1 / -=1 changes coercion and BigInt. The existing bounded for-header clause contract and parameter-property constructor default boundary are unchanged: a new native operator default keeps the complete constructor opaque. The six-file gate is still strict; Ky now has two fully modeled files, Immer only one opaque declaration, VS Code retains explicit unrelated roots. Native diagnostic and graph roundtrip evidence unchanged. Execute authored controls only; no external source execution. Exchange v2, explicit portable refusal; no claim of general lvalue/destructuring or arbitrary syntax coverage.

### D127 (LIRA-133) Explicit NodeNext declaration-file resolution

Keep the legacy virtual resolver and its recorded native mismatches unchanged; `resolution: "NodeNext-declarations"` opts the TypeScript project and native comparison APIs into a bounded independent relative policy which consumes explicit package metadata. Nearest package type and .mts/.cts format determine extensionless CJS vs ESM; explicit source/declaration suffix and emitted suffix mappings prioritize TypeScript sources over same-stem declarations, and unknown physical decoys or package directory entry algorithms are not guessed. DeclarationOnly provenance is separate from syntactic type/value lane: compile-time declarations can be exact verified links, not proven runtime modules, and declaration endpoints are excluded from runtime-source reach/cycles. External declaration modules have ambient implicit named exports only absent explicit export declarations/assignments; imports are not implicit exports, declaration scripts are not module targets, unsupported providers and multiple declarations remain unverified. Pinned real type-fest four declaration sources at 68469722a9521122b6cb40376c4c4544aef28228 improve from three legacy edge/binding mismatches to three exact verified native compiler edges and declaration spans in the explicit mode, zero native diagnostics/omissions. No execution, general package exports or ambient-module support is claimed. Existing single-quoted TS2834/TS2835 excerpt drift is observable raw and canonical in both modes and remains a separate source-spelling follow-up; no diagnostic normalization or default policy change.

### LIRA-136 Extensionless module specifier diagnostic spelling

Retain the exact noncanonical string token beside the cooked relative extensionless module source for modeled static imports and re-exports. TS2834/TS2835 can be project-only; exact token preservation avoids changing their raw diagnostic excerpts without guessing compiler resolution or canonicalizing new diagnostic codes. Existing canonical module forms stay unchanged. Extensionful, dotted and bare specifiers are explicitly outside this narrow fix; existing raw TS2307 differences and D098 canonical parity remain. Broader spelling preservation needs independently reviewed portable/legacy compatibility evidence. Version 2, checked re-import, exact source maps, explicit native-only spelling.

### LIRA-137 Complete modeled static module token provenance

Expand LIRA-136 to extensionful, dotted, bare and scoped module string tokens, with compiler-independent exact cooked value validation and no eval. Native raw TS2307/TS2792, TS2834/TS2835 diagnostics preserve exact quote/escape excerpts. The existing D098 diagnostic identity still applies to independently supplied differently quoted input; no new normalization. Legacy documents retain canonical spelling; portable semantic projection validates and removes only module spelling provenance, not import/export/type-only semantics. Original source and emitted token ranges and native JSON v2 retained. Frozen Ky and VS Code raw diagnostic parity changes from changed to equal, with all counts, canonical and graph evidence unchanged.

### D128 (LIRA-139) Exact native grouped declarations and ordinary nested functions

`ts.variable_group` projects ordered plain declarators (let/const/var with two or more declarations) and their compiler-owned spans/links, retaining the actual grouped statement rather than splitting it. `ts.nested_function` projects a unique ordinary named function declaration directly in a callable body, with its own parameters, scope, captures, and authentic child statements; block-level declarations, duplicate/merged symbols, overloads, generators, generic or modified nested declarations remain opaque. Exact source text is the native emission authority for both shapes; the raw writer always refuses them, and checked TypeScript conversion validates its private exact-text candidate with the pinned compiler before releasing it. Checked JSON rejects disagreements or injection. No caller-supplied verifier; source maps come from actual unmarked output compiler spans. Compiler duplicate diagnostics disqualify even recovered singleton symbols, including related earlier top-level export ambiguity. No synthetic arguments declaration, no guessed initialization execution or shared expression type inference for these units; forwarding is conservatively suppressed where native declarations shadow an input. Declaration links are lexical facts, not proof of TDZ safety. Existing single let/const, module functions and portable paths stay unchanged. These variants need v2 and refuse portable emission. Frozen VS Code two original roots recovered, statement opaque 3 to 1; declaration keyword nodes 361 to 364, statement 282 to 290, expression 1258 to 1293, type 716 to 721. All six frozen round trips and raw/canonical compiler and graph baselines remain unchanged; authored controls only execute authored code.

### D129 (LIRA-141) Compiler-selected supplied bare declaration targets

Extend only explicit NodeNext-declarations mode. Relative rules and legacy resolver stay unchanged. Fixed pinned TypeScript program on the same validated virtual map selects a bounded exact package export's actual declaration source; require a supplied nearest package metadata exports map, exact safe names/targets and no duplicate metadata keys. Support ordered types/import/require/default condition selection and scoped package paths; package source/runtime selections, unsupported exports shapes, ambiguous declarations, and unknown or unsupplied scopes are never guessed. Blocked subpath targets stay missing even when an unexported physical declaration exists. The native comparator compiles independently over the supplied map and verifies genuine IR declaration spans, while package selection itself is compiler-driven. For unique explicit script ambient string modules, direct named imports of one supported function signature/type alias/interface have exact actual compiler member spans and explicit opaque module root provenance; no fabricated member IR paths. Ambient namespace/forwarding, wildcard, augmentation, duplicate/merged and other unsupported declarations are unverified. Syntactically valid but unsafe/duplicate package exports do not authorize any package target; a distinct unique ambient module selected by the compiler can still verify only its actual declaration provenance. These links/edges are declaration-only regardless of syntactic value/type lane; no runtime source graph or host/network/package-manager access.

LIRA-143: ordinary TS expressions retain existing shared semantics; native signed remainder, exponentiation and unary plus use exact verified projections rather than silently widening portability. Direct string-literal interpolation templates have distinct native cooked chunks and interpolation operands, preserving exact token spelling without changing shared template.parts semantics. This covers previously refusing adjacent/empty substitutions and previously value-equivalent standalone/mixed literal substitutions, now explicitly native-only. Raw writers cannot bypass compiler verification for the new forms. Scope excludes tagged templates and uncertain for-header/parameter-property contexts.

### LIRA-145 Native class computed elements and modifier controls

Model an anonymous computed member's actual key expression, supported field or ordinary callable children and modifiers, not a member identity. Preserve the complete containing class text to keep key evaluation, native class-field initialization/receiver semantics and compact diagnostic excerpts. Checked re-import verifies the complete unit; raw projection emission and portable output refuse. Lexical key spans and true callable receiver paths are distinct, no invented member symbol ID or inferred dynamic target. Compiler-diagnosed duplicate binders, unsupported key receiver/arguments, computed interface members and additional class syntax stay outside the scope. Authored controls verify modifier erasure, key side effects, static/instance/derived order, symbols and accessors under ES2015/ES2022 define/assignment modes; no upstream code execution.

### LIRA-147 Native async callable expressions, IIFE and general await

Use exact native expression/statement projections for async arrows, ordinary function expressions, immediate callable invocations and bounded ordinary trailing access chains, and general await operands; preserve existing shared simple async declarations/direct call await and ordinary arrow paths. No inferred dynamic callee, promise timing or runtime execution facts. Child spans and compiler lexical scopes distinguish arrow receiver/capture from ordinary receiver/self-name, implicit arguments unknown. Only in new native callable scope, shared-record shorthand must use the compiler's value symbol (not the record property symbol). Raw and portable emitters refuse new forms; checked full-unit re-import validates children and exact text, maps unmarked generated compiler spans. Generators and async generators, unsupported generic/modified or ambiguous recovered binders remain opaque. Authored ES2017/ES2022 controls execute only authored original/reprint sources. Frozen authentic VS Code IIFE and async arrow are read and hash verified, never executed.


### 2026-12-24 - API follow-on planning scope (LIRA-185, LIRA-186; design only)

The frozen vision separates semantic intent from target syntax and makes modules the compilation/identity boundary. The owner approved planning both qualified logical module imports and existing relative file-path imports after [Issue 75's concrete example](https://github.com/mmilad/Lira/issues/75#issuecomment-8043852539). Canonical identities must not depend on physical paths; an explicit source map and a resolved module/export-symbol graph should support backend-owned safe layouts. See the [external writer RFC](external-plugin-api-rfc.md) and LIRA-185 for proposed boundaries and examples. No grammar, IR version or implementation approved.

Backlog only: the owner also wants optional configuration/custom-settings generation eventually. LIRA-186 defers data-format adapter discovery until module SDK conformance and a concrete consumer; keyword mapping alone cannot preserve every data format's structure, types or quoting semantics. No rule DSL, executable configuration evaluation or new core requirement. This must not block core SDK work, optional project capabilities or TypeScript readiness. LIRA-176 remains open; implementation and syntax decisions remain separately gated. No existing decision, matrix, DSL, corpus or experiment changes.

### 2026-12-25 - Separate language readers and writers (issue 106)

milad decided to register all languages through the registry instead of keeping built-in parsers. Lira, TypeScript and Python are now separate definitions in `api/languages.mjs`, and `api/conversion.mjs` is one dispatcher that looks up the reader by input and the writer by target. A scoped host holds one registry, not one API per input language.

- Writers have no optional dependency and are always registered. `createLira()` without plugins therefore keeps writing `ts` and `py`. A known language without its parser stays registered as unavailable and refuses with the entry to import.
- A writer receives the validated unit and the checked services of the language it came from. TypeScript input still reaches Python only through the compiler checks of LIRA-51, and Python ordering is still checked before `ts` and `lira` output (LIRA-79).
- JSON goes to the reader of its source profile. The `/typescript` entry keeps reading every document through its compiler-backed reader, because its results are public behavior.
- Definitions are branded and internal. External readers stay deferred (LIRA-183), and the external writer contract is unchanged.

### 2026-12-26 - r2 external writer contract (LIRA-208, issue 109)

The owner authorized integrating PR #188 for `if` and `else` in the r2 writer contract, subject to independent review and verification. Built-in languages are not affected. The proposed later r3/r4 revisions, loops and wider constructs, and external writer admission of native TypeScript/Python inputs (LIRA-207, issue 108) remain design proposals requiring separate owner approval. No implementation or sequencing commitment is made for those proposals.

- Each step is a new frozen revision that contains the previous one. `lira.portable.v1.r1` keeps its exact bytes. The first step, `lira.portable.v1.r2`, adds `if` and `else`.
- A writer accepts exactly one revision and only ever receives programs inside it. Writers for older revisions keep working without changes.
- A valid program outside a contract is refused with one issue per unsupported construct, with its keyword, path and source range, instead of the first field that does not fit.

See section 13 of the [external writer RFC](external-plugin-api-rfc.md) for the steps and the alternatives.

### 2026-12-26 - r3 external writer contract (LIRA-208, issue 109)

`lira.portable.v1.r3` adds local variables, constants and assignment to r2. r1 and r2 keep their exact bytes. On 2026-12-26, the owner separately authorized integrating PR #196 for this r3 scope, subject to independent review and verification. That authorization does not extend to r4 calls, loops or wider constructs, or external writer admission of native TypeScript/Python inputs (LIRA-207, issue 108). Those remain design proposals requiring separate owner approval; the owner-gating recorded in the r2 entry otherwise remains in force. No implementation or sequencing commitment is made for those proposals.

- An omitted type stays omitted. The writer derives it from the initial value, because the contract passes on the checked program and adds no facts of its own.
- A variable needs a type or an initial value, and a constant needs an initial value. Lira accepts less, but a writer could not declare such a local.
- Shadowing in nested statement lists is allowed, because it is valid Lira. A writer whose target has no block scope has to rename or refuse.
- Module-level variables and `readonly` stay out.

### 2026-12-26 - r4 external writer contract (LIRA-208, issue 109)

`lira.portable.v1.r4` adds calls between functions of the module to r3. r1, r2 and r3 keep their exact bytes and admit the same programs as before. milad approved building this step in the Claude project on 2026-12-26 ("Both, more code first", which covers `if`, variables and calls). Its integration follows the same review and authorization as r2 and r3.

- Only call expressions are added. In this contract functions have no effects, so a call statement would do nothing until `void` functions or `print` are added.
- r4 proves the primitive type of every value, not only of initializers and assignments. A function name is therefore never a value. The earlier revisions admit `return g` for a function `g`, which is not valid TypeScript, and stay as published.
- A refusal by an older revision names the first later revision that admits the whole program, or none.
