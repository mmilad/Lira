# Conversion API

Use the ESM entry `@mmilad/lira` for Lira and portable JSON. It can generate TypeScript without loading a compiler. Use `@mmilad/lira/typescript` for the same calls with TypeScript input and source-profile JSON enabled. The latter requires the pinned TypeScript environment. The local alpha runs synchronously. No conversion executes a submitted program.

```ts
import { parse, convert, validate, compile, type Issue } from "@mmilad/lira";
import { convert as fromSource } from "@mmilad/lira/typescript";

const source = "module math\ndefine function twice(x: number) -> number\n  return x * 2";
const input = { from: "lira", source } as const;
const generated = convert(input, { target: ["ts", "py"] });
for (const file of generated.files) console.log(file.name, file.code);

const saved = convert(input, { target: "json" });
if (saved.ok) {
  const reopened = parse({ from: "json", source: saved.files[0].code });
  const checked = validate(reopened.ir);
  if (checked.ok) console.log(compile(checked.ir, { target: "ts" }).files);
}

const ts = { from: "ts", source: "function greet(s) { return s }" } as const;
const mixed = fromSource(ts, { target: ["lira", "py"] });
const invalid = parse({ from: "lira", source: "module bad\nreturn 1" });
for (const result of [invalid, mixed]) {
  const errors: Issue[] = result.issues.filter(d => d.blocking);
  for (const d of errors) console.log(d.code, d.target, d.line, d.message);
}
// mixed.ok is false. Lira and Python need an explicit parameter type, so both refuse.
// An omitted result type alone is fine: Lira spells it -> inferred (D060).
```

## Contract

