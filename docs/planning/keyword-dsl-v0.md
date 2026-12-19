# Keyword → DSL v0

> Status: frozen for the keyword→DSL experiment. Change via [revision-protocol.md](revision-protocol.md).
>
> Centerpiece: how keywords compose into textual Lira and normalize to canonical IR.

Related: [keyword-matrix-v0.md](keyword-matrix-v0.md), [decision-log.md](decision-log.md), [parser-and-scope.md](parser-and-scope.md), [target-mapping.md](target-mapping.md)

## Mental model

```text
[operation] [modifiers...] [kind] [name] [relations...]
```

Roles:

| Role | Examples | IR fate |
|---|---|---|
| operation | `define`, `import`, `export` | node kind / operation field |
| modifier | `export`, `abstract`, `static`, `async`, visibility, `readonly` | unordered flags |
| kind | `class`, `function`, `method`, `property`, `variable`, `constant` | declaration kind |
| relation | `extends`, `implements`, `from`, `as` | structured fields bound to subjects |

## Universal composition rules

1. Keep `define` for declarations (D002).
2. Modifier order before the kind may vary; IR normalizes flags (D003).
3. Kind must appear before a keyword-shaped identifier (D004).
4. Indentation owns children (D005).
5. Reject matrix-invalid combinations; do not invent synonyms.

Canonical modifier flag object (alphabetical keys in docs/examples):

```json
{
  "abstract": false,
  "async": false,
  "export": false,
  "private": false,
  "protected": false,
  "public": false,
  "readonly": false,
  "static": false
}
```

Examples below omit `false` flags for brevity.

---

## Module header

### DSL

```lira
module hello
```

### Rules

- One module header per file in v0.
- No modifiers on `module`.
- Children are indented under later declarations, not under `module` itself; `module` names the file/unit.

### IR

```json
{
  "id": "mod_hello",
  "op": "module",
  "name": "hello"
}
```

---

## Declarations with `define`

### Class

DSL:

```lira
define class User

define export class User

define export abstract class Repository

define abstract export class Repository
```

The last two are equivalent.

IR (normalized for `define export abstract class Repository`):

```json
{
  "id": "decl_Repository",
  "op": "define",
  "kind": "class",
  "name": "Repository",
  "modifiers": {
    "abstract": true,
    "export": true
  },
  "extends": null,
  "implements": [],
  "members": []
}
```

Relations:

```lira
define class Admin extends User

define class Service implements Persistable

define class Admin extends User implements Auditable, Persistable
```

IR excerpt:

```json
{
  "kind": "class",
  "name": "Admin",
  "extends": "User",
  "implements": ["Auditable", "Persistable"]
}
```

Illegal:

```lira
define async class User
define static class User
define private class User
```

### Function (module scope)

DSL:

```lira
define function greet

define export function greet

define export async function load
```

IR:

```json
{
  "id": "decl_greet",
  "op": "define",
  "kind": "function",
  "name": "greet",
  "modifiers": {
    "export": true
  },
  "params": [],
  "body": []
}
```

Illegal:

```lira
define method greet
define private function greet
define abstract function greet
```

### Method (class scope)

DSL:

```lira
define export abstract class Repository
  define abstract method save

  define private method normalize

  define static async method create
```

IR member excerpt:

```json
{
  "id": "decl_save",
  "op": "define",
  "kind": "method",
  "name": "save",
  "modifiers": {
    "abstract": true
  },
  "params": [],
  "body": null
}
```

Rules:

- `define method` only inside a class (D009).
- `abstract method` only inside `abstract class`; `body` must be `null`.
- `export` on methods is invalid.

### Property

DSL:

```lira
define class User
  define property name

  define private readonly property id

  define static property count
```

IR:

```json
{
  "id": "decl_id",
  "op": "define",
  "kind": "property",
  "name": "id",
  "modifiers": {
    "private": true,
    "readonly": true
  }
}
```

### Variable / constant

DSL:

```lira
define variable count

define export constant MAX

define class Counter
  define readonly variable total
```

IR:

```json
{
  "id": "decl_MAX",
  "op": "define",
  "kind": "constant",
  "name": "MAX",
  "modifiers": {
    "export": true
  }
}
```

Illegal:

