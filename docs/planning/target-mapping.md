# Target Mapping — Lira → TypeScript / Python

> Status: working contract for the test-pipeline emitters.
> Change via [revision-protocol.md](revision-protocol.md). Related: [decision-log.md](decision-log.md), [keyword-matrix-v0.md](keyword-matrix-v0.md).

Lira concepts are **portable semantic intents**, not TypeScript or Python keywords.
Emitters choose the closest honest mapping. Silent degradation is not allowed.

## Strength legend

| Strength | Meaning |
|---|---|
| `exact` | Target has a direct equivalent that preserves the intent |
| `compatible` | Target mapping is usable and conventional, with known semantic gaps |
| `unsupported` | Must fail compilation / validation — do not emit a fake equivalent |

Default mode for the pipeline: prefer `exact` / `compatible`. Anything `unsupported` must not be generated quietly.

## Types and type declarations

| Lira | TypeScript | Python | Strength | Notes |
|---|---|---|---|---|
| `string` | `string` | `str` | exact | |
| `number` | `number` | `float` | compatible | Python has `int`/`float`; Lira `number` maps to `float` for now |
| `boolean` | `boolean` | `bool` | exact | |
| `null` | `null` | `None` | compatible | Nullability models differ |
| `T?` | `T \| null` | `T \| None` | compatible | Nullable only — not general unions |
| `-> inferred` | no result annotation | no result annotation | exact | D060: the checker infers one type from agreeing returns; unions and recursion are refused |
| named type (`Note`) | `Note` | `Note` | exact | Same identifier; module/import rules still apply |
| `function(number) -> string` | `((p0: number) => string)` | `Callable[[float], str]` | exact | D071: parameter names in function types carry no meaning |
| `lambda(x: number) -> inferred: e` | `((x: number) => e)` | `(lambda x: e)` | compatible | D071: expression bodies only; captures bind late in both; loop-scoped captures refused |
| `if c then a else b` | `(c ? a : b)` | `(a if c else b)` | exact | D073: condition first, then one branch, in both |
| `assign x += v`, `set o.p -= v` | `x += v;`, `o.p -= v;` (`x++` reads as `x += 1`) | `x += v`, `o.p -= v`; `x = _lira_div(x, v)` for `/=` | exact | D073: statements only; one read and one write of the target in both |
| `template(a, " ", n)` | `` `${a} ${n}` `` | `(a + " " + _lira_str(n))` | exact | D074: numbers and booleans formatted like `String(v)`; other part types refused |
| `"n=" + n` (number or boolean) | `("n=" + n)` | `("n=" + _lira_str(n))` | exact | D074 |
| `record[x: number]` | `{ x: number }` | `dict[str, object]` | compatible | D075: Python annotations do not carry field types; Lira checks them |
| `record(x: 1, y)` | `{ x: 1, y }` | `{"x": 1.0, "y": y}` | exact | D075: field reads and writes become `p["x"]` in Python; equality and truthiness refused |
| `call xs.map(lambda(x) -> inferred: e)` | `xs.map(((x) => e))` | `_lira_map(xs, (lambda x: e))` | exact | D078: also filter, some, every, reduce; one-element callbacks; a list that shrinks during the call raises in Python |
| `s.length`, `call s.slice(a, b)` | `s.length`, `s.slice(a, b)` | `_lira_str_len(s)`, `_lira_str_slice(s, a, b)` | exact | D081: UTF-16 code units; also includes, startsWith, endsWith, split |
| `call s.trim()` | `s.trim()` | `_lira_trim(s)` | exact | D081: TypeScript's whitespace set, not Python's |
| `call s.toLowerCase()` | `s.toLowerCase()` | `_lira_lower(s)` | compatible | D081: same rules; Unicode table versions can differ for new characters |
| `xs.length`, `call xs.join(", ")` | `xs.length`, `xs.join(", ")` | `_lira_len(xs)`, `_lira_join(xs, ", ")` | exact | D081: join on text lists only; includes and slice too |
| `call n.toFixed(2)` | `n.toFixed(2)` | `_lira_to_fixed(n, 2.0)` | exact | D081: exact binary value, halves away from zero |
| `call Math.round(x)` | `Math.round(x)` | `_lira_round(x)` | exact | D081: also min, max, floor, ceil, trunc, abs, Number.isInteger, Number.isFinite; signed zeros kept |
| `define getter g() -> T` / `define setter g(v: T)` | `get g(): T` / `set g(v: T)` | `@property` / `@g.setter` (a setter without a getter starts from `g = property()`) | exact | D088: instance accessors of classes only |
| `define function f[T](x: T) -> T` | `function f<T>(x: T): T` | `T = TypeVar("T")` and `def f(x: T) -> T` | exact | D091: module functions; type arguments inferred at each call; values of T are opaque |
| `try` / `catch e` / `finally` | `try { } catch (e) { } finally { }` | `try:` / `except Exception as e:` / `finally:` | exact | D090: the binding cannot be read; no return, break or continue out of finally; resource limits (recursion depth) still differ |
| `call super.m(x)` | `super.m(x)` | `super().m(x)` | exact | D089: instance methods and accessors of derived classes; not in lambdas or static methods |
| `call (e).m(x)` | `e.m(x)` | `e.m(x)` (standard members via helpers) | exact | D087: receiver evaluated once before the arguments; parenthesized in output only when needed |
| `await call f(x)` | `(await f(x))` | `(await f(x))` | exact | D082: direct calls to async callables inside async callables; un-awaited async calls refused, so nothing runs concurrently |
| `interface` | `interface` | `typing.Protocol` | compatible | Structural in both; Python Protocols are opt-in typing |
| `class` | `class` | `class` | exact | |
| `abstract` class | `abstract class` | `abc.ABC` | compatible | |
| abstract method | `abstract …` | `@abstractmethod` | compatible | Inside `interface`, Python uses Protocol method stubs without ABC |
| `implements X` | `implements X` | base list `(X, …)` | compatible | Python uses inheritance/Protocol subclassing, not a separate keyword |
| `extends X` | `extends X` | base list `(X, …)` | compatible | Single inheritance assumed in early Lira |
| `list[T]` | `T[]` | `list[T]` | exact/compatible | Element types reuse portable type names |
| `map[K, V]` | `Record<K, V>` | `dict[K, V]` | compatible | String keys assumed common in v1 |
| `list(...)` | `[...]` | `[...]` | exact | Element exprs; empty `list()` allowed |
| `map()` | `{}` | `{}` | compatible | Empty only in v1; populate with `set` |
| `a[i]` get/set | `a[i]` | `a[i]` | exact | Index is a full expression |

