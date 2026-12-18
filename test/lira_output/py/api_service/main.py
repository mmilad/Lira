# module api_main
from __future__ import annotations

import builtins as _lira_builtins


def _lira_str(v: object) -> str:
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
    return _lira_builtins.str(v)


from .service import UserApiService

from .memory_store import InMemoryUserStore

def main() -> None:
    store = InMemoryUserStore()
    api = UserApiService(store)
    print("api: starting user-service")
    print(_lira_str(api.health()))
    alice = api.createUser("alice")
    print(_lira_str(alice.name))
    bob = api.createUser("bob")
    print(_lira_str(bob.name))
    found = api.getUser(alice.id)
    if (found == None):
        print("missing")
    else:
        print(_lira_str(found.name))
    routeResult = api.route("/users")
    print(_lira_str(routeResult))
    users = api.listUsers()
    for user in users:
        print(_lira_str(user.name))


if __name__ == "__main__":
    main()
