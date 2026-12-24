# Detached TypeScript variant review infrastructure (LIRA-164 phase 2)

This additive offline verifier is **not deployed reviewer authority**. No real key, reviewer account or trust policy is provisioned. The six fixed schema-3 registry selectors keep exactly their schema-2 assertions and TAP digests. Manifest12 changes only the strengthened date-fns fixture/current origin and compiler basis; the 49-case inventory and historical manifest11 evidence remain unchanged. Both schema1/2 historical policies and superseded input pins are checked. Current independent coding/review roles are valuable procedural evidence; the shared GitHub account and Git author names do not prove external reviewer identity or independence. All 243 catalog variants still lack complete assessment, and readiness remains false/null even when a detached partial review verifies.

## Trust boundary and operation

The owner must independently designate a reviewer principal and provision that reviewer's public Ed25519 SPKI key in a current owner-controlled external trust policy. The corresponding private key must remain with the designated reviewer, outside the author's and repository's control. The operator must independently vet the verifier **and its imported toolchain, Node, Git, dependencies, OS and local checkout before running them**; the digest check inside code cannot independently vouch for the code already executing. The external trust policy pins both verifier bytes and the canonical digest of the listed toolchain raw observations. The owner/operator must supply the trusted policy path, enforce actual custody/ACLs and keep revocations current. Being outside the checkout alone does not establish custody, human identity, role separation or independence. The verifier rejects repo/Git-directory paths, nonregular files, symlink/junction ancestors and hardlinked files, but is not an OS access-control auditor. Offline revocation requires the operator's latest policy; expiration alone cannot detect an unpublished revocation.

No CLI generates a private key, signs an attestation, imports a caller-authored local receipt, accepts repository-configured authority, or writes review status. Synthetic tests generate temporary in-memory test keys only. Real trust provisioning is a separate owner decision. An independently authenticated CI issuer could be an alternative only with an externally authorized independent reviewer role, not ordinary automated CI or same-account approvals. Manual owner review is a separate procedural tier, not a cryptographic substitute.

From the exact clean candidate, the independent reviewer runs:

```sh
node tools/ts_variant_review.mjs observe <exact SHA> <fixed proof ID>
```

This prints an unsigned subject after the actual fixed named test runs, with no readiness or review credit. The reviewer independently inspects the exact oracle/selected assertion, scope and limitations and records a verdict. The reviewer uses their separately trusted signing environment, not this repo, to prepare the canonical payload and detach the Ed25519 signature. The operator verifies one or up to six distinct proof IDs:

```sh
node tools/ts_variant_review.mjs verify <exact SHA> <absolute external trust file> <absolute external payload file> <absolute external signature file> ...
```

Each input is a bounded regular external file. No envelope-provided path, command or arbitrary test selector executes; only known schema-3 proof IDs select the existing fixed local runner. Verification requires a fresh local named execution matching the signed expected subject and output, plus exact raw current/history pins, clean index/HEAD, and rechecks of external input bytes and expiration after execution. Local failure or invalid trust returns nonzero and unassessed false/null. An authenticated semantic rejection (`failed`) signs a successfully executed fixed test but explicitly disagrees with the selected semantic assertion; it returns nonzero. A failed/missing/skipped test itself cannot become an authenticated passing observation. No automated full variant completion path exists.

## Wire contract (v1)

Canonical UTF-8 JSON bytes, no BOM or trailing newline/whitespace, recursively lexicographically sorted object keys using the JS canonical serializer, only finite safe integer numbers (no negative zero), no unpaired surrogates, maximum 256 KiB, depth 24, 20,000 visited entries. Re-encoding must equal the original byte sequence, rejecting duplicate or escaped duplicate keys. Exact fields only. Signature is **raw 64-byte Ed25519** over the bytes of `LIRA.variant-review.v1` followed by a zero byte and the canonical payload bytes. No external signing service or new credentials are created here. `keyId` is lowercase SHA256 of canonical DER SPKI public key; the public key field is canonical standard base64 of the DER.

External trust document fields:

- `schemaVersion: 1`, `repository: "github.com/mmilad/Lira"`, `verifierDigest`, `toolchainDigest`, `expiresAt`, and `keys` (1–16 distinct key fingerprints and distinct principals).
- Each key: `keyId`, `principal`, `role: "independent-variant-reviewer"`, `publicKey`, `notBefore`, `notAfter`, `revoked` (boolean). Timestamps are exact UTC ISO milliseconds. Only current, nonrevoked keys whose intervals contain the signed review interval are permitted.
- The operator authenticates and installs the trusted values independently; copying values out of an untrusted author checkout is not a trusted provisioning method.

Signed payload fields:

- `schemaVersion: 1`, `keyId`, `reviewer` (must match the external key principal), `issuedAt`, `expiresAt` (no future issuance; max seven days and within both external trust validity and key validity).
- `subject`: exact unsigned observation produced by the reviewed verifier at the exact candidate. It binds repository, actual Git commit and tree, verifier and toolchain digests, matrix raw committed bytes and semantic digest, P0/complex concept/profile raw blobs and canonical digests, schema-3 registry policy and both historical successors, prior registries/emitter/type-spelling/runner, current manifest12 and historical manifest11 canonical hashes, runner/tool/lock/package raw hashes, exact fixed proof ID/catalog/oracle/axis/control/assertion/limitations, literal selector/argv/mode/cache policy, actual fixture/helper/shared blob origins and SHA256 raw hashes, deterministic input digest, exact fixed normalized TAP output digest and positive 1/1 counts (zero failure/cancellation/skip/todo), Node/platform/arch and compiler package version. Current local dependency content is a trusted prerequisite, not a cryptographic compiler-byte pin. This v1 conservatively requires the same Node/platform/arch observation at verification.
- `verdict`: `partial` or `failed`, `reason`: bounded reviewer explanation, `reviewedNA: []` and `reviewedRawDifferences: []`. The latter two are intentionally unsupported beyond empty arrays in v1. A future separately reviewed format must bind exact pinned applicability reason/rationale and raw discrepancy records, never invent a new exclusion or blanket normalization. No signed `complete`, release or whole-variant credit is accepted.

The verifier reconstructs the exact expected subject independently rather than trusting payload content. A signature for another project, SHA (including same tree at a different commit), policy, selector, oracle, helper, lock, mode, cache, count or output does not transfer. Historical schema-2/manifest11 subjects do not verify under current schema3/manifest12, even with a valid signature; the exact candidate must be observed and signed anew. No key or external trust configuration is carried forward by the tool. Same exact signed payload is an idempotent attestation ID (SHA256 of canonical payload), not new credit; duplicate or competing proof IDs in a batch reject. Separate invocations do not accumulate trusted results or claim to maintain a global revocation/conflict database. Exact merged SHA needs a new signed review, no implicit ancestry or same-tree carry-forward.

A successful authenticated partial verdict is useful for prioritizing remaining controls, not declaring a variant complete. Completion needs a later exhaustive versioned atomic-coverage contract enumerating all mandatory sub-obligations and axes with valid independent evidence; all existing catalog declarations remain unassessed. The new verifier is not a mandatory integration gate and makes no live external trust claim.