### Intentionally not in portable core yet

| Concept | Status | Why |
|---|---|---|
| union types (`A \| B`) | unsupported | Targets disagree heavily; use `T?` for nullability only |
| generics beyond `list`/`map` | unsupported | Large design surface |
| nested `map` types | unsupported | Deferred past v1 collections |
| tuples / sets | unsupported | Need dedicated IR first |
| map entry literals `{ k: v }` | unsupported | Use empty `map()` + `set` |
| `any` | deferred | Too easy to launder untyped code |
| TypeScript `type` aliases | unsupported as Lira kind | Use `interface` or named class for now |
| Python `TypedDict` / dataclasses | unsupported as Lira kind | Backend profile territory, not core IR |

## Members, visibility, binding

| Lira | TypeScript | Python | Strength | Notes |
|---|---|---|---|---|
| `public` member | `public` / default | ordinary name | compatible | Python has no true public keyword |
| `private` member | `private` | leading `_name` later, or plain name today | compatible | Current emitter keeps the name; enforcement differs |
| `protected` member | `protected` | conventional `_name` | compatible | Weak in Python |
| `static` method/property | `static` | `@staticmethod` / class attr | compatible | |
| `readonly` property | `readonly` | annotation only / no enforce | compatible | Intent only on Python |
| `variable` | `let` | assignment | compatible | Rebindable binding intent |
| `constant` | `const` | assignment | compatible | Python does not enforce immutability |
| `assign` | `=` on `let` | `=` | compatible | Assign-to-constant should be invalid in Lira even if Python couldn’t enforce it |
| Untyped property without initializer | field annotated `unknown` | annotation only, `name: object` | compatible | D042. No invented value. Reading before assignment is outside the portable contract. |
| `property` default (`= expr`) | field initializer | instance assignment in `__init__`, class attribute for static fields | compatible | D045. Python rejects derived instance defaults and accidental capture of constructor locals. |

