// @ts-nocheck
import { ts } from "./platform.mts";

const K = ts.SyntaxKind;
// ts.SyntaxKind maps some values to range markers such as FirstStatement.
// Name each kind by its first real member instead.
const KIND_NAMES = new Map();
for (const [name, value] of Object.entries(K)) {
  if (typeof value === "number" && !/^(First|Last)[A-Z]/.test(name) && !KIND_NAMES.has(value)) KIND_NAMES.set(value, name);
}
export const kindName = (kind: any) => KIND_NAMES.get(kind) ?? String(kind);
