// Internal protocol: only existing built-in entry points create these
// identities. External writer definitions cannot register a reader role.
const adapters = new WeakMap();
export function builtinAdapter(id, api) {
  const descriptor = Object.freeze({ id, role: "builtin-reader" });
  adapters.set(descriptor, Object.freeze({ ...api }));
  return descriptor;
}
export const builtinAPI = descriptor => adapters.get(descriptor);
