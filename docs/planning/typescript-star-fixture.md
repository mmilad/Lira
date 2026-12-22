# Pinned TypeScript star-export companion

This complete three-file fixture comes from the TypeScript compiler repository. [declarationEmitAliasExportStar.ts](https://github.com/microsoft/TypeScript/blob/c63de15a992d37f0d6cec03ac7631872838602cb/tests/cases/compiler/declarationEmitAliasExportStar.ts) is pinned at the TypeScript 5.9.3 revision. Its Git blob is `f556e35aa0b204532692be732398752ed7ac3dab`; SHA-256 is `78c8ed03716051592a69161b8a3932e9dd5c6132a75e3bbabe2a245e6dc773b2`. The upstream [Apache-2.0 license](https://github.com/microsoft/TypeScript/blob/c63de15a992d37f0d6cec03ac7631872838602cb/LICENSE.txt) has blob `8746124b277914d0f0fd9cf4aef2ed3b587143d9`.

Neither source nor license is vendored. Download the two exact-revision files into a disposable directory and check each with `git hash-object --no-filters <file>` before reading. Split the fixture at its `// @filename: ...` boundaries without changing virtual file contents; the preamble is harness metadata. The complete upstream map is `thingB.ts`, `things.ts` and `index.ts`. Add a separate, authored `consumer.ts` probe:

```ts
import type { ThingB } from "./things";
export interface Shape { item: ThingB }
```

With the pinned TypeScript compiler and the project gate's strict NodeNext CommonJS configuration, the explicit four-file map has zero diagnostics and four strict native round trips. The consumer's type link follows one `things.ts /body/0` star hop to `thingB.ts /body/0`, UTF-16 span [0,27], exactly matching the compiler's declaration span. Source is not executed. The fixture's original extensionless specifiers are preserved; separate synthetic ESM tests exercise NodeNext with `verbatimModuleSyntax` enabled, including runtime and erased star forms.
