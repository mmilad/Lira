# Lira Roadmap

> **Settle semantics before locking in implementation.** The two runnable apps now provide a regression baseline. The next experiment tests whether existing source can also produce useful Lira IR.

## Active work in Plantool

The [Git-tracked plan](../../.plan/) records the completed LIRA-001 experiment as LIRA-1. LIRA-2 and LIRA-3 cover conversion correctness and validation. Packaging, wider language support and controlled English remain in planning. The design documents and decision log record the language contracts.

From the checkout, run `plantool tree` for the backlog, `plantool next` for ready tasks or `plantool serve` for the local UI. The plan was created with `@mmilad/plantool@0.1.3`. Plantool is optional for building and testing Lira.

## Source import experiment

[LIRA-001 — Bidirectional representation](lira-001.md) has a [working proof of concept](../bidirectional.md) and [measured results](lira-001-results.md) under [D038](decision-log.md#d038--evaluate-source-input-alongside-the-dsl). First compare one typed function from both frontends. Then test omitted annotations, bindings, accessors and closures on a fixed TypeScript sample. The experiment brings a small part of M6 forward for source diagnostics. It does not depend on M5 packaging, HTTP support or the registry migration.

## Runnable application baseline

The same Lira source produces TypeScript and Python for both `notes_app` and `api_service`. Keep their stdout parity checks as the regression gate for future changes. The app-driven milestones below remain the guide for growing the portable DSL.

## Where we are now

The semantics-first exploration (phases below) is largely done, and implementation has landed ahead of the original "Phase 10":

| Area | Status | Where |
|---|---|---|
| Declaration model (kinds, modifiers, order, visibility, export) | done (v0) | `lira_keyword_dsl.mjs`, [keyword-matrix-v0.md](keyword-matrix-v0.md) |
| Module model (import/alias/namespace/export) | done (v0) | [keyword-dsl-v0.md](keyword-dsl-v0.md) |
| Values, expressions, calls, construction | done (F3, F4) | executable DSL |
| Binding and mutation (`variable`/`constant`/`assign`/`set`) | done (F2) | executable DSL |
| Functions, methods, constructors, interfaces | done (F1, F5–F7) | executable DSL |
| Control flow (`if`/`else`, `for`-in, `throw`) | partial | F10, F13, F15 |
| Types (string/number/boolean/null, nullable, `list`/`map`, named) | partial | F12, F14, [target-mapping.md](target-mapping.md) |
| Parser + validator | implemented | `tools/lira_keyword_dsl.mjs` |
| Canonical IR | implemented (v0) | parser output |
| Backends / transpilers | early: TypeScript + Python | `tools/emitters.mjs` |
| Golden test pipeline | implemented | `tools/lira_pipeline.mjs` |
| Runtime parity harness | implemented for apps | `tools/lira_runtime.mjs` |
| Portable `print` / `append` / `main` entry | done | D034–D036 |
| Module/import resolution (relative Python) | done | D037 |
| Portability policy (strengths, fail-closed) | partial | validator rejects; emitters don't yet emit diagnostics |
| Traceability (node IDs, source maps) | not started | — |
| Packaged `compile()` API + CLI | not started | — |
| SLM experiment | not started | — |

### Runnable app progress

Most M1–M3 blockers are now addressed:

1. ~~Module/import resolution~~ — Python relative imports + `__future__` annotations (D037).
2. ~~Entry point / runner~~ — `main.lira` + auto bootstrap (D036).
3. ~~Observable output~~ — `call print` (D034).
4. ~~`async` return types in TS~~ — `Promise<T>` wrapping.
5. ~~Emit only diffed as text~~ — `notes_app` and `api_service` run in `npm test`.

Remaining gaps: packaged CLI, compile-only gate without run, HTTP/network primitives for real API servers.

## Application milestones and remaining work

Ordered milestones. Each keeps the existing discipline: a decision-log entry, a [target-mapping.md](target-mapping.md) row when a construct is new, and golden tests.

### M1 — Emit valid, compilable modules
- Decide and document `module` → file mapping per target (D016 follow-up): relative Python imports (`from .models import Note`), TypeScript specifiers (and whether `.js` extensions are emitted).
- Fix `async` callables to emit `Promise<T>` in TypeScript.
- Add a **compile gate** to the pipeline: type-check/parse the emitted output (e.g. `tsc --noEmit` for TS, `python -m py_compile` or `mypy` for Python) so "compiles" becomes a tested property, not an assumption.

### M2 — Program entry + observable output
- Add a portable way to mark an entry point (e.g. a designated `main` function) and emit a runnable entry file per target.
- Add one portable output primitive (candidate: `call print(expr)` → `console.log` / `print`) with a decision-log entry and target-mapping row. This is the minimum needed to observe behavior.

### M3 — Runtime parity harness
- Extend the pipeline to **build and run** the emitted TypeScript (Node) and Python for the PoC app, capture stdout, and assert the two produce identical observable output.
- This upgrades the guarantee from "golden source" to "golden behavior" and directly validates the north star.

### M4 — Feature fill, driven by the app
- Add only what the notes PoC actually needs, in small slices with tests. Likely candidates, in rough priority: confirm number/boolean literal coverage and string handling; then evaluate whether the app needs `while`, `break`/`continue`, or `try`/`catch` (each still deferred — promote via the revision protocol only if the app requires it).
- Resist scope creep: if the app doesn't need a construct, it stays deferred.

### M5 — Packaged compiler API + CLI
- Extract a stable `compile(ir, options) -> { files, diagnostics }` from the emitters and wrap it in a small `lira` CLI (`lira compile <file> --target ts|py`) so the PoC builds outside the test harness. Cap targets at three until the API is proven (TypeScript, Python, then PHP with its own mapping column).

### M6 — Traceability (supports later repair)
- Attach stable node IDs to IR and emit a source map (IR node → generated range). Not required to *run* the PoC, but it is the foundation for diagnostics and semantic repair, so it comes right after the app runs.

## Later — SLM experiment

Once the compiler path is trustworthy and the PoC app runs, revisit the original research question by comparing direct SLM code generation against `prompt → SLM → Lira → deterministic compiler`.

Measure: valid program rate, semantic task success, parser vs compiler errors, repair attempts and success, tokens generated, latency, and performance by model size. This can support or disprove the research claim behind Lira.

---

## Appendix — original semantics-first phases (reference)

The project was designed from the canonical semantic model outward. These phases guided the work above and are kept for reference; most are now reflected in the decision log.

- **Phase 0 — Define the contract.** Lira is a language-independent semantic representation and compilation interface for humans, tools, and models. Canonical IR is the compatibility boundary; backends consume IR, never raw `.lira` text (D001).
- **Phase 1 — Declaration model.** `define`, kinds, modifiers, ordering, valid combinations, visibility, inheritance, export (D002–D010).
- **Phase 2 — Module model.** Imports, aliasing, namespace, export operation vs modifier (D008, D013).
- **Phase 3 — Values, expressions, calls.** Literals, refs, member/index access, calls, construction, operators (D021, D022, D027, D029).
- **Phase 4 — Binding and mutation.** Declaration vs init vs rebind vs property/index mutation; `variable`/`constant`/`assign`/`set` (D020, D024).
- **Phase 5 — Functions and methods.** Params, returns, async, static, visibility, abstract, constructors (D019, D023, D024).
- **Phase 6 — Control flow.** Smallest useful set: `if`/`else`, iteration, `return`, `throw` (D028, D030, D033). `while`/`try`-`catch`/`match` intentionally delayed.
- **Phase 7 — Type system.** Start small: string/number/boolean/null/optional, collections, named types, return types (F12, F14). Avoid recreating TypeScript's type system.
- **Phase 8 — Portability policy.** Every backend feature is `exact` / `compatible` / (later `emulated`) / `unsupported`; prefer correctness over successful compilation ([target-mapping.md](target-mapping.md), D026).
- **Phase 9 — Traceability and diagnostics.** Stable node IDs and source-to-IR / IR-to-source mappings (see M6).
- **Phase 10 — First implementation.** Node/JavaScript host; parser, IR, validator, shared backend surface, first backends — **already underway** (see M1–M5).
- **Phase 11 — SLM experiment.** See "Later" above.
