# LIRA-001 — Using the local proof of concept

[Measured results](planning/lira-001-results.md) · [Compiler settings and diagnostic policy](planning/compiler-environment.md) · [Design and acceptance checks](planning/lira-001.md)

## Try it

Use Node 24, npm and Python 3 (available as `python3`). From the repository root, install once with `npm ci`. The conversion pipeline needs no network, LLM, external project or running service. The examples below only read files and print results.

```sh
npm run demo
npm run compare:paths
node tools/lira.mjs py test/lira_dsl/notes_app/main.json --entry
node tools/lira.mjs check examples/bidirectional/box.ts
node tools/lira.mjs describe examples/bidirectional/box.ts
node tools/lira.mjs facts examples/bidirectional/box.ts
node tools/lira.mjs ir examples/bidirectional/box.ts
node tools/lira.mjs ts examples/bidirectional/math_demo.lira
node tools/lira.mjs dsl examples/bidirectional/math_demo.ts math_demo
node tools/lira.mjs py examples/bidirectional/math_demo.ts math_demo
npm test
```

The optional last argument supplies the stable module name for TS inputs. Otherwise the exact first-line `// module name` marker supplies the name, falling back to `input`. Use `--entry` for an exported main in authored Lira or its JSON when generating TS or Python. The compiler sees an isolated virtual file named `input.ts`. Check mode compares a TS round trip and prints diagnostics. Conversion writes code to stdout, diagnostics to stderr and exits nonzero for unsupported conversions. A successful check can include pre-existing type errors. Check the diagnostics before relying on an incomplete example.

## Edit the meaning

Run this as an ES module in the repository root. The edit only has access to a JSON copy of the IR.

```js
import { importTypeScript, emit } from "./tools/bidirectional/index.mjs";

const source = "function sum(x: number, y: number): number { return x + y }";
const unit = importTypeScript(source, "math_demo");
if (unit.errors.length) throw Error(JSON.stringify(unit.errors));
const ir = JSON.parse(JSON.stringify(unit.ir));
ir.body[0].body[0].value.op = "-";
for (const target of ["ts", "dsl", "py"]) {
  const output = emit(ir, target);
  console.log(output.code ?? output.errors);
}
```

The [execution control](../test/bidirectional/core.test.mjs) verifies that sum(8, 3) changes from 11 to 5. The [text controls](../test/bidirectional/text.test.mjs) verify the original typed example in Python and compare both frontends. Only trusted, fixed test programs run. Analysis never executes submitted source.

## API and supported forms