- `parse({from, source, moduleName?})` validates one text input and returns ok, ir, issues, links and spans. Only TS input accepts an explicit moduleName. Otherwise the first-line module comment or input supplies the TS name. Lira and JSON carry their own names. Source text stays on source, with JSON text on jsonSource for JSON inputs. See [diagnostics](ir-contract.md).
- `validate(ir)` checks an unwrapped IR value, including data received from other processes, and refreshes derived IDs or compiler facts. Treat the result as a new revision. For versioned JSON documents use parse.
- `compile(ir, {target, entry?})` implements M5. It validates IR before emitting. `convert(input, options)` combines parsing and generation. Both return the parsed data with files and issues. M5 diagnostics are the shared issues array. No disk writes. File names are suggestions. Each request covers one module and one target or a nonempty array of distinct targets.
- `ok` means no blocking issue. A failed parse has null ir and no conversion files. A refused target has no file. Other requested targets can succeed, in request order. Check issues even after success for pre-existing compiler diagnostics. The optional entry flag requests application startup only for authored code targets. Omit it for library output.
- Targets are ts, py, lira (keyword text), json (v1), ir (unwrapped JSON), description (English summary), facts (JSON version 2: operations, expression types, links and spans; see [Facts](#facts-lira-87)) and keywords (the keywords the program uses and, per code target, every blocking keyword with its IR path; see [language plugins](planning/language-plugins.md)). The keywords report is shape-only: it lists what follows from node kinds and modifiers. Refusals found by the type checker, currently only `py.str.order` for Python ordering that is not between two known numbers, appear as `unsupported-output` issues of the ts and lira targets but not in the report, so an empty `targets.ts` does not guarantee that the ts target succeeds.
- `sourceMap: true` adds `map` to each ts and py file (LIRA-36): sorted entries `{start, end, path, source?}`. `start` and `end` are half-open UTF-16 offsets into the file's code, trimmed of whitespace; `path` is the IR node that produced the range (the innermost entry wins). `source` is the input range of that node or of its nearest ancestor with a recorded range, with that ancestor's `path`. Lira input records declarations and statements by line; TypeScript input also records expressions. Output without an entry is synthetic, such as Python helpers and headers. Python moves field defaults into `__init__`, so their entries sit inside the constructor's range. Paths are valid for one revision only; regenerate the map after any edit. Maps never affect semantic comparison. If a string contains the private-use characters U+E000 to U+E002, the file is generated without a map and a non-blocking `source-map-unavailable` issue is added. The lira target has no map yet.
- A code target that cannot write a keyword the program uses is disabled with one `unsupported-output` issue per use, carrying `keyword` and `path`. Look up the source range in the result's spans. IR paths are local to the current revision. The TS profile derives compiler links. Both source profiles provide expression spans; Lira input has declaration and statement spans. Use `roundTrip(source, moduleName?)` on the TypeScript entry for structural re-import checks.

## Python input

Use `@mmilad/lira/python` with the optional `@lezer/python@1.1.22` dependency. The entry accepts portable input, Python source and Python-profile JSON. In Node 24 the CLI infers the profile for a .py file, or use `node tools/lira.mjs convert - --from py --target lira` for standard input.

```js
import { convert } from "@mmilad/lira/python";

const input = { from: "py", moduleName: "math_demo",
  source: "def twice(x: float) -> float:\n    return x * 2.0" };
const result = convert(input, { target: ["lira", "ts", "json", "py"], sourceMap: true });
console.log(result.files, result.issues);
```

Typed functions with simple returns, branching and arithmetic can cross the portable boundary. Use `2.0` for a float. Python integer literals, division, imports and comments block portable targets; a comment inside a function no longer hides the function from analysis (D094). When one target fails, inspect the issues and the other returned files. Native output reprints the IR and checks structural equality after re-import. Source formatting may change. Function locals (`x: float = 1.0`, later `x = ...`), positional calls of plain names and `elif` chains are modeled too (D092). Lezer recovery errors and invalid Python that Lezer accepts but CPython rejects (inconsistent tabs, unterminated strings, `print x`, misplaced arguments, D093) produce `py-syntax` with a range. The reader does not resolve names or enforce annotations. Never execute untrusted output.

## Symbol ids (LIRA-75)

`symbolsOf(ir)` (every entry) lists declarations with an id that survives unrelated edits: `<module>:<container>.<name>`, for example `input:Box.size` or `m:C.go.y`, with `#2`, `#3` for later declarations of the same name in the same container. Blocks are not containers, so locals belong to their callable. Each entry also has `kind`, `name`, the current IR `path` (look up its range in `spans`) and its `container` id. An id changes when the symbol or a container is renamed, or when a same-named sibling is inserted before it; inserting other code does not change it. Names declared inside opaque text are not listed. The module name comes from the input as for `parse`; TypeScript input without one is named `input`. An id identifies a symbol within one module; across the files of a project the identity is `(file, id)` (see Projects).

## Projects (LIRA-28)

`resolveProject({ files, entry? })` from `@mmilad/lira` (`.lira` files) or `@mmilad/lira/typescript` (also `.ts` and `.mts`) resolves imports between the files of an explicit map. Keys are project-relative POSIX paths. Nothing is read from disk or the network, and each file is parsed alone, as by `parse`.

- `./` and `../` imports resolve to a file of the map, trying the written path, then `.lira`, `.ts` and `.mts`. A specifier ending in `.js` or `.mjs` (TypeScript ESM style, `./is.js`) names exactly the source `is.ts` or `is.mts` of the map; no extension is appended, so `is.js.ts` is never its source (D095). Other sources are `external` edges and are not resolved.
- Every project issue has `file`. It also has an IR `path` into that file when one exists. Do not require one: `invalid-project-path`, `unreadable-module`, `missing-entry`, `unsupported-project-file` and `import-cycle` have none, and `missing-entry` names a `file` that may not be in the map.
- Blocking: `import-missing`, `import-outside-project`, `import-not-exported`, `duplicate-export` and `unresolved-export` (all with `path`), and `unreadable-module`, `invalid-project-path` and `missing-entry`.
- Non-blocking: `import-cycle` (with `cycle`), `unsupported-import` for an import or export kept as opaque text (for example `import d from` or `export * as "n s" from`), `unsupported-project-file`, `import-unverified` and `import-type-as-value` (a TypeScript value import of a name that is only a type there; no runtime value link is created, D100).
- `import-unverified` replaces `import-not-exported` when the imported module does not declare the name but has top-level export text kept as opaque, such as `export * as ns from "./m.js" with { }`, `export {} from`, `export =` or an exported declaration the reader could not model. That text may provide the name, so the import is neither confirmed nor refused. The issue carries `to` (the imported module) and, when opaque text is involved, `opaque` (its IR paths); no link is created. Multiple possible declarations are also unverified, not guessed. `export default` text can only provide `default`. A name that no export of the module can provide stays a blocking `import-not-exported`.
- `links` connect each imported name to the exporting module and the IR path of its declaration. A re-export points at the import item, so follow the next link. `reachable` lists the files reachable from `entry`.
- TypeScript type-only imports (D100): an `import type` edge has `lane: "type"` and is left out of cycles and `reachable`, because TypeScript erases it with its module load. An ordinary clause whose items are all `type` still loads the module, so its edge is a runtime edge even though it has no value links. Links from `type` items or `import type` have `lane: "type"`. A named one also has the `meaning` of the exported declaration: `type` (interface, type alias), `value` (const, function; usable through `typeof`), `both` (class) or `any` (an exported name that is itself an import). Links without `lane` are value links. A type and a value of the same name are separate exports: a value import links the value, while a type-only import of both (it may mean either, through `typeof`) is `import-unverified` without a link.
- TypeScript named exports and re-exports (D101): `export type { A }`, `export { type A }`, local `export { x }` of an imported name and static `export { a as b } from "./m.js"` (whole `export type` or per item) are followed to the declaration they name. A re-export statement is an edge like an import: `export type { } from` has `lane: "type"`, an ordinary list loads the module even when every item is a type. Each re-export item is a link with `binding: "reexport"` (it binds no local name). `to` and `declaration` stay the first hop; when that hop forwards the name, the link adds `origin` (`file`, `declaration`, `name` of the proven declaration) and `via` (each forwarding hop's `file` and export entry `path`). A name exported with `export type`, a `type` item or a type-only import serves only type uses; a value import of it is `import-type-as-value`. A chain is linked only when every hop is proven: a missing, external or unreadable hop module, a hop name its module does not export, opaque export text, several possible declarations or a cycle (a repeated lane, file and name) make the import `import-unverified` with no link; `reason` is `unresolved`, `opaque` or `cycle` (with `cycle`) for a deeper hop. `export {} from`, `default` re-exports, attributes and namespace imports are not followed (namespace re-exports: D103).
- TypeScript star re-exports (D102): `export * from "./m.js"` is a runtime edge and `export type * from` a type edge; both are followed for every name except `default`. An explicit export of the name in the barrel (in any lane) shadows all stars. Otherwise every star is consulted: stars that reach the same declaration (a diamond) give one link, with the `via` of the first star in source order; distinct declarations are `import-unverified` (ambiguous), and so is a value next to a type-only provider of another declaration. A star whose module is missing, external or unreadable, or whose answer is unverified, leaves the name `import-unverified` even when another star proves it. Names reached through `export type *` serve only type uses (`import-type-as-value` for a value import). A star leading back to a lookup in progress provides nothing on that path, so star cycles terminate and still link origins reachable from them. Through a star, `declaration` and the `via` hop path are the star statement; `origin` is the declaration.
- TypeScript namespace re-exports (D103): `export * as ns from "./m.js"` (a runtime edge) and `export type * as ns from` (a type edge) export one name, `ns`, the namespace object of `m`. It is never flattened to `m`'s members and binds no local name in the barrel. Its IR is `{ op: "export", source, style: "namespace", typeOnly?, namespace: { name }, items: [] }`, with the span of `* as ns` at `/namespace`. Imports and re-exports of `ns`, directly, through named re-exports, local `export { }` of an imported `ns` or onward `export *`, link with `namespaceModule` (the module it names); `declaration`, or `origin.declaration` after forwarding hops, is the defining `export * as` statement, not a declaration in `namespaceModule`. No member of the namespace is linked. Several namespace exports of one module are one origin (a star diamond); of distinct modules they are `import-unverified`. When one star route reaches `ns` only for types and another for values, the compiler keeps whichever it meets first, so a value import stays `import-unverified`. A missing, external or unreadable target module is `import-unverified` with no link. `export type * as ns` serves only type uses (`typeof ns.f`, `ns.T`); a value import is `import-type-as-value`. String names, `as default` and attributes stay opaque.
- TypeScript type default imports (D104): `import type D from "./m.js"` is `{ op: "import", source, style: "default", typeOnly: true, items: [{ name: "default", alias: "D" }] }` (the item's span is `D`). It is a type edge, erased with its module load, and links D with `lane: "type"`, `imported: "default"` and the `meaning` of the default declaration: `export { X as default }` of a local or forwarded declaration, or an `export default class`, `interface` or `function` statement kept as opaque text (its `declaration` is that statement; meaning `both`, `type` or `value`). Such opaque statements prove the default for type uses only; value imports of `default` and the module's `exports` list are unchanged. `export *` never provides `default`, so an import through it is `import-not-exported`, as for a module without a default. `export default <expression>`, several default declarations (overloads, merges, TS2528) and a default with both a type and a value meaning are `import-unverified` without a link. Runtime default imports and `import type D, { A }` or `import type D, * as ns` (TS1363) stay opaque.
- Symbol ids from `symbolsOf` are unique within one module only. Different files can share a module name (TypeScript input without one is named `input`), so identify a symbol across a project by the pair `(file, id)`, where `file` is the project path of the module.
- Conversion still works per file. Project resolution does not change single-file results or diagnostics.

## Explicit declaration-file resolution (LIRA-133)

The TypeScript entry accepts an additional, explicitly opt-in `resolution: "NodeNext-declarations"` on `resolveProject` and on `compareNativeImports`. Its legacy no-option behavior is intentionally unchanged, including known declaration-file and extensionless ESM mismatches; it is **not** a NodeNext-ready default. The new mode is a bounded relative-file policy independently compared with actual TypeScript 5.9.3 NodeNext module and declaration evidence, not the compiler's runtime package loader.

```ts
const files = {
  "package.json": '{"type":"commonjs"}',
  "consumer.ts": 'import type { Shape } from "./contract";',
  "contract.d.ts": 'export interface Shape { size: number; }',
};
const resolution = "NodeNext-declarations" as const;
const project = resolveProject({ files, entry: "consumer.ts", resolution });
const proof = compareNativeImports({ files, resolution,
  compiler: { module: "NodeNext", moduleResolution: "NodeNext" } });
```

- The explicit map serves root and nested `package.json` metadata. The nearest package boundary determines `.ts`/`.d.ts` format (`type: module` or `commonjs`, default CommonJS if absent). `.mts`/`.d.mts` and, in this mode only, `.cts`/`.d.cts` have fixed ESM/CJS format. Invalid metadata, case or file/directory collisions refuse the virtual map; native comparison remains independently validated. Each modeled TypeScript edge reports `resolutionMode` and its actual chosen source/declaration target, if any.
- Relative emitted `.js`, `.mjs` and `.cjs` select the corresponding exact `.ts`, `.mts`, `.cts` source first or `.d.ts`, `.d.mts`, `.d.cts` declaration second. Explicit `.ts`/`.mts`/`.cts` and `.d.ts`/`.d.mts`/`.d.cts` use the same source-first TypeScript substitution after stripping the optional `.d.` suffix, as the pinned compiler does. Extensionless ESM remains missing (`esm-extension-required`); extensionless CJS supports `.ts`, `.d.ts` and simple `index.ts`/`index.d.ts` directory lookup without an explicit directory package entry. Directory-only specifiers preserve the trailing slash or dot segment, not a same-stem file. Bare specifiers, package entry algorithms, repeated-slash, dotted or encoded/unmodeled relative spellings and physical `.js.ts` fallback decoys are not guessed; unsupported relatives report `unverified` and a reason, or missing if no native-compatible candidate exists. No paths outside the map are read.
- `declarationOnly: true` marks declaration-file modules, edges or links with a declaration-only endpoint or forwarding hop. It is separate from the syntactic `lane: "type"` (whole type clause or item as before). A value-symbol declaration link, such as a sole explicit `export declare function read(...)` signature, can be verified as the compiler's exact declaration **without proving any actual runtime implementation**. No declaration-only endpoint enters runtime-source reachability or cycles, and a declaration-file entry has an empty reachable set. Namespace links still prove only a module, never its fabricated members; duplicate overload/merged declarations remain unverified when no single declaration is proven.
- External declaration modules implicitly export named declarations when there is no explicit export declaration or assignment, including unmodified modeled type aliases or bodyless function signatures. Imports themselves are not implicitly exported. An explicit `export {}`, re-export or export assignment disables that implicit rule. Unmodeled ambient declarations stay possible opaque providers; declaration scripts are not external modules (TypeScript TS2306), and no global name is made importable by guessing. Syntactic value imports of known type-only names still do not get value links; there is no usage-specific import elision inference or general ambient module/package resolution claim.
- Native comparison reports actual compiler targets/spans and diagnostics independently, with declaration-only provenance on the virtual records. Mode disagreement or unsupported resolution never becomes verified evidence. This verifies bounded compile-time bindings, **not** runtime closure or general TS completeness. NodeNext extensionless diagnostic identity is tested on canonical double-quoted examples. Existing single-unit emission canonicalizes module-specifier quotes: a single-quoted TS2834/TS2835 excerpt may change on reprint, and both raw and canonical diagnostic comparisons report that difference; the resolver does not normalize or suppress it. Exact diagnostic-bearing specifier spelling remains a separate follow-up.

## Native import evidence (LIRA-117)

`resolveProject` is a virtual resolver: its links say what Lira can prove inside the map, not what the TypeScript compiler binds. `compareNativeImports({ files, entry?, compiler, resolution? })` from `@mmilad/lira/typescript` is the separate, opt-in comparison (D116). Without the explicit declaration-resolution option, the legacy comparison stays unchanged.

- `compiler` is required and names `module` and `moduleResolution` explicitly. The only supported module system is `NodeNext`/`NodeNext`; other systems (Node16, Bundler, Deno ...) are refused, not approximated. Optional keys: `target` (`"ES2022"`), `lib` (pinned standard library file names, default `["lib.es2022.d.ts"]`), `strict` (default `true`), `verbatimModuleSyntax` and `allowImportingTsExtensions`. Every other key is refused. `noEmit`, `skipLibCheck`, `types: []` and `allowJs: false` are fixed.
- `files` holds `.ts`, `.mts`, `.d.ts` and `.d.mts` sources (compiled and resolved), `.lira` sources (resolved only) and `package.json` files (served to the compiler only in legacy mode, for module format and package lookups). Explicit declaration mode also accepts `.cts`/`.d.cts` and supplies the same metadata to the virtual resolver. Paths must be canonical project-relative POSIX paths in NFC. Paths that differ only by letter case, directory prefixes that differ only by letter case (`A/x.ts` next to `a/y.ts`), or a file that another path needs as a directory, are collisions. Malformed paths, sources, `package.json` text, inputs and options return `status: "refused"` with blocking `issues` and nothing compiled.
- The host is virtual: files, directories and packages exist only in the map. Only the pinned TypeScript 5.9.3 library files already loaded by the analysis platform are added. Nothing is read from disk or the network, and no source is executed.
- `virtual` is exactly `resolveProject({ files, entry })` for the map without `package.json` files.
- `edges` has one entry per top-level import, export-from and `import = require` statement of a TypeScript file. Each entry gives the checker's actual target (`native.status` `resolved` with `file`, `format` and the importer's `mode`, `ambient` or `missing`), the diagnostic codes on the specifier (for example TS2307, TS2834, TS2835, TS5097) and the virtual edge of the same statement. `status` is `verified` (same file), `mismatch` (different files, or only one side resolves), `missing` (neither side resolves) or `unverified` (Lira kept the statement opaque, has no edge for it, or calls it external while the compiler resolves it). `reason` says which case applies.
- `bindings` has one entry per imported or re-exported name. `native.state` is `resolved` (the checker's alias target with every declaration span, or `module` for a namespace), `module-missing`, `export-missing` (the module does not export the name) or `alias-unresolved` (it does, but the alias chain reaches no declaration, for example through an omitted file). `virtual.state` is `linked` (with the proven declaration and its source span, at the origin after forwarding hops), `not-exported`, `edge-unresolved`, `edge-external`, `type-as-value` or an unverified reason (`opaque`, `ambiguous`, `cycle`, `unresolved`, `target-unreadable`). A link is `verified` with `relation` `exact` (same span), `contains` (the virtual declaration, such as a whole `export const` statement, encloses exactly one of the compiler's declarations; several enclosed declarations are `unverified` with `ambiguous-containment`) or `module`. With `exact` or `contains`, `matched` is the one native declaration the relation refers to. `native.declarations` still lists every declaration of the symbol. For an overloaded function, the virtual link and `matched` are the implementation, and the signatures are listed but not claimed equal. `export * as ns from` (and `export type * as ns`) is a binding with `binding: "namespace-reexport"`, `at` the `* as ns` clause and virtual state `namespace-export`: the module's export list has `ns` at that statement, and `module` is the edge's resolved target (D103). It is compared by module. A form the virtual map keeps opaque, such as a string name, is `nativeOnly` with reason `virtual-unsupported`. Any other answer from the compiler is a `mismatch`. When the virtual side proves nothing, the entry is `unverified`. No candidate or span is guessed.
- Names the virtual map does not model at all (an opaque runtime default import, `import x = require`) are listed in `nativeOnly`. Virtual links of TypeScript files that match no native item are listed in `virtualOnly`. Specifiers the compiler cannot resolve are listed in `omissions`. `diagnostics` holds every native diagnostic, apart from the graph. The excerpt, offsets, line and column are present only when the compiler gives a file and a start; otherwise only `file` (or `null`) is kept.
- Agreement here is evidence for one compiler configuration and one map, not a proof about another build. Dynamic `import()`, `import("m")` types, triple-slash references, `paths`, project references and other module systems are not compared.

## Facts (LIRA-87)

The facts target is a JSON object `{ version: 2, operations, types, links, spans }`. Version 1 had no `version` field and no `types`.

- `operations` lists syntactic events in source order, each `{ action, name, at, scope }`: declarations (their kind), `read`, `write`, `call`, `construct`, `return`, `throw`, `branch`, `loop`, `for`, `break`, `continue`, `import`, `export`, `lambda`, `opaque`, since version 2 `forward`, and `await` (D082) after the call it waits for. `at` is an IR path and `scope` the path of the owning callable (`""` at module level). Each lambda is its own scope.
- `forward` marks a call, `new` or `super` argument that is exactly a parameter of the enclosing callable (lambdas also see the parameters they capture) or a `this` path, such as `log(name)` or `save(this.k)`. It follows the argument's own `read` event. A local declared with the same name as a parameter ends forwarding of that name for the rest of the callable, so facts may miss a forward but never invent one.
- A TypeScript access chain (`ts.chain`, LIRA-118/D117) reports its base, then per segment the reads inside an index or the call arguments, then a `read` or `call` named by the chain prefix so far (`o?.a`, `o?.a[i]`). From the first `?.` on, every event of the rest of the chain carries `conditional: true`, because a nullish value skips it, and arguments there are not reported as `forward`. As a `set` target, the last segment is the `write`. Type tests (LIRA-119/D118) report their operand reads followed by a `typeof` event (named by the operand) or an `instanceof` event (named by the whole test); facts never claim which `Symbol.hasInstance` runs.
- `types` maps IR expression paths to their checked type in Lira spelling, for example `string`, `list of number` or `function(number) -> number`. A path is absent when the checker cannot type it (unknown types, opaque code, Python `int`, or a program the checker refuses). Types are derived from this module alone (D053) and are valid for one revision. Python input carries types only where the shared checker can derive them.

## Externals (LIRA-85)

Code often uses names defined somewhere Lira cannot see. Pass `externals: true` with TypeScript input to record every name TypeScript cannot find (TS2304, TS2552) in `ir.module.externals` as `{ kind: "type" | "value", name }`, in order of first use, instead of refusing the unit. Without the option nothing is assumed.

- Lira spells them `external type User` and `external value parse`, right after the module header. The TypeScript output adds no declarations, because the environment provides the names.
- The checker treats externals like imports: their types, members and call results are unknown and never guessed, and they cannot be reassigned. Facts mark `read`, `call` and `construct` events of an external with `external: true`; `types` has no entry for them.
- Python output is refused with one `decl.external` issue per external, because Python cannot know whether an external value is an object or a dict, or how it is imported.

## Read-only consumers

Lira has no plugin API. Separate tools such as Pointer and Recognizer read results from the ESM entries `@mmilad/lira/typescript` and `@mmilad/lira/python` (with their optional dependencies installed), or `@mmilad/lira` for Lira and JSON. The installed package test checks this contract with strict TypeScript (LIRA-71).

- For TS or Python source input, `spans`, issue `start`/`end` and map `source` ranges are half-open UTF-16 offsets into `source` (JavaScript `slice`, not bytes or code points). They are keyed by IR path and valid for one revision only. Parse again after any edit.
- JSON re-import is not source input. Do not assume its offsets refer to the original source text; original source spans need not be present, notably for Python-profile JSON. A refusal still carries its IR `path`, but the original position may be unavailable. Keep the source parse result if you need original ranges.
- An opaque node (`op` or `kind` `"opaque"`) keeps `language`, `syntax` and the exact original `text`; look up its range in `spans[path]` when available. Treat it as unanalyzed code that may do anything. No link points into it, and a link with binding `opaque` refers to a declaration inside such text. Only the same-language writer reprints it. Every other code target is refused with one blocking `unsupported-output` issue per use, carrying `target`, `path`, `keyword` (`<language>.syntax.<syntax>`) and the range when available for TS or Python source input. The other requested files are still returned, while `ok` is false.
- Python analysis is incomplete: `links` is always empty, names are not resolved, annotations are not enforced, Lezer accepts some invalid Python, and facts and descriptions are partial.
- `Issue.keyword` is optional: only issues caused by a keyword carry it (LIRA-73).
- Never execute submitted source or generated output.

## Support matrix

| Input | Generation | Re-import verification | Analysis | Execution checks |
| --- | --- | --- | --- | --- |
| Lira or portable JSON | TS and Python subject to backend limits, Lira, JSON | Canonical Lira reparse, no required TS re-import | Partial binding and type checks, facts and summaries | Trusted test fixtures only |
| TypeScript or TS-profile JSON | TS subset, explicit-type Lira subset, Python for any unit that is valid portable Lira (LIRA-51), JSON | Checked TS re-import. roundTrip also compares bindings and compiler diagnostics | Isolated TS compiler, links, captures, spans, facts and summaries | Trusted test fixtures only |
| Python or Python-profile JSON | Python, JSON, portable subset to TypeScript and Lira | Checked Python re-import | Syntax, spans, keywords, partial facts and summaries | Trusted test fixtures only |

The two entry points use the same target rules. See the [measured limitations](bidirectional.md) and [mapping decisions](planning/target-mapping.md). Descriptions are read-only summaries. Structured Lira is the editable text format.

## Command line

After a local package install, use the lira executable in node_modules/.bin or an npm script. Inside the checkout, substitute `node tools/lira.mjs` for lira.

```sh
lira convert math.lira --target ts
lira compile math.lira --target py
lira convert math.ts --module math --target lira
lira convert math.json --target description
lira convert - --from lira --target json < math.lira
```

Files use UTF-8. Input defaults to the lira, ts or json extension. Stdin requires - and --from. Choose one explicit target. Use --entry only for an authored application with an exported main. Stdout carries only the output. Stderr carries one JSON issues array if any issues arise. Exit status 0 permits nonblocking source diagnostics, 1 indicates a read or conversion failure, and 2 indicates incorrect usage.

The original ts, py, json, ir, facts, describe and dsl commands remain available. The latter two select description and lira. Positional module names still work for TS. The check command retains its JSON report on stdout. Generate several outputs through the library to avoid concatenating files on stdout.

### Native grouped and nested ordinary declarations (LIRA-139)

A native `ts.variable_group` retains `mode` (`let`, `const`, `var`), ordered `declarations`, export modifier and exact `text`. Each declarator has a genuine source span and symbolic binding; the group is not desugared into individual statements. A `ts.nested_function` retains a single ordinary named direct-body declaration with its own `params`, `returns`, `body`, and exact `text`. Captures and recursive/hoisted uses link to genuine compiler-owned declarations. The implicit `arguments` object has no invented declaration span; its unresolved lexical link does not prevent preserving native runtime behavior. Duplicate or merged declarations, block-level functions and unsupported forms keep opaque text.

These v2 shapes are exact-source projections, not independently editable syntax trees. Native output re-imports the entire emitted unit and rejects any mismatch, including changed children or injected text, even through the raw writer. Without the compiler-backed verifier the raw writer refuses these shapes. Lira and Python refuse both rather than lower binding timing or receiver semantics. Shared expression type inference is withheld for units with these native projections; operation facts are schematic, not execution counts, and ambiguous input forwarding is omitted. No runtime guarantee is inferred from a lexical link (for example a TDZ reference still links to its actual declaration).
