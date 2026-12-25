// Internal trusted registration only. Nothing here is an external reader API.
const adapters = new WeakMap(), lifecycles = new WeakMap();

// The reader identity is the actual parse closure constructed by createAPI.
// Neither branded admissions nor writer capabilities are caller-supplied.
export function registerLifecycle(parse, lifecycle) {
  if (lifecycles.has(parse)) throw TypeError("Reader already registered");
  lifecycles.set(parse, Object.freeze(lifecycle));
}
export const builtinLifecycle = parse => lifecycles.get(parse);

export function builtinAdapter(id, api) {
  const descriptor = Object.freeze({ id, role: "builtin-reader" });
  const lifecycle = builtinLifecycle(api.parse);
  if (!lifecycle || lifecycle.language !== ({ typescript: "ts", python: "py" })[id])
    throw TypeError("Unregistered built-in reader");
  adapters.set(descriptor, lifecycle);
  return descriptor;
}
export const builtinAPI = descriptor => adapters.get(descriptor);
