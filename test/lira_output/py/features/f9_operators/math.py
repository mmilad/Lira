# module f9_operators
from __future__ import annotations
def calc(a: float, b: float) -> float:
    sum = (a + (b * 2.0))
    ok = ((sum >= 10.0) and (not False))
    if ok:
        return sum
    return (a - b)
