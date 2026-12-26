// Internal data-only helpers for the trusted in-process SDK. These reject
// ordinary accessors and lossy values; arbitrary Proxy traps and ambient
// capabilities are not sandboxed.
export function record(value, allowed, required = []) {
  if (!value || typeof value !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw TypeError("Expected plain record");
  const result = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || (allowed && !allowed.includes(key)) || !d.enumerable || !Object.hasOwn(d, "value")) throw TypeError("Invalid record field");
    result[key] = d.value;
  }
  if (required.some(k => !Object.hasOwn(result, k))) throw TypeError("Missing required field");
  return result;
}
export function dense(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw TypeError("Expected plain array");
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1) throw TypeError("Sparse or extended array");
  const result = [];
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !d.enumerable || !Object.hasOwn(d, "value")) throw TypeError("Invalid array element");
    result.push(d.value);
  }
  return result;
}
export function jsonData(value, stack = new Set()) {
  if (value === null || typeof value === "boolean" || typeof value === "string" || (typeof value === "number" && Number.isFinite(value) && !Object.is(value, -0))) return value;
  if (!value || typeof value !== "object" || stack.has(value)) throw TypeError("Expected acyclic JSON data");
  stack.add(value);
  let result;
  if (Array.isArray(value)) result = dense(value).map(v => jsonData(v, stack));
  else {
    result = {};
    for (const [k,v] of Object.entries(record(value))) {
      // Preserve keys as own data, never invoke Object.prototype setters.
      Object.defineProperty(result, k, { value: jsonData(v, stack), enumerable: true, writable: true, configurable: true });
    }
  }
  stack.delete(value);
  return result;
}
export function freeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
/** Zero-based range with its one-based line and column. */
export function position(source, { start, end }) {
  const prefix = source.slice(0, start).split(/\r\n|[\n\r\u2028\u2029]/);
  return { start, end, line: prefix.length, column: prefix.at(-1).length + 1 };
}
export const text = value => typeof value === "string";

// Only virtual relative POSIX file paths. A conservative, case-insensitive
// collision policy also avoids common Windows aliases; caller still owns
// physical symlink/path safety and target-specific layout.
export function pathKey(name) {
  if (!text(name) || !name || name.length > 1024 || !name.isWellFormed() || /[\\:\x00-\x1f\x7f-\x9f<>|"*?]/.test(name)) throw TypeError("Unsafe output path");
  const segments = name.split("/");
  for (const s of segments) {
    if (!s || s === "." || s === ".." || /[ .]$/.test(s) || /^(con|conin\$|conout\$|clock\$|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])$/i.test(s.split(".")[0].trimEnd())) throw TypeError("Unsafe output path segment");
  }
  return name.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC");
}
export function atPath(ir, path) {
  if (typeof path !== "string") return undefined;
  if (path === "") return ir;
  if (!path.startsWith("/")) return undefined;
  let value = ir;
  for (const segment of path.slice(1).split("/")) {
    if (!segment || /~(?![01])/.test(segment)) return undefined;
    const k = segment.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!value || typeof value !== "object" || Array.isArray(value) && !/^(?:0|[1-9]\d*)$/.test(k) || !Object.hasOwn(value, k)) return undefined;
    value = value[k];
  }
  return value;
}
