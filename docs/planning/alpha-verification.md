# Lira local alpha verification

Tested 2026-12-18 on Linux x86-64. The candidate is a private local tarball. No registry action was taken.

## Reproduce

Use Node 24, npm and Python 3. Cache preparation may require network access once. The package check forces offline installs and disables dependency lifecycle scripts.

```sh
npm ci
npm cache add typescript@5.9.3
npm test
npm run test:package
npm pack --dry-run
npm pack
```

The [package check](../../test/package.test.mjs) creates fresh directories outside the project. It compares dry-run and actual manifests and runs the installed CLI from those directories. The JS consumer omits optional dependencies. The strict TypeScript consumer uses the full installation. Both compare generated code and diagnostics for the same valid and invalid Lira inputs. Only the fixed test program runs. For interactive checks see the [browser instructions](../../README.md#local-playground).

## Evidence

| Check | Result |
| --- | --- |
| Candidate | mmilad-lira-0.1.0-alpha.0.tgz |
| SHA-256 | `db3eab19e5a2a71543668e1f8ca57b2d71e5e8f3900dce7653498591ad8fe6f5` |
| Manifest | 25 files, 40,252 compressed bytes. No planning store, playground, tests or bundled dependencies |
| Installed package | Same integrity on Node 24.0.0 and 24.24.0 with npm 11.21.3 |
| Portable JS consumer | Both targets compiled through the API and installed CLI without TypeScript installed |
| Strict ESM consumer | TypeScript 5.9.3 compiled against shipped declarations, resolved bindings and re-imported the generated program |
| Execution | Both generated targets returned 42 for twice(21) using Node and Python 3.12.16 |
| Failure case | An undeclared name returned the same structured issue through both consumers and the CLI, with no output file |
| Repository checks | 91 Node tests, 27 DSL examples, 28 golden scripts and two app comparisons passed. All 28 compiler diagnostic baselines matched |
| Browser | Chromium checked draft switching, reset, invalid edits, reverse conversion, summary, clipboard, stale replies and a UTF-16 error range |

The test covers two points on Node 24.x. Windows and macOS package installs have not been independently verified. Other npm versions may produce different archive metadata. Compare the manifest and rerun the consumer tests when rebuilding.

## Release review

**Recommendation** — keep the candidate private for integration testing. A future public candidate could use version 0.1.0-alpha.0 under the alpha dist-tag if that version is still available and the artifact is unchanged. Repack and repeat the checks after any change to package metadata, including a change to private.

Release notes for local consumers

- Two ESM entries expose parse, validate, convert and compile. The optional source entry adds TypeScript import and round-trip checks. A CLI and an in-browser playground use the same conversion code.
- The API reports failed targets alongside successful files. Treat compiler diagnostics as relevant even when analysis succeeded. Review [the contract](../conversion-api.md) before integrating.
- Current constraints include 20 of 28 frozen source samples round-tripping structurally, eight explicit import refusals, narrow TS-to-Lira conversion and typed numeric functions only for imported Python output. Python input and free-form English input are unavailable. Four authored TS goldens have documented missing context. Lira cannot establish general semantic equivalence.

The scoped name is a local choice. Ownership of the npm scope, permission to publish, availability of the version and the owner's release decision must be confirmed before any registry operation. No registry credentials were required for the local test. Do not equate this evidence with authorization to publish.
