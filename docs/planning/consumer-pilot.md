# Consumer pilot (LIRA-75)

How much of the code of Lira's intended consumers does Lira model today? Generated with `node tools/corpus_report.mjs [--paths] <dir>`, which reads TypeScript and Python files and never runs them. Opaque nodes keep the exact source text and block every other target (D059). Reports about private projects omit paths.

## Recognizer (public, github.com/mmilad/recognizer at bbf4ad7, 2026-12-18)

```
Files: 7 (627 lines), unreadable: 0
Keyword uses: 791, opaque: 100 (12.6%)
Source characters inside opaque nodes: 63.8% (opaque nodes never nest)
Files convertible to ts: 7/7
Files convertible to py: 0/7
Files convertible to lira: 0/7
```

| Opaque construct | Uses |
|---|---|
| ts.syntax.TypeReference | 15 |
| ts.syntax.TypeAliasDeclaration | 13 |
| ts.syntax.ObjectLiteralExpression | 12 |
| ts.syntax.FunctionDeclaration | 10 |
| ts.syntax.ImportDeclaration | 8 |
| ts.syntax.ConditionalExpression | 7 |
| ts.syntax.ExportDeclaration | 5 |
| ts.syntax.IndexedAccessType | 3 |
| ts.syntax.Parameter | 3 |
| ts.syntax.PropertyAccessExpression | 3 |
| ts.syntax.SpreadElement | 3 |
| ts.syntax.AsExpression | 2 |
| ts.syntax.BinaryExpression.AmpersandToken | 2 |
| ts.syntax.IntersectionType | 2 |
| ts.syntax.NewExpression | 2 |

| Blocks ts (non-opaque keywords) | Files |
|---|---|

| Blocks py (non-opaque keywords) | Files |
|---|---|
| ts.annotation.omitted | 1 |
| ts.lambda | 1 |

| Blocks lira (non-opaque keywords) | Files |
|---|---|
| ts.annotation.omitted | 1 |
| ts.lambda | 1 |

| File | Keyword uses | Opaque | ts | py | lira |
|---|---|---|---|---|---|
| examples/labels.ts | 18 | 3 | yes | no | no |
| src/adapter.ts | 283 | 36 | yes | no | no |
| src/behavior.ts | 33 | 11 | yes | no | no |
| src/classifier.ts | 47 | 9 | yes | no | no |
| src/index.ts | 14 | 6 | yes | no | no |
| src/returns.ts | 120 | 18 | yes | no | no |
| src/roles.ts | 276 | 17 | yes | no | no |
```

### Reading

- Every file reads and converts back to TypeScript; none converts to Python or Lira yet. The parts Lira models are found and linked, but 64% of the source characters sit inside opaque nodes.
- Most of that text is in 10 nested functions (closures such as `visit` and `scan` inside an outer function), each kept whole as one opaque node. Next are type aliases and type references, object literals, conditional expressions, and type-only or default imports and re-exports (`import type`, `import ts from 'typescript'`, `export { x } from`).
- Ranking for milestone 3 (LIRA-76): nested functions and closures (LIRA-27), type aliases and object types (LIRA-33), imports and re-exports (LIRA-28, milestone 2), object literals and conditional expressions (LIRA-29).

## Recognizer catalog per release (LIRA-76)

The catalog in `test/consumers/recognizer-catalog.json` (156 snippets from Recognizer's feature asks) is measured with `node test/consumers/recognizer-coverage.mjs`. "Strict" counts snippets that convert to Lira without blocking issues; "externals" assumes names defined elsewhere (LIRA-85). "Opaque" counts IR nodes the TypeScript reader keeps as source text.

| State | Strict | With externals | Snippets with opaque nodes | Opaque nodes |
|---|---|---|---|---|
| Milestone 3 start (9004f14, 2026-12-18) | 9/156 | n/a | 78 | 98 of 1000 (9.8%) |
| After PR 18 (cb95849, 2026-12-19) | 55/156 | 103/156 | 28 | 35 of 1170 (3.0%) |

Remaining opaque and blocking constructs (externals on): optional, destructured and rest parameters; nested functions with a `this` parameter; type references such as `Set<string>` and `ts.Node`; template parts of unknown external types; function expressions; object literals with methods or spread; regular expressions; `never`, `??`, `?.`, `**`, `in`, `typeof`.
