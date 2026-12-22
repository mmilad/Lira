# Python reader plugin (LIRA-55)

## Implemented scope (D067)

Use the [conversion API](../conversion-api.md#python-input) or the playground Python input. Lezer Python 1.1.22 is optional and local. The browser worker imports it on demand from four fixed ESM routes. The reader never runs Python.

- Fully annotated functions, simple classes and methods, return, if/else, while, break, continue, empty pass suites, references, selected literals, unary operators, comparisons and +, - and * have structured representations. Simple classes retain Python binding semantics. Methods retain their explicit receiver.
- Unsupported nodes keep source slices. A native statement can remain inside a modeled function. If indentation, comments or signature syntax make that unreliable, the enclosing declaration stays opaque. No analysis is claimed inside an opaque node. A Python-only keyword blocks Lira and TypeScript with the path of the offending node.
- The Python writer regenerates modeled nodes, preserves opaque text and checks the result by parsing again. Editing the shared IR changes the output. Lezer detects syntax recovery, but cannot certify CPython validity, name resolution, runtime behavior or annotation correctness.
- See [measured coverage](keyword-coverage.md#python-input). All generated fixtures contain Python-specific header comments and imports. Their round trips test retention, not universal cross-language support. Typed standalone functions are independent positive controls.
- Since D092, function locals (definitions and reassignment), positional calls of plain names and `elif` chains are modeled; since D093 the reader refuses invalid Python that Lezer accepts, with CPython-compatible tokenizer and tree checks.
- A function (or a method with a result annotation) may omit parameter or result annotations. The omission becomes the opaque type `py.syntax.OmittedAnnotation` with an empty text, located at the parameter name or right after the parameter list. Its type is unknown: Python output keeps the signature, TypeScript and Lira are refused there, and facts list no expression types in a top-level declaration that declares, calls or reads such a callable. Defaults, `*`, `/`, `async` and decorators keep the declaration opaque as before; methods without a result annotation stay native members.
- Since D094, comments no longer hide a function. A comment on its own line at the indentation of its suite becomes an opaque statement `py.syntax.Comment` with the exact comment text; a comment after code stays in the native text of that statement; a comment inside brackets keeps the enclosing expression or statement as exact native text. A comment after a header colon, at another column, before `else`/`elif`, in a signature or directly in a class body keeps the declaration opaque. `return a, b` (and `return a,`) stays a native statement instead of hiding the function. Comments block Lira and TypeScript at their own path; blank lines inside a modeled body are not kept, as for every regenerated body.
- Deferred work includes symbol links, modeling imports, keyword arguments, broader annotations, constructors, portable classes and Python-specific scope analysis. CPython is only used as an independent test oracle.

## Original design and future candidates

The following design explores wider coverage. The implemented subset and exceptions above take precedence.

## Goal

Read any syntactically valid Python file into Lira IR, as the TypeScript reader does since D059: modeled constructs become shared keywords, Python-only meaning becomes `py.*` language keywords, and everything else becomes opaque `py.syntax.<Kind>` nodes with exact text and range. Python → IR → Python must reproduce the IR. Conversion to TypeScript or Lira is allowed only when every keyword has the same meaning there (D053, D056).

## Parser

| Option | Size | Runs in browser | Exactness | Notes |
|---|---|---|---|---|
| `@lezer/python` 1.1.x (recommended) | 135 KB, pure JS, MIT | yes | lenient: errors become error nodes, which the reader turns into a `py-syntax` refusal | synchronous, ranges for every node, tested locally on functions, classes, if/elif/else, for, while, imports, f-strings |
| CPython `ast` via `python3` | none in npm | no | exact | subprocess per file; playground could not read Python |
| tree-sitter + WASM | ~12 MB | yes | robust | async loading conflicts with the synchronous API |

Like TypeScript, the parser would be an optional dependency loaded only by the Python entry point, so the portable API stays dependency-free.

## The semantic gap

Lira's portable meaning follows TypeScript numbers (D058). Reading Python must not quietly reinterpret Python code. The main differences, and the proposed handling:

| Python | Same meaning in Lira? | Proposal |
|---|---|---|
| `float` annotation, float arithmetic `+ - *`, comparisons | yes (IEEE doubles) | `number` and the shared operators |
| `int` annotation and int arithmetic | values agree below 2^53, but `print` and `/` differ (`4 / 2` is `2.0`) | keep `int` as `py.type.int`; TS/Lira refused until a portable integer type exists |
| `/` on floats | yes, except division by zero (ZeroDivisionError vs Infinity) | opaque Python expression (D067). D066 implements different zero-divisor behavior for portable Lira |
| `//`, `%`, `**` | no shared keyword | opaque / `py.*` |
| `print(x)` | only for `str` arguments (`print(1.0)` prints `1.0`, Lira prints `1`) | shared `print` when the checker proves `str`, else `py.print` |
| `str`, string `+`, comparisons | yes | shared |
| `x is None`, `x is not None` | yes, as `== null` / `!= null` | shared comparison with null; other `is` uses opaque |
| `None` | yes | `null` literal, `T | None` and `Optional[T]` as `T?` |
| `list[T]` literals, indexing, `.append(x)` | yes for in-range integral indexes (negative literal indexes are refused, D053) | shared list keywords and `append` |
| `dict[K, V]`, `{}` | populated literals have no shared form yet | empty `{}` shared map; populated ones opaque |
| truthiness of collections | no (D053) | the checker refuses as for Lira input |
| `def` with full annotations | yes | function; missing annotations: result → `-> inferred` (D060) only when the checker can infer it, parameters → `py.annotation.omitted` |
| `class` with `__init__`, `self.x = v` | mostly | constructor and `set this.x`; class-level `x: T` without value → property; class-level `x: T = v` is a class attribute in Python, so `py.class_attribute` unless it is immutable and never assigned through an instance |
| `super().__init__(...)` first in `__init__` | yes | shared `super` call (D057) |
| `raise ValueError("msg")` | Lira throws `Error` | `py.raise` (exception class is meaningful); `raise Exception("literal")` could map to shared `throw` |
| `if/elif/else`, `while`, `for x in xs`, `break`, `continue`, `return`, `pass` | yes (`elif` = nested `else` + `if`; `pass` = empty body) | shared; `elif` printed back as `elif` by a `py.elif` marker so Python round trips keep their shape |
| `from .a import b`, `import a.b as c` | yes for named imports (D041 mapping reversed) | shared imports; `import x` without alias opaque |
| decorators, comprehensions, `with`, `try`, lambdas, f-strings, `*args`, keyword arguments, `global`, `nonlocal`, `async`/`await`, generators | no shared keyword | opaque `py.syntax.*` nodes |

## Round trips and identity

- Python → IR → Python must give equal IR, checked by reparsing the generated Python, like the checked TypeScript emitter.
- The Python writer today emulates TypeScript number semantics with `_lira_div` and `_lira_str`. A unit read from Python must not get those helpers, because its meaning is already Python's. The writer therefore needs a profile marker (`module.sourceKind: "python"`), mirroring the TypeScript profile.
- Source spans come from Lezer node ranges, so the source maps from D062 work without changes.
