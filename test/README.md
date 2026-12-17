# Lira test pipeline

Committed goldens — regenerate, then retest. Idempotent by design.

```text
test/lira_scripts/<scope>/<rel>.lira
        ↓ parse
test/lira_dsl/<rel>.json
        ↓ emit
test/lira_output/<target>/<rel>.<ext>
```

## Script scopes

First path segment under `lira_scripts/` is the **scope**:

| Scope | Emits to |
|---|---|
| `shared` | every language (`ts`, `py`, …) |
| `ts` | TypeScript only |
| `py` | Python only |

Goldens **strip the scope segment** (flat paths). Post-scope `<rel>` must be unique across scopes.

When writing scripts, use keywords that fit the scope (`shared` = portable surface). The pipeline does not reject “wrong-scope” keywords.

```bash
npm run generate   # write/update committed dsl + output
npm test           # re-parse/re-emit and diff against committed files
```

Only **legal** `.lira` scripts belong here. Illegal keyword cases stay under `examples/v0/illegal/`.

Portable feature slices live under `test/lira_scripts/shared/features/`. Language-local demos go under `test/lira_scripts/ts/` or `…/py/`. Runnable apps: `shared/notes_app/` and `shared/api_service/` (runtime stdout parity checked in `npm test`).

## Generated output checks

Run `npm run test:outputs` independently or as part of `npm test`. The [output tests](outputs.test.mjs) type-check the generated TypeScript together under strict ES2022/CommonJS settings with no ambient packages. This gives the runnable apps local sibling resolution. The [source importer](../docs/planning/compiler-environment.md) continues to use its isolated ES2022 environment.

Exactly four context gaps are expected in the generated TypeScript. Diagnostics are matched by relative file, code and exact token, including duplicates. Added and missing diagnostics fail the suite.

| Fixture | Expected gap |
|---|---|
| features/f3_expressions/members | TS2304 for the missing Note type |
| features/f4_call_construct/calls | TS2307 for ./user |
| imports/mixed_alias | TS2307 for pkg |
| user_service | TS2307 for ./models |

Every generated Python file is compiled without importing it. This checks syntax without requiring the missing modules. Only explicitly selected trusted programs execute. The Account, User, Person and collection tests check load-time and runtime behavior. The two app tests compare stdout across languages. Never add user submissions to the execution list.
