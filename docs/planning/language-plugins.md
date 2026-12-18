# Language plugins and keyword sets (LIRA-52)

Status: design, accepted direction D056. Owner goal: Recognizer and Pointer use Lira as their single source of truth for code. Lira therefore has to *recognize* every feature of a supported language, while it still only *generates* code it can guarantee (D053).

## Terms

- **Keyword** — one semantic concept with a stable id. Every IR node maps to exactly one keyword; every modifier is a keyword too. Examples: `decl.class`, `stmt.for_each`, `expr.binary.+`, `type.nullable`, `mod.static`.
- **Shared keyword set** — keywords without a language prefix. Their meaning is language independent and fixed by the IR contract and [target-mapping.md](target-mapping.md).
- **Language keyword set** — keywords prefixed by a plugin id, such as `ts.getter`, `ts.lambda`, `ts.annotation.omitted`, `py.with`. They describe constructs that exist in one language.
- **Opaque node** — a node for a construct the plugin recognizes syntactically but does not model yet. Keyword `<lang>.syntax.<Kind>` (for example `ts.syntax.WhileStatement`). It keeps the original text and range, so nothing is lost.
- **Plugin** — a language adapter with a reader, a writer, or both.

```text
           reads                     writes
TS file ──► TS plugin ──► Lira IR ──► TS plugin ──► TS
                            │    └──► Python plugin ──► Python
                            │    └──► Lira text plugin ──► .lira
                            └──► keywordsOf(ir) ──► per-target check / coverage report
```

## Plugin contract

Implemented in `PLUGINS` in [tools/keywords.mjs](../../tools/keywords.mjs) and checked by [test/keywords.test.mjs](../../test/keywords.test.mjs) (LIRA-52).

```ts
interface LanguagePlugin {
  id: "lira" | "ts" | "py";           // also the prefix of the plugin's own keywords
  version: string;                    // bump when what the plugin reads or writes changes
  entry: string;                      // public ESM entry that reads this language
  optional?: string;                  // optional dependency the reader needs
  keywords: { id: string; description: string }[];  // language keywords it owns
  writes: ReadonlySet<string>;        // shared keywords plus its own keywords it can emit
  opaque: boolean;                    // reprints its own <id>.syntax.<Kind> nodes verbatim
}
```

- **Keywords read.** A reader produces only shared keywords, its own keywords and its own opaque `<id>.syntax.<Kind>` nodes. The tests read every Lira fixture, the TypeScript corpus and the 28 generated Python files and check this for every node.
- **Keywords written.** `writes` holds only shared keywords and the plugin's own keywords. A plugin never writes another language's keywords.
- **Language keywords.** Each has a unique id with its plugin's prefix and a description. `py.str.order` is the one keyword found by the type checker instead of by node shape (D068). `keywordsOf`, `blockers` and the keywords report are shape-only by design, so they never list it; it appears only as an `unsupported-output` issue of the ts and lira targets (test/keywords.test.mjs and test/api/string-order.test.mjs check both sides).
- **Refusal reasons.** Every unsupported keyword disables the target with one blocking `unsupported-output` issue per use, carrying `target`, `keyword`, `path` and the source range when known. The message is `<target> cannot express <keyword>. <reason>`; the reason is a specific hint, the keyword's description, or the generic opaque-syntax reason.

A reader must never drop meaning: a construct it cannot model becomes an opaque node, or the read fails with a located issue when even that is impossible (syntax errors).

## Conversion rule

1. `keywordsOf(ir)` lists `{ keyword, path }` for every node and modifier, in document order.
2. For a target, every keyword not in `writes` produces one blocking `unsupported-output` issue with `keyword`, `path`, the source range when known, and the target. **All** blockers are reported, not only the first.
3. If any blocker exists the target is disabled and returns no code. Other targets are independent.
4. If none exists, the writer emits; the D053 validator and the soundness corpus guarantee the result.

The same function feeds a **coverage report**: for a corpus, count blocked keywords per target. That report is the input for deciding new shared keywords.

## How today's code maps onto this

| Today | Plugin model |
|---|---|
| `module.sourceKind` profile switch | IR carries `ts.*` keywords; Lira and Python writers do not support them |
| Omitted annotation (`type: null`) | `ts.annotation.omitted` |
| Getter, setter, lambda, ordinary-call marker | `ts.getter`, `ts.setter`, `ts.lambda`, `ts.call.ordinary` |
| TS frontend refusal (`unsupported-typescript`) | opaque node `ts.syntax.<Kind>` (IR v2) |
| Emitter refusals (namespace import in Python, …) | missing keyword in the Python writer, for example `decl.import.namespace` |
| `tools/lira_registry.mjs` (unused) | becomes the shared keyword table; target columns move into the writers' `supports` |

## Phases

1. **Keyword table and checks (no IR change).** Define keyword ids for every node of the current IR, `keywordsOf(ir)`, writer `supports` sets for ts, py and lira, and the `unsupported-keyword` issue listing all blockers. Keep existing issue codes as `cause` where they add information. Add `lira report keywords <files>`.
2. **Opaque nodes in the TS reader (exchange v2).** Done 2026-12-18 (LIRA-54, D059). Unsupported TypeScript becomes opaque statements, expressions, parameters, members, types and module items with syntax kind, text and range. The TS writer supports `ts.syntax.*` by reprinting the original text, and the reparse must reproduce it. Names declared inside opaque text are linked as `opaque`, never as external. Exchange version 2 is written only when an opaque node is present; version 1 stays a subset.
3. **Python reader.** A second reader plugin with its own `py.*` keywords, refusing nothing syntactically valid. Design draft: [python-reader.md](python-reader.md).
4. **Source maps (LIRA-36).** Writers return a map from output ranges to IR paths; issues from generated code point back to IR nodes and original ranges.
5. **New shared keywords** chosen from the coverage report, each with a target-mapping row, tests and soundness cases (revision protocol).

## Open questions for later phases

- Opaque expression nodes inside otherwise modeled code make types unknown. Today no writer other than TypeScript accepts them, so the D053 checker never sees one. A future shared keyword must come with its own checker rule.
- Opaque nodes hide references inside their text. Renaming tools (Recognizer, Pointer) must treat an opaque node as a possible use of any name until the construct is modeled.
- An opaque node is as large as the smallest enclosing node the reader models. Some constructs (for example a call on a computed receiver) make a whole call opaque; finer modeling will shrink them.
- Python reading needs a parser that runs locally without Python installed in browsers. Candidates must be checked before Phase 3.