The experimental [entry point](../tools/bidirectional/index.mjs) exposes these functions.
See the [diagnostic contract](ir-contract.md#diagnostic-contract) for issues, blocking failures and source locations. Conversion commands write a single JSON array to stderr when issues occur.

| Function | Contract |
|---|---|
| `importTypeScript(source, moduleName?)` | Returns original source, fileName, ir, diagnostics and errors. Success includes spans and links. On syntax errors or a source directive that cannot be kept (D096), ir is null and no partial program can be emitted; a `@ts-ignore` or `@ts-expect-error` inside one top-level statement keeps that statement opaque instead. Any other construct the reader does not model is kept as an opaque node with its exact text (D059). |
| `importDSL(source)` | Returns normalized Lira IR including derived IDs. Only TS imports carry module.sourceKind. See [D044](planning/decision-log.md#d044--select-validation-by-input-language). |
| `importJSON(text)` | Validates portable IR by Lira reparse and rebuilds IDs. TS units must survive checked re-import. |
| `serializeIR(ir)` | Validates and writes a [versioned JSON document](ir-contract.md). The CLI equivalent is `json`. Both wrapped and legacy JSON can be read. |
| `emit(ir, target, { entry }?)` | Returns code or null plus errors. Authored Lira uses the portable backends. Imported TS must survive structural re-import for code targets. Lira output must reparse. Entry defaults to false. |
| `roundTrip(source, moduleName?)` | Compares serialized and reimported TS structure, binding edges and diagnostic fingerprints (code, message and excerpt, with multiplicity; a module-not-found diagnostic on an import or export specifier compares the specifier value and declaration shape instead of its quote style, D097). Returns ok, before, code, errors and after when available. |
| `semanticView(unit)` | Extracts source IR and ordered reference edges for comparison. Spans, trivia and compiler identities are excluded. |
| `operations(ir)` | Derives scoped structural events for reads, writes, calls, construction, branches and returns. Both branches can appear. This is a static traversal, not an execution trace. |
| `describe(ir, links?)` | Renders deterministic English from structure. Supply the returned links to include capture names. Descriptions are summaries. Use the DSL for text input. |

**TS source.** Supports named functions, classes with fields, methods, constructors, `extends`, `implements` and `abstract`, interfaces with method and property signatures, getters/setters, lexical arrows, basic signatures, omitted annotations, let/const, lists, `Record<K, V>` maps and `{}`, `T | null`, indexing, direct and member calls, construction, simple assignments, if/else, `while` loops, unlabeled `break`/`continue`, `for (const x of xs)`, `throw new Error("message")`, `===`/`!==`, named and namespace imports, `export { … }` lists, return, selected operators and async declarations with inferred or `Promise<T>` returns. `console.log(x)` and `xs.push(x)` on an array read as the Lira print and append builtins; a local `console` or a non-array `push` stays an ordinary call. Everything the TypeScript backend emits for authored Lira reads back as the same Lira (LIRA-51, D055). Everything else, for example calls on computed receivers, default and type-only imports, optional parameters, loose equality, explicit await, try/catch, other throws, `do` and classic `for` loops, standalone scoped blocks, generic syntax and nested ordinary functions, is kept as an opaque node at the smallest enclosing statement, member, parameter, expression or type (D059). TypeScript output reprints it verbatim; Lira and Python output are refused with the keyword `ts.syntax.<Kind>`, its IR path and its source range. Whole-project type resolution and full-language equivalence are outside this experiment.

**DSL.** All 28 existing IR goldens print and reparse. Lira and JSON now agree with the direct backends and playground on both code targets for those 28 scripts. Compare the [original results](planning/lira-10-baseline.md). The imported subset preserves TS omission as explicit null. Legacy missing returns still mean the emitter default. DSL v0 cannot express that difference, accessors or lambdas. The checked source API intentionally accepts fewer conversions than the existing DSL pipeline. For the original multi-file apps use `npm run test:legacy`.

**Python.** A TypeScript unit reaches Python by printing it as Lira and running the authored-Lira checks (D053), so TS input gets the same guarantees as Lira input. An omitted result type becomes a Lira `-> inferred` result (D060). Units with omitted parameter or field types, accessors, lambdas, opaque nodes or other forms without a Lira spelling are refused with one issue per blocking keyword, each with its IR path. Compiler diagnostics block Python except unavailable modules (TS2307, TS2792) and the undeclared `console` global of the isolated environment. Python numeric behavior can differ; see [target mapping](planning/target-mapping.md#behavior-measured-by-lira-16).

## Implementation choices and deviations

- The compiler host reads the bundled ES2022 standard library once and serves it from memory. It never follows user imports. This keeps Math and Array usable while missing domain symbols remain visible. Legacy runtime tests compile the two apps with the same pinned TypeScript installation in temporary CommonJS directories. This removes the runtime download of tsx.
- The source profile reuses v0 operation shapes and adds module.sourceKind, explicit null annotations, ordinary-call markers for reserved names, accessors and lexical lambdas. Source ranges and symbol edges live alongside the JSON IR. Their paths identify nodes within one tree. Reimport after edits to refresh them. IDs do not claim stability across edits.
- The checked emitter uses a private candidate and structural reparse in place of a separate complete IR schema. This costs an extra parse. It detects unsupported fields that an emitter might ignore. Independent first-parse assertions and execution controls address losses that a round trip alone could miss.
- Scope and capture facts come from the compiler checker. Descriptions and operations share expression rendering and independently traverse L1. No second stored operations model, role inference or architectural rules are needed.
- Two emitter behaviors changed beyond the narrow source adapter. Invalid builtin arity and unknown node kinds now fail, and invalid Python namespace syntax is refused. See [D041](planning/decision-log.md#d041--refuse-incomplete-emitter-output). Existing goldens are unchanged.

## Verification and next decision

Run `npm run check:baseline` for the 28 original fixtures, `npm run test:source` for source tests, or `npm test` for all checks including the committed report. The evaluation passed twice offline on Node 24.24.0 with TypeScript 5.9.3. All 20 positive rows preserved their diagnostic fingerprints. Seven of those 20 have pre-existing diagnostics. Eight further rows were refused at the expected source ranges.

The next useful DSL decision is how to express inferred annotations independently of the legacy void default. This would let ordinary functions such as numeric cross the DSL boundary without fabricating a result type. Accessor spelling, lambda syntax and wider Python mappings can follow separately.

### Inspect native TypeScript coverage

Run `node tools/ts_directive_gate.mjs path/to/file.ts path/to/project` from the checkout. The report distinguishes fully modeled files, files with opaque IR, and refusals; it counts modeled and opaque nodes and lists retained or refused directives. It reports strict IR/link/diagnostic round-trip parity separately from native AST shape. Shape changes can include parentheses added by the printer; neither result alone proves semantic equivalence. This command reads source and never executes input.
