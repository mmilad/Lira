// module f12_collections
function _lira_at<T>(xs: readonly T[], i: number): T {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  return xs[i];
}

function _lira_put<T>(xs: T[], i: number, v: T): void {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  xs[i] = v;
}

export function demo(): string {
  let titles: string[] = ["a", "b"];
  _lira_put(titles, 0, "x");
  let byId: Record<string, string> = {};
  byId["1"] = _lira_at(titles, 0);
  return byId["1"];
}