```lira
define readonly constant MAX
define abstract variable x
define private variable x
```

(`private variable` at module scope is invalid; member fields should use `property` in v0.)

---

## Keyword-shaped identifiers

Allowed because kind appears before the name:

```lira
define class export

define method export
```

(Second form only inside a class.)

Ambiguous / illegal without kind-before-name resolution:

```lira
define export method
```

This is incomplete: `export` is a modifier and the method name is missing. Not a method named `export`.

---

## Imports

### Named and aliases

```lira
import User from "./models"

import User as U from "./models"

import a, b, c as x from "pkg"

import a as x, b as y from "pkg"
```

Normalized IR for mixed aliases:

```json
{
  "id": "imp_1",
  "op": "import",
  "source": "pkg",
  "style": "named",
  "items": [
    { "name": "a", "alias": null },
    { "name": "b", "alias": null },
    { "name": "c", "alias": "x" }
  ]
}
```

### Namespace

```lira
import all from "pkg" as utils
```

```json
{
  "id": "imp_2",
  "op": "import",
  "source": "pkg",
  "style": "namespace",
  "alias": "utils"
}
```

### Deferred

```lira
import default from "pkg" as x
export a from "pkg"
```

---

## Export operation vs export modifier

Two related forms:

1. **Modifier** on define: `define export class User`
2. **operation** listing locals: `export User`

Export operation IR:

```json
{
  "id": "exp_1",
  "op": "export",
  "items": [
    { "name": "User", "alias": null }
  ]
}
```

`export User as U` is allowed; alias binds to preceding item only.

---

## Scope tree examples

Sibling declarations:

```lira
define class User
define function greet
```

```text
module
├─ class User
└─ function greet
```

Owned method:

```lira
define class User
  define method getName
```

```text
module
└─ class User
   └─ method getName
```

Illegal ownership guess: never treat an unindented `define method` as inside the previous class.

---

## Normalization checklist

When converting DSL → IR:

1. Parse operation.
2. Collect modifiers until kind.
3. Read kind, then name.
4. Parse relations (`extends` / `implements` / `from` / `as`) with fixed binding rules.
5. Attach indented children.
6. Validate against [keyword-matrix-v0.md](keyword-matrix-v0.md).
7. Emit IR with unordered modifier flags and stable `id`s.

---

## Executable surface (F1–F15)

### Signatures + return

Reject definite mismatches at the return expression (D043). The check covers known primitive types, including parameters and local bindings. A nullable result accepts null. Omitted Lira results retain the void default. Missing returns on some path are reported as `missing-return`; results of imported calls stay unknown.

```lira
define export function greet(name: string) -> string
  return name
```

`-> inferred` (D060) asks the checker for the result type, like an omitted TypeScript annotation. All returns must agree on one type; `null` alongside a type `T` gives `T?`. No returns gives void. The checker refuses mixed types, a mix of value and bare returns, a value result that can fall off the end, an empty collection literal, and a result that depends on itself (recursion), each with `uninferable-result`. Abstract and interface methods and constructors cannot use it. IR: `returns: null`. TypeScript and Python output omit the annotation.

```lira
define function area(w: number, h: number) -> inferred
  return w * h
```

### Bindings

```lira
define constant label = "hi"
define variable count = 1
assign count = 2
```

### Expressions

Literals, refs, member chains (`note.title`). Also `construct Type(args)` and call-shaped expressions.

### Call / construct

```lira
define variable user = construct User("Ada")
call user.greet(other.name)
```

### Property types

```lira
define public property name: string
define public property name: string = "anon"
```

Omit the type when unknown; emitters must not invent `unknown`/`any`.

### Constructor + set

```lira
define constructor(name: string)
  set this.name = name
```

### Interface

```lira
define export interface Greeter
  define method greet(name: string) -> string
```

### Operators + if

```lira
define variable sum = a + b * 2
if sum >= 10 and not false
  return sum
else
  return a - b
```

Precedence: `* /` → `+ -` → comparisons → `and` → `or`. Unary: `not`, `-`.

### Collections (F12)

Types use `list` / `map` keywords (not `T[]`):

```lira
define variable titles: list[string] = list("a", "b")
define variable byId: map[string, Note] = map()
set titles[0] = "x"
set byId["1"] = note
define variable first = titles[0]
```

