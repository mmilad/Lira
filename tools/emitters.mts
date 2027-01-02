// Public emitter entry. Internals import the owner modules directly.
export { emitTsType, emitNativeTypeMember, emitNativeHeritageEntry } from "./bidirectional/ts-type-spelling.mts";
export { hasNativeDeclarationProjection, isNativeExpressionProjection } from "./bidirectional/native-projections.mjs";
export { nativeSpreadSpelling } from "./emitter-ts-expr.mts";
export { TS_HELPERS } from "./emitter-ts-helpers.mts";
export { emitTypeScript } from "./emitter-ts.mts";
export { emitPython } from "./emitter-py.mts";
export { traceEmission } from "./emitter-trace.mts";
import { emitTypeScript } from "./emitter-ts.mts";
import { emitPython } from "./emitter-py.mts";
export const TARGETS = [
  { namespace: "ts", extension: ".ts", emit: emitTypeScript },
  { namespace: "py", extension: ".py", emit: emitPython },
];
