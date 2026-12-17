# Lira Roadmap

> **Settle semantics before locking in implementation.** Use both runnable apps and the frozen TypeScript sample as regression tests. Close the measured correctness gaps before packaging.

## Active work in Plantool

The [Git-tracked plan](../../.plan/) records the completed LIRA-001 experiment as LIRA-1. LIRA-2 and LIRA-3 cover conversion correctness and validation. Packaging, wider language support and controlled English remain in planning. The design documents and decision log record the language contracts.

From the checkout, run `plantool tree` for the backlog, `plantool next` for ready tasks or `plantool serve` for the local UI. The plan was created with `@mmilad/plantool@0.1.3`. Plantool is optional for building and testing Lira.

## Next steps

Start with **LIRA-10** to capture the differences between conversion paths at `e0f3854`. Reproduce the Python class failure in **LIRA-8** and the invalid return type in **LIRA-9** independently. The [Plantool plan](../../.plan/plans/01/01a28535-7e4d-700d-8c5f-6e41f8c43ead.md) records the sequence. Each ticket lists its acceptance criteria. Use Plantool for current status and dependencies.

Once LIRA-2 and LIRA-3 are complete, the library and language work can proceed independently. A clean consumer trial and the controlled English experiment both need the public API. Neither requires publishing a package. Later experiments are proposals, subject to the [revision protocol](revision-protocol.md).

### [LIRA-2](../../.plan/tickets/01/01a28533-cd27-7269-af7c-b897b156c7ad.json) · Make Lira generation consistent and fix invalid output

- [LIRA-10](../../.plan/tickets/01/01a28534-555a-70d1-92e3-bc32c6b145dd.json) Compare conversion paths on all 28 DSL fixtures
- [LIRA-8](../../.plan/tickets/01/01a28534-539c-76c1-88e8-dd39e8500ef9.json) Fix the Python Account class import failure
- [LIRA-11](../../.plan/tickets/01/01a28534-5627-7113-a382-16cb80edc64f.json) Share conversion rules across CLI, API and playground
- [LIRA-12](../../.plan/tickets/01/01a28535-0b4b-784f-bb94-6fbdb660b874.json) Test generated code beyond text snapshots
- [LIRA-16](../../.plan/tickets/01/01a28599-edd1-77fd-ab47-51b7e3dd1523.json) Check cross-language behavior on small trusted programs

### [LIRA-3](../../.plan/tickets/01/01a28533-cde3-775a-a8e8-8ed3f0498808.json) · Validate program meaning and version the IR

- [LIRA-9](../../.plan/tickets/01/01a28534-5457-73f0-96a1-109808a59920.json) Reject a string returned from a number function
- [LIRA-13](../../.plan/tickets/01/01a28535-1e26-7366-9414-78e56d4728a7.json) Check scope, assignments and references consistently
- [LIRA-14](../../.plan/tickets/01/01a28535-3144-7084-a51e-99b569533d27.json) Define a versioned IR and diagnostic contract
- [LIRA-15](../../.plan/tickets/01/01a28599-edcf-7115-baa4-aee74c47e171.json) Return consistent diagnostics with source locations

### [LIRA-4](../../.plan/tickets/01/01a28533-cea1-798f-ad83-2e4416eed8ce.json) · Offer one typed API and CLI for other projects

- [LIRA-17](../../.plan/tickets/01/01a28599-edd3-7697-ad0b-f8efbc62ada0.json) Define the typed conversion API and support matrix
- [LIRA-18](../../.plan/tickets/01/01a28599-edd3-7acf-8510-066087c54cd6.json) Evaluate a staged JavaScript to TypeScript migration
- [LIRA-19](../../.plan/tickets/01/01a28599-edd4-7761-bf6e-fb0c8a9ef6fc.json) Expose the conversion library and optional source analysis
- [LIRA-20](../../.plan/tickets/01/01a28599-edd6-7970-9009-93d855fa9d61.json) Make the CLI a thin client of the library
- [LIRA-21](../../.plan/tickets/01/01a28599-edd7-70a4-a257-f6ab9da7a49b.json) Use the shared conversion API in the playground

