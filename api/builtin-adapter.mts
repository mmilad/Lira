// Internal trusted registration only. Nothing here is an external reader API.
const adapters = new WeakMap<object, unknown>(), lifecycles = new WeakMap<object, { languages?: Record<string, { reader?: { read?: unknown } }>; read?: unknown; unit?: unknown; write?: unknown }>();

// The reader identity is the actual parse closure constructed by createAPI.
// Neither branded admissions nor language definitions are caller-supplied.
export function registerLifecycle(parse: object, lifecycle: { languages?: Record<string, { reader?: { read?: unknown } }>; read?: unknown; unit?: unknown; write?: unknown }) {
  if (lifecycles.has(parse)) throw TypeError("Reader already registered");
  lifecycles.set(parse, Object.freeze(lifecycle));
}
export const builtinLifecycle = (parse: object) => lifecycles.get(parse);

export function builtinAdapter<Id extends "typescript" | "python">(id: Id, api: { parse: object }) {
  const languages = builtinLifecycle(api.parse)?.languages;
  const language = languages && Object.hasOwn(languages, id) ? languages[id] : undefined;
  if (!language?.reader?.read) throw TypeError("Unregistered built-in reader");
  const descriptor = Object.freeze({ id, role: "builtin-reader" as const });
  adapters.set(descriptor, language);
  return descriptor;
}
/** The language definition behind a genuine adapter descriptor. */
export const builtinLanguage = (descriptor: object) => adapters.get(descriptor);
