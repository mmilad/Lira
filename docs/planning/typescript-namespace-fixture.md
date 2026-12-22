# Pinned TypeScript namespace-export companion

The complete three-file fixture [importHelpersWithExportStarAs.ts](https://github.com/microsoft/TypeScript/blob/c63de15a992d37f0d6cec03ac7631872838602cb/tests/cases/compiler/importHelpersWithExportStarAs.ts) is pinned at the exact TypeScript 5.9.3 revision. Its Git blob is `4dae5fca0a2c75134b2d4c8ae7d8e9b9feadf48b`; its SHA-256 is `ad4a2dd7f712ebef338880285b9dcaf04af3f6696b0cd9579e8fda08c49b2262`. The upstream [Apache-2.0 license](https://github.com/microsoft/TypeScript/blob/c63de15a992d37f0d6cec03ac7631872838602cb/LICENSE.txt) has blob `8746124b277914d0f0fd9cf4aef2ed3b587143d9`. Neither is vendored.

Download the exact revision files in a disposable directory and check each with `git hash-object --no-filters <file>`. Split the fixture at its `// @filename: ...` boundaries without changing virtual file contents; the preamble is harness metadata. The complete upstream map is `a.ts`, `b.ts` and `tslib.d.ts`. Add a separate, authored `consumer.ts` probe:

```ts
import { a as tools } from "./b";
export const make = tools.A;
```

The original files use extensionless specifiers. The project gate uses its strict NodeNext CommonJS configuration for this fixture; synthetic ESM tests separately verify `verbatimModuleSyntax`, including whole type-only namespace erasure. No source is executed. The native checker sees the alias target as the module source file `a.ts`, not the `A` class, and the importing name `tools` binds the namespace as a whole.

The check measured zero original and generated diagnostics and four strict native round trips. It found exactly one named import link: `consumer.ts` alias `tools` to `b.ts /body/0` (UTF-16 [0,25]), with the defining `* as a` clause at `/body/0/namespace` [7,13] and exact compiler module parity for `namespaceModule: a.ts`. The checker source-file span [0,22] is not reported as the Lira declaration span. No member links are claimed.
