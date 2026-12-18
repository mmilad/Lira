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

Exactly three context gaps are expected in the generated TypeScript. Diagnostics are matched by relative file, code and exact token, including duplicates. Added and missing diagnostics fail the suite.

| Fixture | Expected gap |
|---|---|
| features/f4_call_construct/calls | TS2307 for ./user |
| imports/mixed_alias | TS2307 for pkg |
| user_service | TS2307 for ./models |

Every generated Python file is compiled without importing it. This checks syntax without requiring the missing modules. Only explicitly selected trusted programs execute. The Account, User, Person and collection tests check load-time and runtime behavior. The two app tests compare stdout across languages. Never add user submissions to the execution list.

## Soundness corpus

`npm run test:soundness` runs [soundness.test.mjs](soundness.test.mjs) (D053). Each file in `soundness/accept/` must convert to TypeScript and Python without issues, compile in strict TypeScript with no diagnostics and print the same output in Node and Python. Each file in `soundness/reject/` starts with `# expect: <code>` and must fail with that blocking issue and a line number. Add a reject case for every new validation rule, and an accept case for every new portable construct.
