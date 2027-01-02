// @ts-nocheck
// IR, reference links and diagnostic fingerprints are plain JSON data.
// Object member order is immaterial. Array order and numeric signs matter.
export function equalData(a: any, b: any): any {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((k: any) => Object.hasOwn(b, k) && equalData(a[k], b[k]));
}