- `list(...)` elements are full expressions; `map()` is empty-only in v1.
- Index get is an expression `{ kind: "index", target, index }`.
- `set` LHS may end in an index (`name[i]`, `a.b[i]`).
- Member names may reuse expression keywords (`this.store.list()`).

### Lambdas and function types (D071, LIRA-27)

```lira
define constant area = lambda(w: number, h: number) -> inferred: w * h
define function apply(g: function(number) -> number, v: number) -> number
  return call g(v)
call print(call apply(lambda(x: number) -> number: x + 1, 4))
```

- `lambda(params) -> result: expression`. Parameters need types; the result may be `inferred`. The body is one expression and extends as far as possible, so the printer always wraps a lambda in parentheses.
- `function(T, U) -> R` is a function type. A trailing `?` belongs to the result type.
- A value of function type is called with `call name(...)`. Function-typed properties cannot be called yet.
- A lambda may read names around it, including `this`, but not a name declared inside an enclosing loop (`unsupported-capture`).

### Conditional expressions and updates (D073, LIRA-83)

```lira
return if x < 0 then "negative" else if x == 0 then "zero" else "positive"
assign total += 5
set this.count -= 1
```

- `if c then a else b` evaluates `c`, then exactly one branch. The condition follows the rules of an `if` statement (no numbers or collections). Both branches need the same type; `null` in one branch makes the result nullable. The else branch extends as far as possible, so the printer always wraps the expression in parentheses. `then` is only a keyword inside this form.
- `assign name op= value` and `set a.b op= value` update a variable or property with `+`, `-`, `*` or `/`. The update is checked like `name = name op value`: the target is read first (so it must be assigned), then the value. Indexes cannot be updated yet. `/=` on a nested property (`this.a.b /= 2`) is refused because Python would read the receiver twice.

### Templates and text conversion (D074, LIRA-83)

```lira
return template(this.first, " ", this.last)
return n + " files"
```

- `template(parts...)` joins its parts into one string. String parts are kept as they are; number and boolean parts are formatted as TypeScript's `String(v)` does (`1` not `1.0`, `1e+21`, `NaN`, `true`). Other part types, including nullable ones, are refused (`template-part-type`). Text parts are never empty or adjacent (`template-form`), so the TypeScript template reads back the same.
- `+` with a string on one side and a number or boolean on the other gives a string with the same formatting. Mixed `+` with any other type is refused.

### Records (D075, LIRA-84)

```lira
define function newPoint(x: number, y: number) -> record[x: number, y: number]
  return record(x, y)
define function toPublic(row: Account) -> inferred
  return record(id: row.id, handle: row.username)
set p.x += 10
```

- `record(name: value, ...)` builds a record with at least one field; a bare name is a shorthand field (`record(x, y)` means `record(x: x, y: y)`). `record[name: type, ...]` is its type.
- Records are structural: two record types match when they have exactly the same field names and each field type matches both ways. A record never matches a class or interface, and extra or missing fields are refused.
- Fields are read and written with `p.x`, also inside member paths (`order.owner.name`). Calling a function stored in a field is refused; read it into a local first.
- Records are compared by identity in TypeScript and by contents in Python, so `==` and `!=` on records are refused, as is a record used as a condition. Map keys must be strings or numbers.
- Field names are never empty, duplicated or `__proto__`.
- `define [export] type User = record[firstName: string, lastName: string]` names a record type at module level (TypeScript `type User = { ... }`, Python `User = dict[str, object]`). The name stands for its record type everywhere, so matching stays structural. Only record types can be named, and a named type cannot contain itself.

### Externals (D076, LIRA-85)

```lira
module input
external type User
external value parse
define function fullName(user: User) -> string
  return user.firstName + call parse(user.lastName)
```

- `external type Name` and `external value name` declare names the environment provides. They follow the module header at top level, once per name. Their types, members and results stay unknown; externals cannot be reassigned. Python output is refused (`decl.external`).

### List callbacks (D078, LIRA-86)

```lira
return call people.map(lambda(p) -> inferred: p.name)
return call items.reduce(lambda(sum, item) -> inferred: sum + item.price, 0)
```

