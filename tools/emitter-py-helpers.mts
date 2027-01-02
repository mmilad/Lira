// Python runtime helpers and the active helper set.
import { pyContext } from "./emitter-state.mts";

// D058: Python helpers that give numbers and printed values TypeScript's meaning.
// LIRA-83: helpers reach Python builtins only through _lira_builtins, bound
// before any user declaration. A user function named all, abs, len, ... is
// valid Lira and must not change a helper. Lira reserves every `_lira_` name.
// Annotations stay bare: `from __future__ import annotations` never evaluates them.
// `import builtins` resolves through sys.modules, so no global or local file
// named builtins can replace the module itself.
const PY_BUILTINS_IMPORT = "import builtins as _lira_builtins";
const PY_HELPERS: any = {
  div: `def _lira_div(a: float, b: float) -> float:
    # IEEE division as in TypeScript: a zero divisor gives Infinity or NaN
    # with the sign of both operands, including a negative zero.
    a, b = _lira_builtins.float(a), _lira_builtins.float(b)
    if b == 0:
        import math
        if a == 0 or a != a:
            return math.nan
        return math.copysign(math.inf, a) * math.copysign(1.0, b)
    return a / b`,
  index: `def _lira_index(i: float) -> int:
    # Lira numbers are floats; a list or string position must be a
    # non-negative integer. Python would count a negative one from the end.
    if not _lira_builtins.float(i).is_integer() or i < 0:
        raise _lira_builtins.IndexError("index " + _lira_builtins.repr(i) + " is not a non-negative integer")
    return _lira_builtins.int(i)`,
  utf16: `def _lira_utf16(v: object) -> object:
    # Order strings by UTF-16 code units as TypeScript does. Big-endian
    # UTF-16 bytes compare in the same order as the code units.
    if _lira_builtins.isinstance(v, _lira_builtins.str):
        return v.encode("utf-16-be", "surrogatepass")
    return v`,
  // LIRA-86: list callbacks see the elements present when the call starts,
  // like TypeScript; a list that shrinks meanwhile raises instead of
  // silently differing (TypeScript would skip the missing positions).
  list: `def _lira_items(xs: list) -> object:
    n = _lira_builtins.len(xs)
    for i in _lira_builtins.range(n):
        if i >= _lira_builtins.len(xs):
            raise _lira_builtins.RuntimeError("list shrank during a callback")
        yield xs[i]`,
  map: `def _lira_map(xs: list, f: object) -> list:
    return [f(x) for x in _lira_items(xs)]`,
  filter: `def _lira_filter(xs: list, f: object) -> list:
    return [x for x in _lira_items(xs) if f(x)]`,
  some: `def _lira_some(xs: list, f: object) -> bool:
    return _lira_builtins.any(f(x) for x in _lira_items(xs))`,
  every: `def _lira_every(xs: list, f: object) -> bool:
    return _lira_builtins.all(f(x) for x in _lira_items(xs))`,
  reduce: `def _lira_reduce(xs: list, f: object, start: object) -> object:
    acc = start
    for x in _lira_items(xs):
        acc = f(acc, x)
    return acc`,
  // LIRA-86 part 2 (D081): standard members with TypeScript's results.
  // Strings are measured, cut and searched in UTF-16 code units.
  u16: `def _lira_u16(s: str) -> bytes:
    return s.encode("utf-16-le", "surrogatepass")


def _lira_from_u16(b: bytes) -> str:
    return b.decode("utf-16-le", "surrogatepass")


def _lira_find16(a: bytes, b: bytes, start: int) -> int:
    # Only matches that start on a code unit boundary count.
    i = a.find(b, start)
    while i != -1 and i % 2:
        i = a.find(b, i + 1)
    return i`,
  len: `def _lira_len(xs: list) -> float:
    return _lira_builtins.float(_lira_builtins.len(xs))`,
  str_len: `def _lira_str_len(s: str) -> float:
    return _lira_builtins.float(_lira_builtins.len(_lira_u16(s)) // 2)`,
  // TypeScript's WhiteSpace and LineTerminator characters; Python's own
  // whitespace set differs (U+001C..U+001F, U+0085, U+FEFF).
  trim: String.raw`def _lira_trim(s: str) -> str:
    return s.strip("\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff")`,
  lower: `def _lira_lower(s: str) -> str:
    return s.lower()`,
  upper: `def _lira_upper(s: str) -> str:
    return s.upper()`,
  str_includes: `def _lira_str_includes(s: str, part: str) -> bool:
    return _lira_find16(_lira_u16(s), _lira_u16(part), 0) != -1`,
  starts_with: `def _lira_starts_with(s: str, part: str) -> bool:
    return _lira_u16(s).startswith(_lira_u16(part))`,
  ends_with: `def _lira_ends_with(s: str, part: str) -> bool:
    return _lira_u16(s).endswith(_lira_u16(part))`,
  split: `def _lira_split(s: str, sep: str) -> list:
    a, b = _lira_u16(s), _lira_u16(sep)
    if not b:
        return [_lira_from_u16(a[i:i + 2]) for i in _lira_builtins.range(0, _lira_builtins.len(a), 2)]
    out, start = [], 0
    i = _lira_find16(a, b, 0)
    while i != -1:
        out.append(_lira_from_u16(a[start:i]))
        start = i + _lira_builtins.len(b)
        i = _lira_find16(a, b, start)
    out.append(_lira_from_u16(a[start:]))
    return out`,
  span: `def _lira_span(n: int, start: float, end: object) -> object:
    # slice(start, end) positions as in TypeScript: truncated, negative
    # values count from the end, then clamped to the length.
    def pos(v: float) -> int:
        if v != v:
            return 0
        if v in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
            return n if v > 0 else 0
        v = _lira_builtins.int(v)
        return _lira_builtins.max(n + v, 0) if v < 0 else _lira_builtins.min(v, n)
    a = pos(start)
    b = n if end is None else pos(end)
    return a, _lira_builtins.max(a, b)`,
  str_slice: `def _lira_str_slice(s: str, start: float, end: object = None) -> str:
    a = _lira_u16(s)
    i, j = _lira_span(_lira_builtins.len(a) // 2, start, end)
    return _lira_from_u16(a[2 * i:2 * j])`,
  list_slice: `def _lira_list_slice(xs: list, start: float, end: object = None) -> list:
    i, j = _lira_span(_lira_builtins.len(xs), start, end)
    return xs[i:j]`,
  join: `def _lira_join(xs: list, sep: str) -> str:
    return sep.join(xs)`,
  list_includes: `def _lira_list_includes(xs: list, v: object) -> bool:
    # SameValueZero: NaN is found, and 0 equals -0.
    for x in xs:
        if x == v or (x != x and v != v):
            return True
    return False`,
  to_fixed: `def _lira_to_fixed(x: float, digits: float) -> str:
    # Number.prototype.toFixed: the exact binary value, halves away from zero.
    import decimal
    import math
    if digits != digits:
        digits = 0.0
    if digits in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")) or not 0 <= math.trunc(digits) <= 100:
        raise _lira_builtins.ValueError("toFixed() digits argument must be between 0 and 100")
    f = math.trunc(digits)
    if x != x or _lira_builtins.abs(x) >= 1e21:
        return _lira_str(x)
    if x == 0:
        x = 0.0
    q = decimal.Decimal(x).quantize(decimal.Decimal(1).scaleb(-f), rounding=decimal.ROUND_HALF_UP, context=decimal.Context(prec=250))
    return _lira_builtins.format(q, "f")`,
  min: `def _lira_min(*xs: float) -> float:
    import math
    r = _lira_builtins.float("inf")
    for x in xs:
        if x != x:
            return x
        if x < r or (x == 0 and r == 0 and math.copysign(1.0, x) < 0):
            r = x
    return r`,
  max: `def _lira_max(*xs: float) -> float:
    import math
    r = _lira_builtins.float("-inf")
    for x in xs:
        if x != x:
            return x
        if x > r or (x == 0 and r == 0 and math.copysign(1.0, r) < 0):
            r = x
    return r`,
  // Math.floor and friends keep NaN, infinities and the sign of a zero result.
  whole: `def _lira_whole(x: float, r: object) -> float:
    import math
    if x != x or x in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
        return x
    r = _lira_builtins.float(r)
    return math.copysign(0.0, x) if r == 0 else r`,
  floor: `def _lira_floor(x: float) -> float:
    import math
    return _lira_whole(x, math.floor(x) if math.isfinite(x) else 0)`,
  ceil: `def _lira_ceil(x: float) -> float:
    import math
    return _lira_whole(x, math.ceil(x) if math.isfinite(x) else 0)`,
  trunc: `def _lira_trunc(x: float) -> float:
    import math
    return _lira_whole(x, math.trunc(x) if math.isfinite(x) else 0)`,
  round: `def _lira_round(x: float) -> float:
    # Halves round up (toward +Infinity), as Math.round does.
    import math
    if not math.isfinite(x):
        return x
    r = math.floor(x)
    if x - r >= 0.5:
        r += 1
    return _lira_whole(x, r)`,
  abs: `def _lira_abs(x: float) -> float:
    return _lira_builtins.abs(x)`,
  is_integer: `def _lira_is_integer(x: float) -> bool:
    import math
    return math.isfinite(x) and _lira_builtins.float(x).is_integer()`,
  is_finite: `def _lira_is_finite(x: float) -> bool:
    import math
    return math.isfinite(x)`,
  // LIRA-90: TypeScript evaluates an assignment's target, then its key, then
  // the value; Python evaluates the value first. A call's arguments run in
  // order, so writes whose value may have effects go through these helpers.
  char: `def _lira_char(s: str, i: float) -> str:
    a, k = _lira_u16(s), _lira_index(i)
    if 2 * k >= _lira_builtins.len(a):
        raise _lira_builtins.IndexError("string index out of range")
    return _lira_from_u16(a[2 * k:2 * k + 2])`,
  put_at: `def _lira_put_at(xs: list, i: float, v: object) -> None:
    xs[_lira_index(i)] = v`,
  put: `def _lira_put(target: object, key: object, v: object) -> None:
    target[key] = v`,
  put_attr: `def _lira_put_attr(target: object, name: str, v: object) -> None:
    _lira_builtins.setattr(target, name, v)`,
  str: `def _lira_str(v: object) -> str:
    # Format like TypeScript's String(v) for booleans and numbers.
    if v is True or v is False:
        return "true" if v else "false"
    if _lira_builtins.isinstance(v, _lira_builtins.int):
        return _lira_builtins.str(v)
    if _lira_builtins.isinstance(v, _lira_builtins.float):
        if v != v:
            return "NaN"
        if v in (_lira_builtins.float("inf"), _lira_builtins.float("-inf")):
            return "Infinity" if v > 0 else "-Infinity"
        if v == 0:
            return "0"
        sign = "-" if v < 0 else ""
        mantissa, _, exp = _lira_builtins.repr(_lira_builtins.abs(v)).partition("e")
        whole, _, frac = mantissa.partition(".")
        digits = (whole + frac.rstrip("0")).lstrip("0") or "0"
        point = _lira_builtins.len(whole) + (_lira_builtins.int(exp) if exp else 0)
        if whole == "0":
            point = (_lira_builtins.int(exp) if exp else 0) - (_lira_builtins.len(frac) - _lira_builtins.len(frac.lstrip("0")))
        k, n = _lira_builtins.len(digits), point
        if k <= n <= 21:
            return sign + digits + "0" * (n - k)
        if 0 < n <= 21:
            return sign + digits[:n] + "." + digits[n:]
        if -6 < n <= 0:
            return sign + "0." + "0" * -n + digits
        e = n - 1
        tail = ("." + digits[1:]) if k > 1 else ""
        return sign + digits[0] + tail + "e" + ("+" if e >= 0 else "-") + _lira_builtins.str(_lira_builtins.abs(e))
    return _lira_builtins.str(v)`,
};

// LIRA-86 part 2: helpers that other helpers call.
const PY_HELPER_NEEDS: any = {
  str_len: ["u16"], str_includes: ["u16"], starts_with: ["u16"], ends_with: ["u16"], split: ["u16"],
  char: ["u16", "index"], str_slice: ["u16", "span"], list_slice: ["span"], to_fixed: ["str"], put_at: ["index"],
  floor: ["whole"], ceil: ["whole"], trunc: ["whole"], round: ["whole"],
};
function pyHelper(name: any) {
  for (const need of PY_HELPER_NEEDS[name] ?? []) pyContext.helpers.add(need);
  pyContext.helpers.add(name);
  return "_lira_" + name;
}

export { PY_BUILTINS_IMPORT, PY_HELPERS, pyHelper };