## Callables and construction

| Lira | TypeScript | Python | Strength | Notes |
|---|---|---|---|---|
| `function` | `function` | `def` | exact | |
| `method` | method | method | exact | |
| `constructor` | `constructor` | `__init__` | exact | |
| `call super(args)` | `super(args)` | `super().__init__(args)` | exact | D057. First statement of a derived constructor only. An implicit derived constructor forwards its arguments in both targets. |
| `return` | `return` | `return` | exact | |
| `call x.y(a)` | `x.y(a)` | `x.y(a)` | exact | Explicit `call` in Lira source only |
| `construct T(a)` | `new T(a)` | `T(a)` | exact | |
| `set this.x = v` | `this.x = v` | `self.x = v` | exact | `this` → `self` in Python |
| `async` function/method | `async` + `Promise<T>` return | `async def` | exact | TS wraps declared return type in `Promise<>` |
| `+ - * /` | native | native; `/` via `_lira_div` | compatible | D058. Exact division yields an int as in TS. Division by zero and integers beyond 2^53 differ. |
| `== !=` | `=== !==` | `== !=` | compatible | D054. Never coercive. Mixed primitive types and collections are rejected (D053). |
| `< <= > >=` | native | native | compatible | Two numbers or two strings only (D053). String order can differ for characters outside the BMP. |
| `and` / `or` / `not` | `&&` / `\|\|` / `!` | `and` / `or` / `not` | compatible | Collection truthiness differs. |
| `if` / `else` | `if` / `else` | `if` / `else` | compatible | Prefer boolean conditions. |
| `for x in xs` | `for (const x of xs)` | `for x in xs` | exact | Indentation body |
| `while c` | `while (c) { … }` | `while c:` | exact | D063: condition rules as for `if` |
| `break`, `continue` | `break;`, `continue;` | `break`, `continue` | exact | D063: nearest loop only; no labels |
| `throw "msg"` | `throw new Error("msg")` | `raise Exception("msg")` | compatible | String messages only in v1; no `try`/`catch` yet |
| `call print(expr)` | `console.log(expr)` | `print(expr)`, or `print(_lira_str(expr))` unless the argument is known to be a string | exact | D034, D058. Strings, numbers and booleans print identically. |
| `call append(list, item)` | `list.push(item)` | `list.append(item)` | exact | Portable list growth (D035) |

## Modules and exports

| Lira | TypeScript | Python | Strength | Notes |
|---|---|---|---|---|
| `module name` | file/module comment + ESM file | file module | compatible | Lira `module` is the portable unit (D016) |
| `import A from "x"` | `import { A } from "x"` | `from .x import A` when `./` | compatible | Lira `./foo` → Python relative `.foo` |
| `import A as B from "x"` | `import { A as B } from "x"` | `from "x" import A as B` | exact | |
| `import all from "x" as ns` | `import * as ns from "x"` | unsupported | exact / unsupported | D041. No Python namespace package mapping yet. |
| `export` on define | `export` keyword | comment / package export policy | compatible | Meaning: public module API |
| `export Name` op | `export { Name }` | comment listing exports | compatible | |

## Emitter policy

1. Map from this table only — do not invent ad-hoc synonyms per file.
2. If a new Lira construct has no row, add the row (and a decision-log entry) before emitting.
3. Prefer failing the pipeline over emitting misleading code.
4. Strength `compatible` is OK for v0 tests; document the gap in the Notes column.
5. PHP (or a third target) must get its own column before it is added to `tools/emitters.mjs`.
6. Portable feature scripts live under `test/lira_scripts/shared/`. Non-portable demos go under `test/lira_scripts/<target>/` (D031).

