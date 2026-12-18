# Python reader plugin (LIRA-55) — design draft

Status: draft, 2026-12-18. Parser choice is open with the owner (recommended: `@lezer/python`, see below). Nothing here is implemented yet.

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
| `/` on floats | yes, except division by zero (ZeroDivisionError vs Infinity) | shared `/`; division by zero stays a documented precondition, as for Lira → Python today |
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

## Open decisions for the owner

1. Parser (decision card in the project thread).
2. Integers: keep `int` Python-only for now (proposed) or add a portable integer type with checked semantics in TypeScript (bigint or range checks).
3. Python profile marker: `module.sourceKind: "python"` (proposed) versus a general `module.language` field shared with TypeScript (cleaner, but a breaking IR change, exchange v3).

## First slice (once the parser is chosen)

Functions and classes with full `float`/`str`/`bool`/`None` annotations, the shared statements above, opaque nodes for everything else, Python → IR → Python round trips over the Python goldens in `test/lira_output/py`, and the keyword coverage report extended with a Python corpus.
