// TypeScript runtime helpers for checked list and string positions.
import { tsContext } from "./emitter-state.mts";

// LIRA-81 (D084): TypeScript returns undefined for a list or string position
// outside [0, length) and writes a property for a list. Lira-authored output
// checks positions like Python does. The TypeScript reader recognizes these
// exact declarations and turns the calls back into index nodes.
export const TS_HELPERS: any = {
  _lira_at: `function _lira_at<T>(xs: readonly T[], i: number): T {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  return xs[i];
}`,
  _lira_char: `function _lira_char(s: string, i: number): string {
  if (!Number.isInteger(i) || i < 0 || i >= s.length) throw new RangeError("string index " + i + " is out of range");
  return s[i];
}`,
  _lira_put: `function _lira_put<T>(xs: T[], i: number, v: T): void {
  if (!Number.isInteger(i) || i < 0 || i >= xs.length) throw new RangeError("list index " + i + " is out of range");
  xs[i] = v;
}`,
};
function tsHelper(name: any) {
  tsContext.helpers.add(name);
  return name;
}

export { tsHelper };
