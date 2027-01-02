# Lira

**Language Independent Representation API**

Lira is an open-source experiment for representing program intent in a small, language-independent intermediate representation (IR) and compiling that representation into real source code.

```text
Natural language / AI / tooling
            ↓
          Lira IR
            ↓
     deterministic compiler
      ↙        ↓        ↘
TypeScript   Python     PHP   ...custom
```

## Local conversion library

The [typed API and CLI](docs/conversion-api.md) expose parse, validate, compile and convert. Use the root entry for portable conversions and the optional TypeScript and Python entries for source analysis. The package is private during local alpha testing.

Use Node 24 and run `npm run pack:package` to build the private tarball from the staged `.pack` tree. A checkout `npm pack` ships only `PACK.md`. In a separate ESM project install the file and run the CLI.

```sh
npm install ./mmilad-lira-0.1.0-alpha.0.tgz
npx --offline lira convert math.lira --target ts
```

```js
import { convert } from "@mmilad/lira";

const source = "module math\ndefine function twice(x: number) -> number\n  return x * 2";
const result = convert({ from: "lira", source }, { target: ["ts", "py"] });
for (const file of result.files) console.log(file.name, file.code);
if (result.issues.length) console.error(result.issues);
```

Install with `--omit=optional` for Lira and portable JSON only. The default installation also supplies TypeScript 5.9.3 for `@mmilad/lira/typescript` and Lezer Python 1.1.22 for `@mmilad/lira/python`. Check [supported conversions](docs/conversion-api.md#support-matrix) before choosing a target. All conversion runs offline after installation. The playground and tests below require a repository checkout.

## Local playground

Use Node 24, run `npm ci` once, then `npm run serve` and open [127.0.0.1:4173](http://127.0.0.1:4173/). Set `PORT` to choose another port. No build step is needed. The TypeScript and Python readers load on demand.

Try **Shipping rates**. Click **Use as input** under the TypeScript preview. The editor now contains TypeScript. The **Lira** tab shows the corresponding keyword program and the **Lira words** row lists its vocabulary. Switch to **JSON DSL** to inspect the IR. Try **Addition** to see a function that also converts from TypeScript to Python.

- Choose **Lira**, **TypeScript**, **Python** or **JSON DSL** in the input menu. Python starts with a typed function. For other languages, on first use the editor takes the corresponding preview when available, otherwise it opens the selected example. Each language keeps a separate in-memory draft. **Use as input** explicitly transfers a preview and reverses the direction. Reset restores the current example in the active language. Loading a new example or reloading the page clears all drafts.
- The preview updates as you type. Generate or Ctrl/⌘ + Enter refreshes it immediately. For Python, try `def twice(x: float) -> float: return x * 2.0`. Use **Use as input** to transfer a Python preview. The [Python reader](docs/planning/python-reader.md) keeps unsupported constructs in Python and JSON. Expand **English summary** to read the operations separately from editable Lira.
- Only the Lira editor restricts vocabulary. It accepts keyword prefixes, names, member access and literals. Use two spaces for indentation and double quotes for text. The parser checks structure. **Lira** output uses canonical spelling and parentheses. Formatting and comments are not preserved.
- JSON DSL from Lira uses the existing normalized IR. Editing it regenerates derived IDs after the printer checks that the program survives reparsing. JSON from TypeScript retains `module.sourceKind` and must pass checked TypeScript re-import. Both inputs produce independent target diagnostics.
- The [TypeScript import profile](docs/bidirectional.md) is narrower than the Lira backends. Lira output requires representable explicit function types. Python output for imported TypeScript goes through the same checks as Lira input. TypeScript produced by the Lira backend reads back as the same Lira, including **List total** (`for…of`) and **Input validation** (`throw`). Other TypeScript, such as `do` loops or `try`, is kept as opaque text: TypeScript output reprints it, while Lira and Python output are refused with the construct, its IR path and its source range (D059). Type diagnostics appear alongside previews for incomplete programs. Successful generation alone does not guarantee type correctness or behavior.
- All conversion runs in the browser. The loopback server serves only allowlisted assets, including a worker module assembled from the installed compiler and the same ES2022 library files as the CLI. Source is never submitted or executed.

Run `npm run test:playground` to check vocabulary, examples, round trips, golden outputs, server assets and compiler diagnostics against the 28 fixture baselines.

For browser interaction checks use Python Playwright with Chromium and run `python3 test/playground_browser.py`. Set `LIRA_CHROMIUM` to an existing executable if needed. The test starts its own loopback server and checks drafts, reset, invalid edits, reverse conversion, stale replies and clipboard output.

## Try bidirectional Lira

The experimental TypeScript frontend imports a checked subset into the same representation used by the DSL. Inspect bindings, render English descriptions, edit the IR and generate code locally.

```sh
npm ci
npm run demo
npm test
```

Use Node 24 and Python 3. See the [usage guide](docs/bidirectional.md), [fixture results](docs/planning/lira-001-results.md) and [compiler settings](docs/planning/compiler-environment.md). The DSL is the structured text input. TypeScript, Python and DSL outputs have independent support limits. The optional `pre-push` hook runs `tools/branch-name.mts` directly. Node 24 or newer strips those types without flags.

Feature branches are named `lira-<ticket>/<short-kebab-case-description>` (see [AGENTS.md](AGENTS.md)). `main`, `develop` and the campaign branch `ts-source` are exempt.

## Why Lira?

Direct AI code generation mixes two different jobs:

1. deciding what the program should do;
2. producing correct syntax for a target language.

Lira separates those concerns. A model or tool produces a constrained semantic representation. Deterministic compiler backends then turn that representation into target-language code.

The long-term goal is to make code generation easier to validate, translate, debug and repair — especially for smaller language models.

## Core ideas

- **Language independent** — one representation can target multiple languages.
- **Deterministic backends** — syntax belongs to compiler backends, not the model.
- **Small-model friendly** — models operate on a smaller semantic surface.
- **Traceable** — generated code can map back to the Lira operation that produced it.
- **Repairable** — errors can be mapped back to semantic operations instead of rewriting whole files.
- **Extensible** — custom target-language backends should be pluggable.

## Example

An early Lira representation may look roughly like this:

```lira
module user_service

import User from "./models"

class UserService
  method create(name: string) -> User
    user = new User(name)
    return user
```

The exact syntax and semantic model are still evolving. A canonical IR and early TypeScript/Python emitters already exist; the surface grows feature-by-feature (see the [decision log](docs/planning/decision-log.md)) rather than committing to a full language up front.

## Planned architecture

```text
                ┌───────────────┐
                │   Lira input  │
                └───────┬───────┘
                        │
                ┌───────▼───────┐
                │ Parser / API  │
                └───────┬───────┘
                        │
                ┌───────▼───────┐
                │ Canonical IR  │
                └───────┬───────┘
                        │
        ┌───────────────┼───────────────┐
        │               │               │
┌───────▼───────┐ ┌─────▼──────┐ ┌─────▼─────┐
│ TypeScript    │ │ Python     │ │ PHP       │
│ backend       │ │ backend    │ │ backend   │
└───────────────┘ └────────────┘ └───────────┘
```

## Repository layout

```text
Lira/
├─ docs/                 design notes and IR specification
│  └─ planning/          vision, decisions, keyword→DSL v0
├─ examples/
│  └─ v0/                keyword composition corpus
├─ .cursor/skills/       project Cursor skills
└─ README.md
```

## Current state

The keyword→DSL v0 surface is frozen and has grown into a small **executable DSL** (features F1–F15: signatures, bindings, expressions, calls, members, constructors, interfaces, operators, `if`/`else`, collections, `for`-in, nullable types, `throw`).

Early **transpilers exist**: deterministic TypeScript and Python emitters run over the canonical IR. A committed-golden test pipeline parses `.lira` → IR → target source so regressions are caught by diff. Runnable apps (`notes_app`, `api_service`) execute in both targets with stdout parity checks.

```text
.lira  →  parser + validator  →  canonical IR  →  { TypeScript, Python } emitters  →  run + compare stdout
```

The emitted source is now runnable for multi-module apps with a `main` entry. HTTP/network layers are not yet in the portable surface.

Start here:

- [docs/planning/vision.md](docs/planning/vision.md) — north star
- [docs/planning/roadmap.md](docs/planning/roadmap.md) — status and next steps toward a PoC app
- [docs/planning/keyword-dsl-v0.md](docs/planning/keyword-dsl-v0.md) — DSL spelling + IR normalization (incl. executable surface)
- [docs/planning/keyword-matrix-v0.md](docs/planning/keyword-matrix-v0.md) — allowed/invalid keyword combinations
- [docs/planning/target-mapping.md](docs/planning/target-mapping.md) — Lira → TS/Python mapping contract
- [docs/planning/decision-log.md](docs/planning/decision-log.md) — accepted decisions (D001–D041)
- Checker: `node tools/lira_keyword_dsl.mjs check`
- Test pipeline: `npm test`. Run `npm run generate` only for intentional golden changes (see [test/README.md](test/README.md))
- Optional Cursor skill: `.cursor/skills/lira-keyword-dsl/`

## Status

**Experimental / pre-alpha.**

The keyword→DSL surface and canonical IR are the stable-ish core; the TypeScript and Python emitters are early and evolving. Compatibility is not guaranteed yet.

## License

MIT