## How to extend

When adding a type feature:

1. Name the **Lira semantic intent**
2. Fill TS + Python cells and strength
3. Add parser/IR + `test/lira_scripts/shared/features/...` (or `lira_scripts/<target>/…` if not portable)
4. `npm run generate && npm test`
5. Record the decision in [decision-log.md](decision-log.md)

## Experimental import API (D039)

These rules apply only to the source subset. Each output checks its own capabilities. No new v0 syntax is enabled.

| Intent | TypeScript | Python | DSL |
|---|---|---|---|
| Omitted parameter or return annotation (explicit IR null) | Omit annotation | unsupported | unsupported |
| Explicit void result | void | unsupported in import API | unsupported in import API |
| Script or external module | Preserve detection via declarations, no bootstrap | only checked shared subset | only checked shared subset |
| Ordinary bare call named print or append | Preserve spelling and all arguments with ordinary call marker | unsupported | unsupported |
| Bound reference | Preserve local declaration, spelling and receiver | shared subset only | shared subset only |

### Experimental callable forms (D040)

| Intent | TypeScript | Python | DSL v0 |
|---|---|---|---|
| Getter, zero parameters | get member | unsupported | unsupported |
| Setter, one parameter | set member | unsupported | unsupported |
| Lexical lambda with expression or block body | arrow, preserving body form | unsupported | unsupported |
| Outer binding reference in lambda | lexical capture | unsupported | unsupported |


## Behavior measured by LIRA-16

The [trusted controls](../../test/bidirectional/parity.test.mjs) compare numeric and text results, errors, mutation and independent object instances. The language currently preserves the following native differences. Avoid relying on these behaviors in portable programs.

| Case | TypeScript runtime | Python runtime | Lira today |
|---|---|---|---|
| 1 / 0 | Infinity | ZeroDivisionError | runtime divergence |
| 9007199254740991 + 2 | 9007199254740992 | 9007199254740993 | runtime divergence |
| print(10 / 2), print(true), print(1e16) | 5, true, 10000000000000000 | same | D058 helpers `_lira_div` and `_lira_str` |
| xs[4 / 2] | element | element | D058: exact division yields an int |
| xs[7 / 2] | undefined | IndexError (D066 `_lira_index`) | precondition, both invalid |
| xs[i] with computed negative, fractional or out-of-range i | RangeError from `_lira_at` / `_lira_put` (D084) | IndexError, never wraps (D069) | both fail after the same output |
| s[i] on a string | `_lira_char(s, i)`: one UTF-16 code unit, RangeError outside the string | `_lira_char(s, i)`: the same code unit, IndexError outside | exact (D084) |
| Two lists compared with == | identity | contents | rejected: comparison-type-mismatch (D053) |
| List or map used as a condition | always true | false when empty | rejected: condition-type-mismatch (D053) |
| "a" + 1 | "a1" | TypeError | rejected: operand-type-mismatch (D053) |
| Literal negative index xs[-1] | undefined | last element | rejected: invalid-index (D053) |
| Call to an async function | runs | coroutine never runs | rejected: unsupported-async-call (D053) |
| print of null, a list or an object | JS formatting | Python formatting | rejected: unsupported-print (D053) |
| Read an uninitialized instance field | undefined | missing attribute | rejected: uninitialized-field, unassigned-read, untyped-field-read (D061) |
| Read a local or module variable before it has a value | undefined | None or TypeError | rejected: unassigned-read, missing-initializer (D061) |
| Constructor calls a method before its typed fields are assigned | method sees undefined | AttributeError | rejected: unassigned-read (D061) |
| Negative remainder, such as -5 % 3 | — | — | % rejected on both targets |

Use numbers within the safe range and nonzero divisors and keep indexes integral and in range. The validator does not prove those preconditions.

### Lexical scopes (D046)

TypeScript can retain shadowed branch and loop bindings using block scope. Python function locals can overwrite or hide the surrounding binding. Reject that output and writes to module bindings from inside functions until the backend can preserve their meaning. Ordinary local assignment and mutation of a referenced collection are distinct from rebinding a module variable.