- `map`, `filter`, `some`, `every` and `reduce(callback, start)` on a list. The callback takes exactly one element (`reduce`: the running value and one element), because TypeScript also passes the position and the list to any extra parameters.
- A lambda passed directly may leave its parameter types out (`lambda(p)`); they come from the list's element type (and the start value for `reduce`). Anywhere else a lambda parameter needs a type.
- `filter`, `some` and `every` callbacks must return a boolean. `map` needs a value; `reduce` must return the start value's type.
- The callbacks see the elements present when the call starts. If a callback shrinks the list, Python raises an error where TypeScript would skip the missing positions.
- `find` is not supported yet: TypeScript returns undefined when nothing matches.

### Standard members (D081, LIRA-86)

```lira
define constant empty = items.length == 0
define constant key = call raw.trim()
define constant label = call price.toFixed(2)
define constant pages = call Math.ceil(total / size)
```

- Strings: `length`, `trim()`, `toLowerCase()`, `toUpperCase()`, `includes(s)`, `startsWith(s)`, `endsWith(s)`, `split(s)`, `slice(start)`, `slice(start, end)`. Lengths and positions count UTF-16 code units, as in TypeScript.
- Lists: `length`, `join(s)` on a list of text, `includes(v)` on a list of strings, numbers or booleans, `slice(start)`, `slice(start, end)`.
- Numbers: `toFixed(digits)`. Functions: `Math.min`, `Math.max`, `Math.floor`, `Math.ceil`, `Math.round`, `Math.trunc`, `Math.abs`, `Number.isInteger`, `Number.isFinite`, unless the program declares its own `Math` or `Number`.
- The receiver is a name, a member path, a chained call or a parenthesized expression (D087). `length` cannot be assigned.

### Accessors (D088, LIRA-26)

```lira
define class Temperature
  define private property celsius: number = 0
  define getter fahrenheit() -> number
    return this.celsius * 9 / 5 + 32
  define setter fahrenheit(f: number)
    set this.celsius = (f - 32) * 5 / 9
```

- `define getter name() -> T` (or `-> inferred`) and `define setter name(v: T)` declare an accessor of a class. A getter and a setter may share a name; they need the same type and access level.
- Reading `obj.name` runs the getter, `set obj.name = v` runs the setter. Writing a getter-only accessor (`immutable-binding`), reading a setter-only one (`unresolved-member`) and calling an accessor (`invalid-call`) are refused.
- Accessors are instance members of classes: static, abstract and interface accessors are refused (`unsupported-accessor`). A subclass keeps the kind of an inherited member: an accessor cannot replace a field or method, or the reverse (`invalid-inheritance`).
- Like methods, accessors on `this` cannot run in a field initializer or in the constructor before every field is ready (D061, D086).

### Generic functions (D091, LIRA-33)

```lira
define function first[T](items: list[T]) -> T
  return items[0]
define function twice[T](x: T, f: function(T) -> T) -> T
  return call f(call f(x))
```

- `define function name[T, U](...)` declares type parameters of a module function. Each must appear in a parameter type; every call infers them from its argument types (no explicit type arguments). Conflicting inferences (`T` both number and string) and uninferable ones are refused.
- Inside the function a value of type `T` is opaque: it can be stored, passed, returned and put in lists, maps and records, and compared with `null`. Members, indexing, operators, `==` between two values, conditions, printing and templates are refused, because the targets differ for some types `T` can stand for.
- A generic function can only be called, not used as a value. Methods, classes and constraints (`T extends ...`) are not generic yet.
- Python declares each name once at module level: `T = TypeVar("T")`. A type parameter therefore cannot share a name with a module declaration.

### try, catch and finally (D090, LIRA-32)

```lira
define async function deliver(m: Mail)
  try
    await call send(m)
  catch
    await call queue(m)
  finally
    call print("done")
```

- `try` needs a `catch`, a `finally` or both, at the same indent. Only inside callable bodies.
- `catch` runs when any statement of the try body fails: a `throw`, a failed position check or a failure inside a call. `catch name` binds the error, but reading it is refused for now (`unsupported-catch-binding`), because TypeScript and Python describe errors differently.
- `finally` runs after the body and the handler in every case. `return`, and `break` or `continue` that leave the finally block, are refused there (`unsupported-finally-exit`).
- The checker assumes the try body may stop before any of its statements: catch and finally only rely on what held before the try, and a variable is assigned after the try only if both the body and the handler assign it (or the finally does).

