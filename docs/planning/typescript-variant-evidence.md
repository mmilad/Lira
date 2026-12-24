# Atomic TypeScript variant evidence (LIRA-164, phase 1)

The P0 obligation proposal (199 mandatory variants across 61 cases) and the concepts-1.2 native profile (44 required forms) remain unchanged. The feature matrix is a declaration inventory, not an attestation. This additive fixed registry deliberately starts with six **sub-obligation** assertions, not six completed variants. All 243 catalog variants report `unassessed` without independent trust; neither a successful lint nor a named local execution can change readiness.

| Proof ID | Required variant / axis | Concrete selected control |
| --- | --- | --- |
| `cycle-live` | `MOD-03.cycles#runtime` / runtimeSemantics | Original and reprinted authored ESM live cycle yields `[[0,1],[1,2],2]`. |
| `cycle-eager-tdz` | same / runtimeSemantics | Original and reprint both throw native ReferenceError at cyclic eager const read. |
| `cycle-project` | `MOD-03.cycles#project` / nativeProjectResolution | Exact terminals and conservative no-link controls in the existing fixed manifest11 `MOD-03.cycles` test. |
| `host-decoy` | `API-03.host-isolation#host-decoy` / nativeProjectResolution | Actual physical files outside supplied map cannot supply a binding; explicit supplied file wins. |
| `callable-self` | `TS.callable.named-expression-self-binding` / lexicalLinks | Native checker and Lira inner self vs outer shadowed declaration links. |
| `trivia-line-gap` | `TS.trivia.line-leading-trailing` / triviaRetention | Strict preservation of selected plain line-comment text and top-level gap ordering. |

Every row explicitly names a stable variant, digest of its complete immutable oracle record, one legal axis, positive/negative control kind, selected assertion, limitations, literal named selector, historical authored fixture blob, direct helper pins, compiler mode, cache policy and normalized TAP hash. Multiple distinct sub-obligations can map to the same variant. The negative controls are passing assertions of actual negative behavior, not failed tests or NA. No full variant credit: missing declaration-only runtime lane, other cycle shapes, full host diagnostics/spans coverage, callable hoist/export controls, comment placements and all other axes remain unassessed. Strict trivia evidence is opt-in only.

The historical baseline is published develop `5c8aecc272fba257a66cbf3d785cd5052b5b211d`. All baseline fixture/helper/lock hashes are actual Git blob IDs. A successor exact candidate must contain that baseline and identical pinned bytes; its product code may differ and must execute the tests again. Pins identify the named fixture, direct imported helpers, shared runner/helper and package/lock configuration, **not all transitive implementation or installed dependency bytes**. Exact candidate commit identifies the tracked tree. Trusted local Node, dependency contents, PATH and temp directory are prerequisites, not sandbox guarantees. Only compiler package version metadata is checked. No external cache is needed for these six authored selectors. The manifest11 link names the exact existing legacy selector, not a transfer of an old case receipt or its broader axes; the 49 original mappings and runner remain untouched.

Commands from a clean exact candidate checkout with dependencies installed:

```sh
node tools/ts_variant_evidence.mjs lint
node tools/ts_variant_evidence.mjs report
node tools/ts_variant_evidence.mjs run <exact HEAD SHA> cycle-live cycle-eager-tdz cycle-project host-decoy callable-self trivia-line-gap
```

The separate narrow runner recognizes only fixed proof IDs and runs literal top-level named tests with anchored filters, fixed TAP reporter, sanitized process env, bounded child output/time and exact non-skipped counts. It checks all selected historical/current raw pins and clean HEAD/index plus version and policy before and after each test. A successful named test emits `partial` local execution; a failed test/invalid TAP emits `failed`, stops the batch and exits nonzero. A preflight failure emits no execution result. It never accepts a caller's test command, arbitrary catalog path, supplied receipt, guessed NA or self-authored attestation. No status is written back. An exact-output hash is an observation/check, not a signature; an identical fabricated TAP stream would be indistinguishable as bytes, which is why there is no receipt-import interface or trusted completion path.

A complete canonical mapping digest rejects additions/deletions/mutations pending explicit version review; existing P0 and concept validators independently enforce their pinned semantic policies. Matrix evidence-only growth does not require changing this registry. Future helper/fixture/profile repins need reviewed versions, not silent normalization. The original matrix, catalog and 49-case receipt runner remain unchanged. This first phase is not yet a strict integration-gate requirement.

Phase 2 of LIRA-164 remains open: design external authenticated independent review bound to exact candidate SHA/tree, complete policy/profile/runner/manifest digests, execution observations, assertion scope, reviewed NA and raw differences. A trust anchor must live outside author-controlled repository content. Absence of that external trust continues to mean false readiness and null release; do not mark any case/variant complete from this registry or the existing receipts.
