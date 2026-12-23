# Lira IR exchange (versions 1 and 2)

Use the versioned format to exchange validated program structure. A minimal document is shown below.

```json
{
  "version": 1,
  "ir": {
    "module": { "op": "module", "name": "example", "id": "mod_example" },
    "body": []
  }
}
```

The envelope accepts the integer version 1 or 2 and exactly one ir object. Version 2 adds opaque nodes (D059) and fixes `==` and `!=` as strict equality (D054, D064). It is written for Python profiles and for IR containing opaque nodes or equality. Every other document is still written as version 1, so existing readers keep working. A version 1 document that contains an opaque node is refused. In a version 1 document `==` and `!=` meant loose TypeScript equality: a portable version 1 document is accepted only where both operand types are known, because then nothing can coerce and loose equals strict; otherwise it is refused with `legacy-equality`. A version 1 TypeScript-profile document with equality is always refused; re-import its TypeScript source. Unwrapped IR has no version and is read with current semantics, because the playground and the CLI ir command produce it; a document saved with serializeIR always carries a version. The version describes the exchange format independently of the keyword grammar or npm package. New readers must reject unknown versions explicitly. A change to field meaning requires a new version and a migration test. An older reader must refuse any unsupported semantic field.

## Payload

- The module has an identifier and op module. The ordered body holds declarations, imports and exports. A definition has op define, kind, name and modifiers. Source order, expression trees, names and modifiers matter. Statement blocks are ordered arrays. Types use named strings or nested descriptors such as list with element. See the [keyword grammar](planning/keyword-dsl-v0.md) and [fixture documents](../test/lira_dsl).
- Portable Lira has no module.sourceKind. Missing callable result types use the legacy void default. Validation prints and reparses the IR, requiring structural equality except for derived string IDs on module, declaration and statement nodes. IDs can repeat across scopes. Use a node path within one revision.
- TypeScript requires module.sourceKind set to script or module. Keep null annotations (omitted) distinct from explicit void. This profile also supports accessors, lexical arrows and ordinary-call markers. The checked TS printer and reimport must preserve every field. Name resolution rebuilds symbol links and capture facts. Changing or removing the marker changes the requested profile. It does not convert an imported program.
- Python uses version 2 and `module.sourceKind` set to `python`. The string array `module.gaps` holds whitespace before each top-level item and after the last item. When inserting an item, insert a corresponding separator. Python-only annotations use `py.int`, `py.self` or opaque types. Native opaque statements and expressions use `language: "py"`. Submission through the Python entry requires the rendered program to reparse to exactly the submitted IR, including opaque text and gaps. Python imports and comments stay opaque. Inside a modeled Python suite, an own-line comment is the statement `{ "op": "opaque", "language": "py", "syntax": "Comment", "text": "# ..." }` and must be followed by a statement of the same suite; a comment after code is part of that statement's opaque text (D094). Python units have no compiler links.
- TypeScript opaque nodes (version 2) keep a construct the reader recognizes but does not model: `{ "kind": "opaque" }` for a type, parameter or expression and `{ "op": "opaque" }` for a statement, member or module item, each with `language` ("ts"), `syntax` (the reader's syntax kind, refined by the operator for binary, unary and optional-chain forms, for example `BinaryExpression.QuestionQuestionToken`) and `text` (the exact source text). The TypeScript writer prints the text verbatim (an opaque expression in parentheses), and the reimport must reproduce the same syntax and text, so forged or modelable text is refused. Every other target is refused with keyword `ts.syntax.<syntax>`. Names declared inside opaque text are linked with binding `opaque`; references inside opaque text are not linked.
- TypeScript-only type kinds (D105, version 2, like the opaque types they replace) are `{ "kind": "ts.any" }`, `{ "kind": "ts.unknown" }`, `{ "kind": "ts.generic", "name", "args" }` (`Name<A, B>`; `Record<K, V>` stays `map`), `{ "kind": "ts.union", "types" }` (any union other than `T | null`, members in source order), `{ "kind": "ts.readonly", "element" }` (`readonly T[]`) and, below these kinds only, `{ "kind": "ts.paren", "type" }` for explicit parentheses. Everything below a TypeScript-only kind reprints exactly as written; a part the writer would respell (a function type, a list or nullable type with an opaque part) stays opaque there. Every other target is refused with `ts.type.<kind>`. An omitted annotation stays `null`, and an untyped field is still `name: unknown` without a type (D042).
- TypeScript key types (D110, version 2): `{ "kind": "ts.keyof", "type" }` is `keyof T` and `{ "kind": "ts.indexed", "object", "index" }` is `T[K]`. Their operands are read exactly, like the parts of the other TypeScript-only kinds, so `keyof (A | B)` keeps its `ts.paren` group and `keyof A | keyof B` is a union of two keyof types. Every other target is refused with `ts.type.keyof` or `ts.type.indexed`. Mapped, conditional, query, tuple, literal and other operator types stay opaque.
- TypeScript generic classes (D113, version 2): a class `define` may have `typeParams` and `typeBounds`, as functions do. A heritage clause with type arguments, type parameter modifiers and generic interfaces keep the declaration opaque. A constructor with parameter properties follows D115 below, in generic and non-generic classes alike, with no lowered fields or writes. Every other target is refused with `ts.type_parameter`.
- TypeScript parameter properties (D115, refining D114, version 2): in the `params` of a class constructor implementation, `{ "kind": "ts.parameter_property", "name", "type", "modifiers", "optional"?: true, "default"? }` is a parameter property as written. `modifiers` lists the modifiers in source order: `["public"]`, `["protected"]`, `["private"]`, `["readonly"]` or one of those three followed by `"readonly"`. `optional` and `default` are not both present, and there is no `rest`. The TypeScript writer prints it in the constructor signature (`private readonly x: T = value`) and nowhere else; a misplaced or malformed one (another modifier, order or spelling, a method, function, lambda, signature or bodyless constructor) is refused, never printed as a different program. It declares the real parameter only: reads of `x` link to it, its span is the whole declaration (modifiers included), and there is no field member, write, receiver link or fact for it; `this.x` elsewhere stays an unproven member read. Every other target is refused with `ts.param.property` (and `ts.param.optional`, `ts.param.default`) before any writer runs. Version 1 refuses it. The whole constructor stays an opaque member (`ts.syntax.Constructor`, D114) when it has a decorated, destructured, rest or `this` parameter property, another modifier or order (`override`, `readonly public`, a repeated modifier), a default that reads `this` or `super` (also in a nested function), no body (an overload signature), or any opaque type, default or body part. The former D085 lowering is gone: saved documents with the explicit form (fields plus `this.x = x`) are ordinary version 1 classes, keep loading and printing as before, and are never read back as parameter properties.
- TypeScript result predicates (D112, version 2): as the `returns` of a function, method, arrow function or `ts.signature`, `{ "kind": "ts.predicate", "parameter": "x", "asserts"?: true, "type"? }` is `x is T`, `asserts x` or `asserts x is T`. `{ "kind": "ts.predicate", "receiver": true, ... }` is `this is T` or `asserts this is T`. The subject is a unique plain parameter of the same callable, or `this` in a non-static class or interface method. Any other predicate stays opaque, and so does a whole function type whose result is a predicate. The operand is read exactly. `type` may be omitted only with `asserts`, and a document with a malformed predicate is refused. A predicate has no links or facts. Every other target is refused with `ts.type.predicate` (and `ts.type.asserts`).
- TypeScript function signatures (D111, version 2): a top-level function declaration without a body (an overload or a `declare function`) is `{ "op": "ts.signature", "name", "modifiers", "params", "returns", "typeParams"?, "typeBounds"? }`, with `export` and `declare` modifiers only, in that order (`declare export` stays opaque). Its types are read exactly, so a function type keeps its text. It is not executable: it declares no binding, has no facts and is never merged with the implementation. A read of the name binds to the implementation (the declaration with a body), or to `"signature"` when the compiler's symbol does not have exactly one body, in any declaration order. Every other target is refused with `ts.signature` (and `ts.declare`). `default`, `async`, generator, parameter-initializer and modified-type-parameter signatures stay opaque.
- TypeScript callable signatures (D106, version 2): `{ "kind": "ts.undefined" }` is an explicit `undefined` annotation, distinct from `"null"`, `"void"` and an omitted annotation. An identifier parameter may carry `"rest": true` (`...xs`), `"optional": true` (`x?`) or `"default"` (an expression, `x = value`). A lambda and a method may carry `typeParams` (plain names, as for functions under D091). Every other target is refused with `ts.param.rest`, `ts.param.optional`, `ts.param.default` or `ts.type_parameter`; a module function's type parameters stay `decl.type_parameter`. Destructuring, `this`, parameter modifiers outside a constructor's parameter properties (D115), invalid combinations and modified type parameters stay opaque.
- TypeScript type parameter bounds (D107, version 2): when any type parameter of a function, lambda or method has a constraint or a default, `typeBounds` holds one `{ "constraint"?, "default"? }` per entry of `typeParams`, in declaration order (`{}` for a plain one). Bound types are read exactly, like the parts of TypeScript-only kinds, and each bound has the source range of its whole declaration (`K extends keyof T`). Bounds add no reads, links or inferred types. Every other target is refused with `ts.type_parameter.constraint` or `ts.type_parameter.default`. Type parameter modifiers (`const`, `in`, `out`), generic classes and overload declarations stay opaque.
- TypeScript C-style loops (D108, version 2): `{ "op": "ts.for", "init", "condition", "update", "body" }`. `init` is `[]` (missing), let or const declarators as `define` nodes of kind `variable` or `constant` (all of one kind, each with optional `type` and `init`), or steps. `condition` is an expression or `null`, and `update` is `[]` or steps. A step is an `assign`, `set` (property target), `call` or `update`. An update written `++` or `--` has `form: "prefix"` or `"postfix"` there. Reads in the loop bind to its declarators, which TypeScript binds anew for each iteration. Every other target is refused with `ts.for`. `var`, destructuring, labeled loops, parenthesized clause values and other steps keep the whole loop opaque.
- No profile stores diagnostics, locations or compiler objects in the payload. Opaque nodes and Python whitespace gaps retain source slices. Keep the original text separately for exact reproduction. When loading TS JSON, regenerated source coordinates refer to the reconstructed TypeScript. Whitespace, comments and original source positions cannot be recovered.

## Migration

Run the following on an existing unversioned document. Inspect errors before replacing a stored file.

```sh
node tools/lira.mjs json test/lira_dsl/notes_app/main.json > main.v1.json
node tools/lira.mjs ts main.v1.json
```

The API equivalent is importJSON(text) followed by serializeIR(unit.ir) on success. Its code field contains a complete versioned JSON string on success or null on failure. The CLI ir command and playground preview continue to produce unwrapped IR. Both input forms use the same validation. The [migration tests](../test/bidirectional/version.test.mjs) cover the portable golden set and all supported corpus rows.

## Diagnostic contract

Consumers should read issues on import and emission results. The legacy errors array and raw compiler diagnostics remain available. A blocking issue prevents generation on that path. Compiler semantic diagnostics on incomplete source remain visible with blocking false. Generation on another target can still be refused.

| Field | Meaning |
| --- | --- |
| code, message | Stable string identifier and English explanation |
| severity, blocking | Error severity and whether this operation must stop |
| origin | lira, json, typescript or emitter |
| target | Requested output when applicable |
| path | JSON Pointer into the IR when available |
| start, end | Zero-based UTF-16 offsets with an exclusive end when known |
| line, column | One-based UTF-16 location when known |
| tsCode | Original numeric compiler diagnostic when available |

Do not infer missing offsets from error text. A diagnostic from generated TypeScript can only locate text in that generated source. Never apply those offsets to the JSON document.

### Reading issues

The API keeps the exact input on source for Lira and TypeScript, and on jsonSource for JSON. A successful TypeScript JSON import also has source containing reconstructed code. Direct emission from IR has no original source ranges. A path can identify the offending node even when a text range is unavailable.

| Code | Interpretation |
| --- | --- |
| invalid-lira | Syntax or structural error. Inspect rules for parser decisions. |
| unresolved-name, uninitialized-name, duplicate-name | Lexical binding error |
| unresolved-type, unresolved-member, inaccessible-member, reserved-name | Unknown type or member, access level, or a name reserved by a target (D053) |
| argument-count-mismatch, argument-type-mismatch, missing-return, missing-implementation, abstract-instantiation, invalid-construct, invalid-call, invalid-inheritance | Provable strict TypeScript failure in authored Lira (D053) |
| nullable-access, operand-type-mismatch, comparison-type-mismatch, condition-type-mismatch, index-type-mismatch, invalid-index, throw-type-mismatch, unknown-element-type | Operand or value whose TS and Python meaning differs or cannot compile (D053) |
| unsupported-iteration, unsupported-async-call, invalid-await, unsupported-print, unsupported-member-value, missing-super-call, invalid-super-call | Construct with no portable mapping yet (D053) |
| immutable-binding, assignment-type-mismatch, return-type-mismatch | Invalid write or incompatible known value |
| unsupported-generic, uninferable-type-argument | A type parameter outside a module function or not taken from a parameter, a generic function used as a value, or a call whose type arguments cannot be inferred (D091) |
| invalid-try, unsupported-catch-binding, unsupported-finally-exit | A try outside a callable body, a read of a catch binding, or a return, break or continue leaving a finally block (D090) |
| invalid-accessor, unsupported-accessor | Accessor whose signature or pair is invalid, or one Python cannot express (static, abstract, interface) (D088) |
| invalid-json, invalid-json-ir, unsupported-ir-version, legacy-equality | JSON syntax, invalid payload or incompatible exchange version |
| ts-syntax, unsupported-typescript | Source cannot be imported (syntax errors, or source directives that cannot be kept in place, D096). See tsCode or kind and original range. |
| ts-diagnostic | A pre-existing compiler diagnostic. Analysis can continue. |
| unsupported-output | This target cannot preserve the requested input. No partial code is returned. When the cause is a keyword the target's writer lacks, `keyword` names it and there is one issue per use (D056). |
| structure-changed, diagnostics-changed | A round trip failed its verification step. |

The CLI emits a single array of issues on stderr for conversions with diagnostics. The check command includes issues in its JSON report. Consumers that used the earlier unstructured CLI error output should switch to code and blocking. The playground separates blocking input issues, source diagnostics and per-target output issues. Generate selects the input range when known.

The parser can locate a token, a return expression or the entire offending statement depending on the check. JSON validation reports a path when supplied by the semantic pass. It does not derive JSON offsets from generated code or depend on engine-specific JSON error strings.