### Base method calls (D089)

```lira
define class Square extends Shape
  define method describe(prefix: string) -> string
    return call super.describe(prefix) + "!"
```

- `call super.name(...)` runs the base class implementation of an instance method on `this`. Only in an instance method or accessor of a derived class, not in a constructor (use `call super(...)` there), a static method or a lambda.
- The base method must exist, have a body and be accessible. `super.x` is never a value (`invalid-super-call`).

### Chained calls (D087, LIRA-29)

```lira
define constant slug = call title.trim().toLowerCase()
define constant n = call c.next().next().value()
define constant fixed = call (price * 1.2).toFixed(2)
define constant parts = call (call read(path)).split(",")
```

- A method call can follow another call: `call a.f().g()`. Any other computed receiver goes in parentheses: `call (expr).m(...)`.
- The receiver is evaluated once, before the arguments. Standard members (D081), list callbacks (D078) and class methods resolve on its type; a nullable receiver is refused (`nullable-access`).
- A chained call cannot be a statement yet; store its result in a constant.
- IR: `{ kind: "invoke", receiver, name, args }`.

### await (D082, LIRA-31)

```lira
define async function checkout(cart: Cart) -> Receipt
  define constant hold = await call reserve(cart)
  await call notify(hold)
  return await call pay(hold)
```

- `await call f(...)` waits for one direct call, as an expression or a statement. Only in the body of an async function or method, not in a lambda.
- The callee must be async: awaiting a known plain function or a builtin is refused (`invalid-await`). Calling an async function without await is refused too (`unsupported-async-call`), because Python would not run it.

### for-in (F13)

```lira
for item in items
  call use(item)
```

Only inside callable / nested block bodies. IR: `{ op: "for", name, iterable, body }`.

### Nullable + throw (F14–F15)

```lira
define method get(id: string) -> Note?
define variable found: Note? = null
if found == null
  throw "missing note"
return found
```

- Trailing `?` → `{ kind: "nullable", inner }`. Allows `Note?`, `list[Note]?`, `list[Note?]`.
- `throw message` raises an error whose message is any expression of type `string` (LIRA-32); unknown or other types are refused (`throw-type-mismatch`). TypeScript writes `throw new Error(message)` and reads `Error(message)` the same way; Python raises `Exception(message)`. IR: `{ op: "throw", value }`. Same body scope as `return` / `if` / `for`.
- Not general unions; not `try` / `catch`.

### while (D063)

`while condition` repeats its indented body while the condition holds. The condition follows the same rules as `if` (no collections). The body may not run, so assignments inside it do not count as definite afterwards. `break` leaves the nearest `for` or `while` loop and `continue` starts its next iteration; both are refused outside a loop body.

```lira
define function countdown(n: number) -> string
  define variable out: string = ""
  while n > 0
    assign out = out + "x"
    assign n = n - 1
  return out
```

### Definite assignment (D061)

A local `define variable x: T` without a value must be assigned on every path before it is read. A typed field without a value must be assigned by the class's own constructor on every path, and the constructor may not call methods on `this` before that. Module variables need a value. An empty `list()` or `map()` needs an explicit type when it initializes an untyped declaration.

## Intentionally still out of scope

- default import/export
- nested classes
- escaped identifiers
- brace/`end` blocks as alternative to indentation
- `while` / `break` / `continue` / `match` / `else if` sugar
- `try` / `catch` / `finally`
- map entry literals / comprehensions
- tuples / sets
- bitwise ops, `===`

Do not invent spellings for out-of-scope forms; extend via revision protocol + feature tests.

## Name resolution (D046)

Declare values before local use. Parameters and top-level locals in a callable share a scope. Each branch and loop introduces its own scope. Repeated declarations in a single scope fail. A nested declaration hides its outer namesake throughout the block. Forward references to module functions are allowed. Imports introduce their local aliases. The built-in calls are print and append.

Both assign and set respect immutable bindings. A readonly instance field can be initialized inside its constructor. Rebinding a constant differs from mutating a referenced collection. A known mismatch between a value and a binding type prevents generation. Consult [target mapping](target-mapping.md) for Python scope limitations.