### [LIRA-5](../../.plan/tickets/01/01a28533-cfb2-73e7-86de-03186a7399ec.json) · Verify a packaged alpha in an independent consumer

- [LIRA-22](../../.plan/tickets/01/01a28599-edd9-7c6e-bd6e-de5f326ee7de.json) Prepare a minimal npm tarball and usage guide
- [LIRA-23](../../.plan/tickets/01/01a28599-edd9-74ed-9f57-2bb4469c214e.json) Test the tarball from a clean external project
- [LIRA-24](../../.plan/tickets/01/01a28599-edda-7470-bbad-e6ee76f1fd29.json) Review alpha readiness and record a publication decision

### [LIRA-6](../../.plan/tickets/01/01a28533-d088-7aa3-93ec-157bc7a607f5.json) · Expand bidirectional language coverage

- [LIRA-25](../../.plan/tickets/01/01a2859a-c945-7a29-b7ad-8ea8807cb197.json) Represent inferred annotations separately from explicit void
- [LIRA-26](../../.plan/tickets/01/01a2859a-c946-7599-9273-c9d09717436d.json) Preserve getters, setters and class member semantics
- [LIRA-27](../../.plan/tickets/01/01a2859a-c946-7d29-9c8c-6afd2f467bc2.json) Preserve lambdas, callbacks and captures across conversions
- [LIRA-28](../../.plan/tickets/01/01a2859a-c948-7c65-a94d-8625896effed.json) Resolve local modules and imports with explicit inputs
- [LIRA-29](../../.plan/tickets/01/01a2859a-c949-7dfa-bdc6-9ff139828acf.json) Support chained calls, strict equality and optional access safely
- [LIRA-30](../../.plan/tickets/01/01a2859a-c94a-7ab0-b598-ed740a243656.json) Cover scoped blocks, loops and collection behavior
- [LIRA-31](../../.plan/tickets/01/01a2859a-c94b-7a7b-a69e-4b619118aa8b.json) Model await and asynchronous return behavior
- [LIRA-32](../../.plan/tickets/01/01a2859a-c94c-78ed-bd0e-9b3946f5b41f.json) Represent throw, try, catch and finally without losing control flow
- [LIRA-33](../../.plan/tickets/01/01a2859a-c94d-7f03-9738-28d2b0b1e744.json) Evaluate richer types and generics against actual consumers
- [LIRA-34](../../.plan/tickets/01/01a2859a-c94e-779d-875c-eb94c6526114.json) Widen checked Python generation incrementally
- [LIRA-35](../../.plan/tickets/01/01a2859a-c94f-7e5d-9e9b-31ce0178a259.json) Evaluate Python as an optional input language
- [LIRA-36](../../.plan/tickets/01/01a2859a-c950-7219-9e0f-9ca66f224e34.json) Map generated code back to IR nodes and original ranges
- [LIRA-37](../../.plan/tickets/01/01a2859a-c950-790f-b45c-09a9c2bbb6ef.json) Reassess the eight blocked imports and publish a coverage report

### [LIRA-7](../../.plan/tickets/01/01a28533-d15c-72e1-9d29-7aea93f0777d.json) · Explore controlled English as a text-to-code frontend

- [LIRA-38](../../.plan/tickets/01/01a2859a-c959-7a42-a369-609544b68006.json) Define a controlled English grammar and refusal cases
- [LIRA-39](../../.plan/tickets/01/01a2859a-c95a-7745-b4d8-9178819f47b9.json) Prototype controlled English to IR to code
- [LIRA-40](../../.plan/tickets/01/01a2859a-c95b-7fbd-bd65-52b8c95ceee1.json) Decide whether free-form intent interpretation is useful
- [LIRA-41](../../.plan/tickets/01/01a2859a-c95d-7284-a0fd-ffc71d68e482.json) Design the optional small-model comparison from the roadmap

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
| Traceability (node IDs, source maps) | partial | TS source spans and structural paths exist. Generated ranges are planned in LIRA-36. |
| Packaged compiler API + CLI | partial | Experimental `tools/lira.mjs` and `tools/bidirectional/index.mjs` exist. Public exports and packaging are planned in LIRA-4 and LIRA-5. |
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
