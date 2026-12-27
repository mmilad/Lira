# RFC — External language writer SDK

**Status: bounded initial module writer implementation approved on 2026-12-25.** LIRA-176 records independent PR77/78 design reviews and explicit owner approval for LIRA-177, 178, 179 and 181 only. Optional project/maps, hierarchical imports, config adapters, reader SDK, external native pilot and isolated execution remain deferred; no new language support claim. TypeScript remains the first language to make fully reliable. Research baseline: published develop ce984694a82eba9ff3ef78917f9229e4e653f911 (PR #74); rechecked against published develop ea4a9a666dab562cf4a4e2bfbf4ce641ce56baa1 (PR #76) before recording the plan. Deno, Godot and external compatibility are verification goals, not established results.

## 1. Motivation and scope

Lira is a converter: source → validated common IR → output. Readers turn source into IR; writers turn IR into a target language. Either role can exist independently. The public API should feel the same regardless of selected language.

The public Mimico PoC generates TS from a Lira core and separately emits GDScript. Its generator imports a pinned vendor checkout's root API, requests TS/JSON and calls a separate visitor with versioned IR, documentation and module configuration. The Deno caller owns file I/O/layout/cleanup; the visitor rejects unsupported node fields/numeric modes. Requirements LIRA-040/042 request explicit IR versions and a native backend extension with symbols/diagnostics/spans. The README reports a previous checkpoint pinned to Lira b8df6297eb115b1b4c793c6dcc58b2c96d9f6c59 and later verification limitations; this is their report, not Lira's verification of the project.

Lira exports parse, validate, convert, compile, resolveProject and symbolsOf; Target is a closed built-in union. Conversion returns suggested names/code/issues, not writes or execution. D056/LIRA-52 documents internal PLUGINS/WRITERS/keyword checks, not public registration or semantic proof. The private alpha package has root/optional source-profile entries; public registry/Deno support not established.

**Goals:** minimal public converter and writer-author API, explicit compatible exchange contracts, reuse validation/keywords/symbols/spans/project facts and refusal conventions, deterministic external writer without private imports, independent conformance and straightforward migration.

**Non-goals:** GDScript implementation or arbitrary TS translation, new numeric semantics, engine/physics/network adapters, marketplace or automatic installs, HTTP service, implicit filesystem lookup, arbitrary IR extension, untrusted executable loading, replacement of built-ins, new GUI/CLI configuration. Reader and untrusted execution contracts are later milestones. Implementation authorization is limited to the initial module-only writer SDK.

## 2. Minimal public API (proposed)

Keep the existing `convert(input, {target})` signature, root/TypeScript/Python exports and default behavior. Add a scoped factory and a writer helper via a public SDK subpath such as `@mmilad/lira/plugin`. No competing conversion syntax, writer-specific compile method or global registry.

Five-line consumer (illustrative, exports not current):
```ts
import { createLira } from '@mmilad/lira/plugin';
import { typescript } from '@mmilad/lira/typescript';
import { gdscript } from 'my-gdscript-writer';
const lira = createLira({ plugins: [typescript, gdscript] });
const result = lira.convert({ from: 'ts', source: code }, { target: 'gdscript' });
```

The proposed built-in adapter export from existing /typescript is not present today; add only the composable adapter needed, not another parser/package. Portable users need no optional TS compiler: createLira({plugins:[gdscript]}).convert({from:'lira',source}, {target:'gdscript'}). The host routes input/target, validates, negotiates versions, checks capability and returns existing result-style data. Same target option (single target or nonempty array); per-target outcomes remain independent. As today, Result.ok is false if any issue is blocking, even when another requested target returns files; callers inspect files and issues for partial success. Existing parse/validate/compile/etc. stay where already exposed, do not duplicate them without a real need.

Tiny writer example (deliberately narrow mock, not GDScript):
```ts
import { defineWriter, portableV1 } from '@mmilad/lira/plugin';
export const example = defineWriter({
  id: 'my-text',
  accepts: portableV1,
  supports: ['decl.function'], // add all actually supported features
  emit({ ir }) {
    return { files: [{ name: 'module.txt', code: renderSupportedSubset(ir) }] };
  },
});
```

portableV1 is a proposed SDK-owned frozen contract descriptor; the shown support list is deliberately narrow; real writers declare required child/types/modifiers/variants and refuse unsupported contexts. defineWriter derives current API metadata and conservative defaults: module-only, foreign/unknown opaque refused, source maps absent. Plugin/package version and compatibility metadata are supplied once deterministically, no filesystem discovery. A release must have a concrete plugin version, accepted contract and feature set. Target ID short/unique, reject invalid/reserved/duplicate IDs, no built-in overrides. SDK adds target/provenance, validates outputs and attaches valid host-derived diagnostics/spans by path.

emit receives readonly IR plus useful optional context and returns files/issues; optional check(ctx), optional maps/project support. Omitting check means emit itself must refuse unsupported contextual semantics before output is accepted; no hook waives host checks. Public helpers traverse/query IR without private parser objects. Advanced version/project/map options are opt-in. The SDK owns the validation/versioning protocol internally; don't burden simple authors or users with it.

Reader and Writer remain architectural counterparts. Initial public extension is **writer-only**. Built-in reader composition is distinct from a public external reader SDK, which needs its own source/span/namespace/opaque validation later. Writers do not depend on specific reader implementations.

## 3. Version and compatibility contract

Separate four meanings of version:

| Axis | Rule |
|---|---|
| Host package SemVer | Shipped implementation. Don't silently break an explicitly stable SDK contract during alpha. |
| Plugin API version | Writer lifecycle/manifest/context/result protocol; initial exact major 1, additive minor rules documented. Plugin implementation has its own independent version. Reject unsupported API major before invocation. |
| IR document version | Actual numeric versioned JSON envelope. Current v1/v2 and v3 strict native trivia have existing semantics; don't reinterpret old documents. |
| IR contract revision/feature set | Frozen published identifier of precise schema/profile and semantic feature/variant catalog. Numeric v2 alone is insufficient because native shapes evolved under it. Exact descriptor first; explicit tested additive compatibility ranges only later. |

Follow current IR contract, not an oversimplified "v1 portable, v2 native" rule: historical equality, opaque and source profiles have precise constraints, v3 reserved for explicit strict native TypeScript trivia. Preserve legacy behavior and defaults. An exact requested numeric version may refuse if lossless representation is impossible; never drop fields/trivia/opaque, erase profile or change equality semantics. Newer envelope carrying older payload must be explicitly permitted/tested or refused. Unwrapped IR uses current validation; persisted documents should be versioned. Legacy JSON envelopes lack proposed revision marker: document legacy decoding to validated canonical snapshot; don't guess a writer's contract. The SDK descriptor can initially carry revision identity without changing old envelopes.

Publish schema/semantic catalog with exact identifiers, tracked canonical digests (audit, not sole compatibility protocol), variant and field relationships rather than node kind alone. New features under existing numeric version receive a new catalog revision; unsupported shapes/fields refuse before emit. Freeze **published contract revisions**, not all ongoing v2 implementation.

Typical callers negotiate automatically through supported descriptors; advanced optional conversion options can request an exact representable document version and, when needed, contract revision. No new required argument. Internal order:
1. Validate manifest/API major/IDs.
2. Parse using specified reader/profile, validate original IR/version and requested representation; refuse invalid/unrepresentable versions instead of fallback.
3. Derive validated exact revision/required features and provenance from host, not plugin claims.
4. Match accepted profile/version/catalog revision and supported actual features; unknown fields/new variants refuse.
5. Apply contextual checks, emit and validate result. Preserve independent target outcomes.

Plugin API/IR contract versions are **not** receipt/evidence registry schema versions. Historical test manifests/registries remain immutable evidence; don't repin merely to introduce SDK.

## 4. Internal writer contract

defineWriter builds an immutable validated manifest: ID/plugin/API version, writer role, accepted profile-document-version-revision descriptors, exact features/variants, optional check/maps/project capabilities, options validation and opaque policy. Default foreign/unknown opaque refusal; future same-language exact opaque writing needs native checked re-import. No arbitrary IR extension in v1.

**Host input:** validate schema/profile/semantics and derive facts; don't trust caller-asserted validated brands, symbols, keywords or ranges. Safely copy/freeze JSON-like data (reject cycles, executable/accessor/prototype tricks); no compiler AST objects. Snapshot binds paths/facts/spans to one revision. Writer context exposes:
- Versioned document / readonly ir alias, profile/contract/feature inventory per path, revision provenance.
- Available spans, lexical links, symbols, diagnostics; original source only if supplied and needed. JSON reconstructed coordinates labelled reconstructed. Unresolved/external/opaque/signature/absent facts explicit, no guessed types/provenance.
- Module identity, optional project snapshot, validated target-specific data options. Reuse public data types or SDK-specific additive types if current Issue/Target/Symbol contracts cannot carry plugin IDs.
- Read-only path traversal, feature discovery and symbol/path lookup helpers. No private imports or mutable global state.
Test actual mutation/cross-host data integrity; readonly types/freeze are not security isolation.

**Capability/preflight:** combine D056 keyword discovery with exact variant/field/profile checks. Manifest support is declaration, not proof. Report all unsupported required features by known path; writer can't waive host checks. Supported syntax may still refuse numeric bounds, int/float/overflow/division/index behavior, unknown type, target identifier/annotation, module dependencies or receiver/evaluation order. Optional check convenient; emit refuses newly discovered unsupported context. No raw foreign opaque or guessed lowerings.

**Output/diagnostics:** validate issue/result shape, discard all files for blocked target/request scope; invalid input blocks all, target-local refusal only that target. Unrelated targets succeed in request order; overall Result.ok remains false when any blocking issue exists. Existing built-in nonblocking compiler diagnostics unchanged; external writer blocks absent semantic facts when necessary. Catch exceptions/invalid result as structured failures without host secrets/paths. Proposed SDK-specific codes align with existing conventions: plugin-api-incompatible, plugin-contract-incompatible, ir-version-not-representable, plugin-id-conflict, unsupported-output (keyword/path/target), plugin-context-unsupported, plugin-invalid-result, plugin-exception, plugin-map-invalid. Issue has plugin/target, code, message, blocking, severity, optional verified IR path/keyword and source/generated file/range; host derives location only from matching snapshot. Structural validation isn't target semantic proof.

## 5. Optional project context, mappings and file ownership

Module-only first: complete the public package and module conformance gate (LIRA-181) before optional project/map capability (LIRA-180). The module SDK does not require either extension. Caller supplies explicit project-relative POSIX path → source map and entry/profile/resolution options; no filesystem walk/network/package lookup. Reuse documented public resolveProject/native evidence where available and keep virtual/compiler resolution separate. Type-only/declaration-only endpoints not runtime imports; missing, outside, external, opaque and unverified stay distinct. Don't guess bindings. A project writer receives validated module snapshots and graph only when supported, refuses missing required facts. Module-only writer requested for project output refuses, not invents a package.

Host is data-in/data-out. Writer returns relative logical names/code with target, revision and module metadata, deterministic order. No writes/deletion. Validate paths: no absolute/root/drive/UNC/URI, backslash, dot/dotdot, empty segments or NUL. Reject duplicate/casefold-colliding output names per explicit cross-target layout policy. Optional caller namespace/prefix can disambiguate, not mandatory. Caller owns disk persistence and cleanup including checking real paths/symlinks; virtual validation cannot certify physical path safety. Never modify caller's existing files.

Optional project/map work (LIRA-180) verifies its own fresh-package and native conformance; this is not part of the initial module gate. Maps use half-open UTF-16 offsets into generated text with IR path and source file/range when known, matching revision. Validate bounds/order/path/source identity, allow documented innermost-node overlaps. Distinguish exact vs ancestor-derived source and synthetic/unmapped; missing map explicit, no fake original span from reconstructed JSON. Validate claimed partial/complete mapping through conformance. Diagnostics use verified source/generated file and range. No automatic docs reconstruction or comment loss disguised as success; initial writer may receive explicit documentation sidecar as options.

## 6. Example compatibility/refusal matrix (not tested claim)

| Request | Expected |
|---|---|
| Valid portable input, exact accepted contract and all actual features/context | Invoke writer; files/issues |
| Native-only v2/v3 with v1 requested | Refuse if not losslessly representable |
| Unknown document version or revision | Refuse before writer |
| Recognized kind, unsupported new field/variant | Invalid schema or unsupported feature |
| Known numeric version, wrong profile | Refuse incompatible contract |
| Foreign opaque/unsupported required syntax | Blocking issue at known path; no target file |
| Known syntax, unsupported int/float/index semantics | Contextual refusal |
| Valid target A, refused target B | A files retained, B absent; Result.ok false because B blocks |
| Bad path/map/duplicate output/partial + blocker | Reject target result |
| Unsupported plugin API major, duplicate or built-in ID | Reject registration/invocation |
| Changed writer implementation, unchanged manifest | Re-run conformance; no automatic equivalence proof |

## 7. Trust and execution

A caller-imported in-process ESM plugin is intentionally trusted code, like any selected dependency. It can access ambient runtime FS/net/global state; freeze, worker or manifest does **not** provide a security sandbox. Initial SDK accepts only explicit trusted local writer objects; no implicit imports from URLs/paths, discovery/install, eval, command invocation, host FS/network access capability, generated program execution. Caller may perform authorized I/O outside host. Trusted sync code may hang; no promised hard timeout/security isolation. Ordinary exceptions and invalid outputs fail target, but malicious code execution is out of v1 scope.

Future untrusted adapter separately needs serialized protocol, explicit runtime permissions, OS/process controls for Node/Deno, no shell execution, time/memory limits/cancellation and adversarial tests. Do not equate Deno permission flags or a Node worker with security certification. HTTP transport only with later real demand.

## 8. Migration for an external GDScript writer (optional pilot)

Current Mimico workflow unchanged. After SDK conformance, keep writer and engine/physics/network adapters in their own repo. Pin installed package or approved tarball / public SDK entry rather than private imports; public npm release not assumed. Wrap existing IR visitor with defineWriter, declare tested profiles/versions/contracts/features and numeric domain. Keep caller-owned Deno I/O, layout and manifest cleanup. Numeric mode, documentation sidecar, module configuration explicit validated options; game roles stay external. Reuse host facts where exact, retain writer-specific numeric/bounds and unsupported node checks. Request exact representable version where necessary; preserve known mixed legacy documents without blanket downgrade.

Pilot representative self-authored equivalent small fixtures for classes/methods/properties, arrays/loops/calls and supported numeric/domain rules. Verify native results/errors in actual GDScript/Godot and TS/Deno where supported; no claim of general translation, physics/network correctness or arbitrary integer semantics. Reuse colleague's own fixtures only under appropriate licensing/permission; no implementation copying, repo edits or contact in this plan. No GDScript reader implied. Keep pilot and core TypeScript readiness separate.

## 9. Conformance and acceptance gates

- Public contract/version positives and negatives from section 6; compatible legacy v1/v2/v3 defaults, exact requested version/revision, lossless refusal, malformed manifest/unknown field/shape/feature and ID conflicts. Spy proves no writer invocation on preflight blocker.
- Initial module gate: independent mock writer package, public typed SDK imports and minimal factory/defineWriter sample. Authored supported cases and numeric/unknown-fact negatives, mutation/cross-host integrity, exceptions/partial results, independent target success with Result.ok false if any blocking issue, invalid/colliding paths and result validation. No execution of submitted code.
- Optional project/map gate after module package conformance: explicit project authored import/link positive and missing/type-only/declaration-only/opaque/unverified negatives; graph/map/path fidelity including exact UTF-16 astral/CRLF maps/diagnostics, synthetic/unmapped and invalid mapping cases. No invented symbols, no implicit I/O. Native evidence only if verified. Repeat fresh Node and actual Deno package checks for the optional capability.
- Fresh installed/tarball ESM consumer Node 24 and strict types; portable root/writer must not load optional TS/Python deps or add runtime dependency. Actual Deno 2 version/package import tested without separate Node binary if supported, offline after dependency setup; Node shim is not Deno proof. Distinguish package runtime from Deno-specific language resolution. Existing browser/Node consumers unchanged; browser extension host optional until tested.
- Existing full strict TypeScript gate on exact candidate (actual browser, package, frozen/real corpora and historical receipts/variant checks). Unaffected outputs exact or separately justified; no casual repins. Plugin conformance distinct from TS readiness. Record commands/version/commit and independent review. Missing runtime = pending.
- Docs minimal samples, contract matrix, version refusal, trust/data ownership/diagnostics/migration, actual install path/private alpha limits. External native writer proof only from independent native checks. No publication promise without release authorization.

## 10. Plantool work packages (planned)

LIRA-175 is the initiative under LIRA-52, related to LIRA-4/14/17/23. Historical decisions and evidence remain unchanged. The initial owner-approval gate LIRA-176 is closed for the bounded module-only work (see recorded approval); LIRA-177 is the first implementation tranche, followed by 178, 179 and 181. Optional 180 remains deferred and requires separate owner direction. LIRA-182–186 are deferred in planning and require separate scope approval; the owner approved the planning scope of LIRA-185 and LIRA-186 on 2026-12-24, not implementation. See Plantool for per-ticket checked acceptance and exact evidence; the independent SDK gate remains outstanding.

| Ticket | Work and acceptance boundary |
|---|---|
| LIRA-176 | Independent RFC/design review, resolve findings, explicit owner approval of bounded implementation. No product changes before approval. |
| LIRA-177 | Freeze initial supported IR contract descriptors, compatible legacy decode/defaults, exact requested version/refusal, profile/feature/variant invariants and immutable evidence. |
| LIRA-178 | Minimal defineWriter and scoped factory using existing convert, public typed consumer, explicit accepted contracts/features, reject invalid/duplicate IDs, no new unnecessary deps or optional-parser regressions. |
| LIRA-179 | Validated module host, immutable snapshot and public helpers; preflight spy, contextual/opaque refusal, independent targets, mutation/exceptions/partial outputs/invalid paths; no implicit I/O or generated execution. |
| LIRA-180 | Optional project context and provenance maps after 181, fresh package and project/map-specific conformance with authored positive and missing/type-only/opaque/unverified cases, exact UTF-16 paths and no fabricated original ranges/bindings; not required for module SDK. |
| LIRA-181 | Initial module-only fresh package and actual Node/Deno consumer/conformance, core version/refusal/path/output checks, documented version/commands, exact strict TypeScript gate and unchanged historical evidence; no npm publication without authorization. |
| LIRA-182 | Optional external native writer pilot after module conformance and separate owner/fixture permission; add 180 only if project/maps genuinely needed. Bounded actual native results and errors; no core new language claim. |
| LIRA-183 | Deferred external reader design review after writer conformance and TS priority review, no new reader implementation. |
| LIRA-184 | Deferred untrusted executable isolation research only with actual demand/owner direction; independent threat model/control requirements, no initial sandbox claim. |
| LIRA-185 | Deferred hierarchical module identity and both import forms, explicit canonical graph and deterministic target layout design only; no dependency from either SDK milestone. |
| LIRA-186 | Deferred configuration/custom settings data adapter discovery after module conformance and real consumer demand; no core requirement or TypeScript readiness dependency. |

Dependencies: LIRA-176 directly blocks LIRA-177–186; LIRA-177 → 178 → 179 → 181 is the module-only SDK milestone. Optional LIRA-180 depends on 179 and 181 and has its own project/map conformance (not a prerequisite for 181). LIRA-182/183/184/186 additionally depend on 181 and are separately gated/deferred, not automatically started at its completion. Add 180 as a pilot dependency only later if genuinely necessary. LIRA-175 remains in planning. All planned implementation tickets have individual evidence-based acceptance criteria in Plantool.

Separate follow-on design: [Issue #75](https://github.com/mmilad/Lira/issues/75) is tracked as **LIRA-185** (in planning, unassigned, owner gate 176). LIRA-28/D070 already cover explicit file-map resolution, not first-class hierarchical logical identities. On 2026-12-24 the owner approved planning both qualified logical imports and existing relative file-path imports. The hierarchy is an optional project-aware layer related to LIRA-180, not a prerequisite for it or the initial module SDK. Dotted syntax is only a proposal; exact grammar, IR representation, segment/prefix rules, stable identity encoding, legacy flat behavior and version/profile/contract negotiation remain design work. Refuse lossy downgrades; preserve the distinction between declared logical identity and physical virtual file path. Later implementation needs an explicit owner decision.

The design must distinguish three responsibilities:

1. Index canonical module identities from the caller's explicit source-file map. No implicit filesystem discovery or network lookup; duplicate or invalid identities and normalization/case collisions are diagnosed, never guessed. Distinct parents may share the same leaf name.
2. Resolve qualified logical and relative file-path imports to module and exported-symbol identities with explicit resolved/unresolved dependency graph facts. Moving a file without changing its logical ID must preserve qualified-import resolution. Relative imports retain their existing path-based behavior. Diagnose missing/ambiguous targets or missing exports; no implicit search or invented bindings. Syntax must distinguish the two forms unambiguously, retaining native and legacy semantics.
3. Project-aware writers derive deterministic safe output paths and import spelling from that graph, using their selected target/runtime layout policy. For example, TypeScript extensions depend on the target runtime/compiler settings, and a GDScript writer can map to script resource paths. Neither target encoding belongs in the canonical logical identity; detect output-path collisions before accepting files. This is not a GDScript or Deno/Node resolution implementation claim.

Candidate future self-authored acceptance fixtures, based on the [public three-module explanation in Issue 75](https://github.com/mmilad/Lira/issues/75#issuecomment-8043852539): use logical identities such as `sample.input.history`, `sample.snapshots.timeline` and `sample.prediction.replay`, with the last depending on named exports from the first two. Verify qualified and relative forms, preserved symbol edges, moved source path with unchanged ID (qualified form), two distinct parents sharing `history`, legacy flat imports, and deterministic layout/spelling under separately specified runtime policies. Negative cases include invalid segments, duplicate/ambiguous/missing IDs, missing exports, case or normalization collision, unsafe paths, output collisions, and exact-contract/version refusal. Validate actual target output only in the relevant native environment; the illustrative identities are not accepted grammar or executable examples. No code or implementation fixture copied.

Deferred discovery: **LIRA-186**, optional data-format adapters for configuration and custom settings (in planning, low priority, unassigned, blocked by LIRA-176 and LIRA-181). The owner wants this direction eventually but it must not block TypeScript readiness or core/module/project SDK milestones. Wait for a concrete consumer and format before deciding whether an external writer can use existing validated IR/contracts or a separate data-domain adapter is more appropriate. Do not require a core API expansion or a new format today. Straight keyword/field mapping works only when representation and semantics match; an adapter may need typed scalars, lists, maps, ordering/shape and schema validation, deterministic escaping/quoting, and contextual rules. For instance, a JSON key is a string even when a code-language identifier could be unquoted; YAML plain scalar spellings may represent a boolean or number rather than the intended string, depending on the selected format/version/schema. Such distinctions require structured context, not arbitrary substitution of adjacent words. Use the smallest format-specific parser/emitter rules only when evidenced by the real format; no speculative rule DSL, executable config evaluation, lossy coercion or unvalidated output. Later design should include authored positive and negative structured-data/escaping/schema examples, explicit refusal of unsupported semantics, no new shipped format or support claim, and separate owner approval before implementation.

## 11. Decisions and alternatives

Retain standalone raw IR consumers, but they repeat validation/version/diagnostic plumbing. Reject exposing mutable internal tables or expanding global compile semantics to arbitrary strings immediately. Additive scoped factory with registered targets preserves existing typed built-ins. No HTTP/marketplace before demand. External GDScript pilot after SDK, not a core dependency. Freeze exact published contract revisions, not all active v2 shapes forever.

Recommend trusted local module writer first, one familiar convert method, composed built-in readers and tiny defineWriter helper. Advanced version/maps/project options only as needed. Owner asked for planning first; ask further decisions only for external fixture permission/contact, publication, untrusted execution or change in language implementation scope. Only the bounded initial module writer implementation has been authorized; release and optional scope are not approved.

## 12. Follow-up proposal: dogfood the native TypeScript adapter (LIRA-189)

Planning only, prompted by the owner's 2026-12-25 suggestion to register our
own TypeScript parser through the SDK so real use exposes missing abstractions.
The initial module-only writer SDK passed actual installed Node/Deno
conformance (LIRA-181, PR #84); that is not native third-party conformance.
The existing public syntax already works:

```ts
import { createLira } from '@mmilad/lira/plugin';
import { typescript } from '@mmilad/lira/typescript';
const lira = createLira({ plugins: [typescript] });
const result = lira.convert({ from: 'ts', source: code }, { target: 'ts' });
```

At the inspected exact baseline `ed7f2f5940579c549f02eaed97e600179b5953f1`,
`builtinAdapter` carries a private descriptor identity and legacy `parse` and
`convert`. The host selects an API by input, delegates built-in-only calls
wholesale to that API and calls `convert` again per built-in target in mixed
requests. The existing external writer admission is intentionally narrower.
A wrapper alone therefore does not exercise a common reader/writer lifecycle.

**Proposed internal boundary.** Introduce explicit reader registrations from
input language/profile to checked unit, and writer registrations from
validated unit/profile and target to target result. Use one registry and
dispatcher, deriving capabilities from existing D056 keyword/blocker logic
and native validation rather than duplicating parser or emitter logic.
Adapt the existing trusted TypeScript descriptor to register both roles, and
extract only the needed validated-unit generation seam from the current API.
A conversion reads the original source once; writers consume that unit.
Checked JSON decoding, compiler reimport of generated output, and traced
source-map verification remain necessary independent checks, not redundant
source dispatch. Legacy root and optional-entry APIs retain their signatures
and results. Keep portable TS output usable without an optional TS compiler,
and do not add a compiler dependency to the root or plugin entry.

Native admission is scoped to the built-in adapter: identify actual
sourceKind/profile, lossless exchange version (including native v1 as well
as v2/v3), exact checked schema/feature capabilities and a scoped internal
contract revision. Validate through existing codecs, compiler and checked
native emission; reject forged or unknown fields and mismatched versions,
carry authentic source spans/links and distinguish reconstructed JSON
provenance. Do not equate numeric version with acceptance, invent native
facts, accept foreign opaque nodes, or use shape keywords as semantic proof.
Same-language opaque reprint retains its existing checked-reimport rule.
Preserve private descriptor identity and reserved IDs. External writer
hooks still get immutable validated portable data, never native compiler
objects or a caller-asserted validated unit. Internal compiler state need
not be exposed or frozen. The public `portableV1` contract stays exactly
unchanged.

**Compatibility traps and tests.** Preserve legacy filenames, issue codes,
ordering and source ranges, links, maps and independent target outcomes.
In particular, built-in-only `generate` may emit when a parsed unit is
non-null even if diagnostics block; the current mixed path aborts on a
blocking parse. Record that distinction, not a silent policy change.
Built-in source maps/entry options retain their current semantics, while
external module writers still refuse them; mixed requests retain path
collision rules and first accepted target ownership. TS-to-Python and
Python-to-TS bridges depend on input provenance and semantic checking,
not simply target identity. Do not route a native unit through a generic
portable declaration or alter JSON version negotiation.

Before changing behavior, capture differential expectations from the exact
published baseline selected for implementation (also pin the inspected
PR #86 baseline for unchanged cases). Compare complete registered and
legacy Results, including code, file order/names, issues, spans, links,
maps, IR and facts/keywords, against that baseline and independently
authored assertions, not merely two entry points sharing new code.
Instrument reader/writer dispatch and preflight to prove the new lifecycle
is actually used. Exercise current relevant TS feature-matrix cases,
native and portable source/JSON v1/v2/v3, malformed/unknown variants,
optional parser absence and input-specific cross-target bridges, mixed
success/refusal/unsafe outputs, and native exclusion from external hooks.
Retain existing six frozen TS files, eight date-fns files, four type-fest
declaration files and authored project graph/diagnostic checks, including
rechecking generated files through the existing project resolver; no new
project SDK required. Test fresh installed typed consumers with TS on
Node 24 and actual Deno 2, plus portable-only consumers without optional
parsers, and run the full strict integration gate. Preserve historical
receipt digests and evidence policies; if affected exact pins need a
successor, retain reconstructible old artifacts and compare actual per-case
outputs, without weakening checks. Parity is not proof of broader
TypeScript feature readiness.

LIRA-189 is a planned internal native lifecycle and differential
conformance task, dependent on completed LIRA-181 and related to LIRA-52.
It may land incrementally but does not displace in-flight TS features
or imply new external native acceptance. LIRA-183 remains the separate
public reader design, and the optional external native pilot, project/maps,
hierarchical imports, configs, new languages, public release and untrusted
execution remain out of scope. Implementation is scheduled separately.

## 13. Wider writer contracts (LIRA-208, issue 109)

On 2026-12-26, the owner authorized integrating PR #188 for `if` and `else`
in r2, and separately authorized integrating PR #196 for local variables,
constants and assignment in r3, subject to independent review and verification.
The r4 calls followed in PR #202. TypeScript input for external writers
(LIRA-207, issue 108) is described in section 14. Python input and further
revisions remain design proposals.

**Contract identity.** A step publishes a new frozen descriptor with its own
revision, catalog and pinned digest. It contains everything the previous one
has. A published descriptor never changes, and the document version stays 1.

**Negotiation.** A writer names one descriptor in `accepts`. The host admits
the program once per accepted contract, so a writer never sees a construct
outside its own contract, even next to a writer with a wider one. The host does
not translate between revisions or pick one for the writer.

**Refusals.** A valid program that does not fit is refused with one issue per
construct: keyword, path, known source range and, if there is one, the revision
that includes it. A malformed document is refused by field, as before.

| Step | Revision | Adds | State |
|---|---|---|---|
| 0 | r1 | functions with returned expressions | published, unchanged |
| 1 | r2 | `if` and `else` | published in PR #188 |
| 2 | r3 | local variables, constants and assignment | published in PR #196 |
| 3 | r4 | calls between functions of the module | published in PR #202 |
| later | open | loops, `void` functions, lists, classes | design proposal; concrete writer and owner approval required |

Each step has positive, refusal and runtime tests, plus a consumer that runs
from the installed package in Node and Deno.

**Alternatives not taken.** Adding features to r1 would let an existing writer
receive statements it was never written for. One growing "latest" descriptor
would have the same problem at the next release. A negotiated list of revisions
in `accepts` would leave the writer to find out which IR it received; a writer
that wants more constructs can accept the newer revision instead, because it
includes the older one.

## 14. TypeScript input for external writers (LIRA-207, issue 108)

milad approved building TypeScript and Python input in the Claude project on
2026-12-26 ("Both, more code first"). This is the TypeScript step. Its
integration follows the same review and authorization as r2 to r4.

1. The registered TypeScript reader reads the source once.
2. The built-in `lira` writer turns the checked unit into portable Lira or
   refuses. There is no second converter.
3. That program is admitted against the contract the writer accepts.
4. Any TypeScript diagnostic refuses the request for external writers.
5. The host compares the native and the portable IR without IDs, the source
   profile and the spelling of signed number literals. Any other difference
   refuses the request. Equal paths are what keeps the original ranges valid.

No contract descriptor changes. Existing writers need no opt-in, because they
only receive data inside their contract. The SDK still loads no parser.

**Alternatives not taken.** A native TypeScript contract would expose the
internal IR of the reader. A second lowering inside the SDK could disagree with
the built-in Lira output.

## References

Own exact reviewed PR74 base (recheck latest before committing):
- [D056/LIRA-52 internal plugins](https://github.com/mmilad/Lira/blob/ce984694a82eba9ff3ef78917f9229e4e653f911/docs/planning/language-plugins.md)
- [Conversion API](https://github.com/mmilad/Lira/blob/ce984694a82eba9ff3ef78917f9229e4e653f911/docs/conversion-api.md)
- [IR exchange contract](https://github.com/mmilad/Lira/blob/ce984694a82eba9ff3ef78917f9229e4e653f911/docs/ir-contract.md)
- [Public API/types](https://github.com/mmilad/Lira/tree/ce984694a82eba9ff3ef78917f9229e4e653f911/api)
- [Internal keyword tables](https://github.com/mmilad/Lira/blob/ce984694a82eba9ff3ef78917f9229e4e653f911/tools/keywords.mjs)
- [Package exports](https://github.com/mmilad/Lira/blob/ce984694a82eba9ff3ef78917f9229e4e653f911/package.json)

External public example, read only:
- [Mimico README/report limitations](https://github.com/erfan-robot/multiplayer_lira_core)
- [Requirements P0 custom backend, LIRA-040 and LIRA-042](https://github.com/erfan-robot/multiplayer_lira_core/blob/main/REQUIREMENTS.md)
- [Generator](https://github.com/erfan-robot/multiplayer_lira_core/blob/main/tools/generate.ts)
- [Native visitor](https://github.com/erfan-robot/multiplayer_lira_core/blob/main/compiler/emit-ir.mjs)

No source implementation copied; no repository changes made in drafting.
