// Named export lookup and link binding for virtual project resolution.
export function createProjectLinks(ctx: any): any {
const memo = new Map();
let stackHits = 0;
// What a found result denotes. LIRA-105: every namespace export of one
// module denotes that module's namespace object, as the compiler resolves
// both aliases to the same module symbol; other results are their declaration.
const identity = (x: any) => x.namespaceModule ? "namespace\n" + x.namespaceModule : x.file + "\n" + x.path;
const onStack = (stack: any, lane: any, file: any, name: any) => stack.findIndex((s: any) => s.lane === lane && s.file === file && s.name === name);
// Each stack frame records how it was entered: `star` through a star
// export, otherwise through an import, named re-export or seed item.
const lookup = (file: any, name: any, lane: any, stack: any, entered: any = "named"): any => {
  const seen = onStack(stack, lane, file, name);
  if (seen >= 0) { stackHits++; return { kind: "unverified", reason: "cycle", cycle: stack.slice(seen).map((s: any) => s.file) }; }
  const key = lane + "\n" + file + "\n" + name;
  if (memo.has(key)) return memo.get(key);
  const hits = stackHits;
  const result = lookupOnce(file, name, lane, stack, entered);
  if (stackHits === hits) memo.set(key, result);
  return result;
};
const lookupOnce = (file: any, name: any, lane: any, stack: any, entered: any): any => {
  const m = ctx.modules.get(file);
  if (!m.unit.ir) return { kind: "unverified", reason: "unresolved" };
  // LIRA-106: an opaque default declaration proves the default only for
  // type uses; for value uses its text stays an unproven opaque export.
  const named = m.exports.filter((e: any) => e.name === name && (lane === "type" || !e.typeProof));
  const proven = new Set(named.filter((e: any) => e.typeProof).map((e: any) => e.path));
  const opaque = m.opaqueExports.filter((o: any) => ctx.mayProvide(o, name) && !proven.has(o.path)).map((o: any) => o.path);
  // Lira has no lanes and no re-export syntax: its first export is the binding.
  if (m.language !== "ts") {
    const e = named[0];
    return e?.path ? { kind: "found", file, path: e.path, meaning: e.meaning, name: e.local ?? e.name, via: [] }
      : opaque.length ? { kind: "unverified", reason: "opaque", opaque } : { kind: "not-exported" };
  }
  // A type-only alias may refer to a type or, through typeof, to a value:
  // with an opaque export that may provide the name, nothing is proven.
  if (lane === "type" && opaque.length) return { kind: "unverified", reason: "opaque", opaque };
  const inner = [...stack, { lane, file, name, entered }];
  const found = [];
  let typeOnly = false;
  for (const e of named) {
    // export type, a type item or a type-only import: erased at run time.
    if (lane === "value" && e.exportLane === "type") { typeOnly = true; continue; }
    const x = expand(m, e, lane, inner);
    if (x.kind === "type-as-value") typeOnly = true;
    else if (x.kind !== "found") return x;
    else if (lane === "value" && !ctx.serves(x.meaning, "value")) typeOnly = true;
    else found.push(x);
  }
  // Without usage-specific linking, a known type and a known value of one
  // name are both viable for a type use; distinct declarations stay unverified.
  const distinct = [...new Map(found.map((x: any) => [identity(x), x])).values()];
  if (distinct.length > 1) return { kind: "unverified", reason: "ambiguous" };
  if (distinct.length) return distinct[0];
  if (opaque.length) return { kind: "unverified", reason: "opaque", opaque };
  // LIRA-104: an explicit export of the name (in any lane) shadows every
  // star export, and `export *` never provides `default`.
  if (!named.length && name !== "default" && m.stars.length) {
    const x = starLookup(m, name, lane, inner);
    if (x) return x;
  }
  return { kind: typeOnly ? "type-as-value" : "not-exported" };
};
// What the star exports of m provide for name: found (one proven origin;
// via starts with the star statement), type-as-value, unverified or null
// (no star provides it). Every star is consulted: one known origin is not
// proof while another star's module is missing, external, unreadable or
// uncertain. Stars reaching the same declaration (a diamond) are one
// origin, with the via of the first star in source order; distinct
// origins are ambiguous. A star that leads back to a lookup on the stack
// provides nothing on that path (ECMAScript resolveSet), so pure star
// cycles terminate and still find origins reachable from them. Only a
// route made of star frames is skipped: when a named re-export, import or
// seed item lies on the repeated route, the cycle stays unverified.
// A value lookup that reaches a declaration only through `export type *`
// is type-as-value with internal `starOrigin` (the declaration's identity),
// so the same declaration reached by a runtime star is one origin, not a
// collision. Explicit type-only names (`export type { }`) carry no origin
// and stay conservative.
const starLookup = (m: any, name: any, lane: any, stack: any): any => {
  const found: any[] = [], typeHits: any[] = [];
  let uncertain = null;
  const at = identity;
  for (const s of m.stars) {
    const r = ctx.resolveSource(m.file, s.source);
    const t = r.status === "resolved" && !r.ambientModule ? ctx.modules.get(r.to) : null;
    if (!t?.unit.ir || t.language !== "ts") { uncertain ??= { kind: "unverified", reason: "unresolved" }; continue; }
    // export type * provides only type uses; a type use may reach a value through typeof.
    const sub = s.typeOnly ? "type" : lane;
    const seen = onStack(stack, sub, r.to, name);
    if (seen >= 0) {
      stackHits++;
      if (stack.slice(seen + 1).every((f: any) => f.entered === "star")) continue;
      uncertain ??= { kind: "unverified", reason: "cycle", cycle: stack.slice(seen).map((f: any) => f.file) };
      continue;
    }
    const x = lookup(r.to, name, sub, stack, "star");
    if (x.kind === "found") {
      if (lane === "value" && s.typeOnly) typeHits.push(at(x));
      else found.push({ ...x, via: [{ file: m.file, path: s.path }, ...x.via] });
    } else if (x.kind === "type-as-value") typeHits.push(x.starOrigin ?? null); // null: a type of unknown origin
    else if (x.kind !== "not-exported") uncertain ??= { kind: "unverified", reason: x.reason, ...(x.cycle ? { cycle: x.cycle } : {}) };
  }
  const distinct: any[] = [];
  for (const x of found) if (!distinct.some((d: any) => at(d) === at(x))) distinct.push(x);
  // A type-only provider of another declaration next to a value provider
  // is a star conflict as well: TypeScript excludes the name.
  if (distinct.length > 1 || (distinct.length && typeHits.some((k: any) => k !== at(distinct[0])))) return { kind: "unverified", reason: "ambiguous" };
  // LIRA-105: an erased and a runtime route to one module's namespace are
  // distinct aliases, and the compiler keeps the one it meets first (type
  // first: TS1485/TS1362 for a value use). That order is not modeled, so
  // the choice stays unverified.
  if (distinct[0]?.namespaceModule && typeHits.length) return { kind: "unverified", reason: "ambiguous" };
  if (uncertain) return uncertain;
  if (distinct.length) return distinct[0];
  if (!typeHits.length) return null;
  const origin = typeHits[0] !== null && typeHits.every((k: any) => k === typeHits[0]) ? { starOrigin: typeHits[0] } : {};
  return { kind: "type-as-value", ...origin };
};
const expand = (m: any, e: any, lane: any, stack: any): any => {
  const opaque = e.at && e.local ? m.opaqueLocals.filter((o: any) => ctx.mayProvide(o, e.local)).map((o: any) => o.path) : [];
  if (opaque.length) return { kind: "unverified", reason: "opaque", opaque };
  if (!e.path) return { kind: "unverified", reason: "unresolved" };
  // LIRA-105: a namespace export is found at its statement and names the
  // resolved module (namespaceModule). A missing, external, outside or
  // unreadable module proves nothing: no target is synthesized.
  if (e.namespace) {
    const r = ctx.resolveSource(m.file, e.namespace.source);
    if (r.status !== "resolved" || r.ambientModule || !ctx.modules.get(r.to).unit.ir) return { kind: "unverified", reason: "unresolved" };
    return { kind: "found", file: m.file, path: e.path, meaning: e.meaning, name: e.name, via: [], namespaceModule: r.to };
  }
  if (!e.forward) return { kind: "found", file: m.file, path: e.path, meaning: e.meaning, name: e.local ?? e.name, via: [] };
  const r = ctx.resolveSource(m.file, e.forward.source);
  if (r.status !== "resolved" || r.ambientModule) return { kind: "unverified", reason: "unresolved" };
  const x = lookup(r.to, e.forward.imported, lane, stack);
  if (x.kind === "found") return { ...x, via: [{ file: m.file, path: e.path }, ...x.via] };
  if (x.kind === "not-exported") return { kind: "unverified", reason: "unresolved" };
  // Opaque paths belong to the deeper module; the reason is enough here.
  if (x.kind === "unverified") return { kind: "unverified", reason: x.reason, ...(x.cycle ? { cycle: x.cycle } : {}) };
  return x;
};
// Resolve one TypeScript import item (binding "export") or named re-export
// item (binding "reexport", which binds no local name) against module `to`.
// `to` and `declaration` stay the first hop, as before LIRA-103; a link
// that reaches its declaration through forwarding hops adds `origin`
// (the declaration's file, path and name) and `via` (each hop's file and
// export entry path, starting with `to` and `declaration`).
const bind = (m: any, at: any, item: any, lane: any, to: any, binding: any, stack: any) => {
  const x = lookup(to, item.name, lane, stack);
  const name = item.name, verb = binding === "reexport" ? "re-export" : "import";
  if (x.kind === "found") {
    const first = x.via[0] ?? { file: x.file, path: x.path };
    ctx.links.push({ from: m.file, at, name: item.alias ?? item.name, to, binding, imported: name,
      ...(first.path ? { declaration: first.path } : {}),
      ...(lane === "type" ? { lane: "type", meaning: x.meaning } : {}),
      ...(x.via.length ? { origin: { file: x.file, ...(x.path ? { declaration: x.path } : {}), name: x.name }, via: x.via } : {}),
      ...(x.namespaceModule ? { namespaceModule: x.namespaceModule } : {}),
      ...ctx.declarationProvenance(m.file,to,x.file,x.namespaceModule,...x.via.map((h: any) =>h.file)) });
    return;
  }
  if (x.kind === "not-exported") {
    ctx.issues.push(ctx.problem(m.file, "import-not-exported", to + " does not export " + name + ".", { path: at }));
  } else if (x.kind === "type-as-value") {
    ctx.issues.push(ctx.problem(m.file, "import-type-as-value", name + " is only a type in " + to + "; " + verb + " it with " + verb.replace("re-", "") + " type or a type specifier.",
      { path: at, blocking: false, to }));
  } else if (x.reason === "ambiguous") {
    ctx.issues.push(ctx.problem(m.file, "import-unverified", to + " has multiple possible declarations for " + name + "; the " + verb + " is not verified.",
      { path: at, blocking: false, to }));
  } else if (x.reason === "opaque") {
    ctx.issues.push(ctx.problem(m.file, "import-unverified", to + " does not prove a declaration for " + name + " in this lane; an opaque export may provide it.",
      { path: at, blocking: false, to, ...(x.opaque ? { opaque: x.opaque } : { reason: "opaque" }) }));
  } else if (x.reason === "cycle") {
    ctx.issues.push(ctx.problem(m.file, "import-unverified", name + " is re-exported in a cycle (" + [...x.cycle, x.cycle[0]].join(" -> ") + "); the " + verb + " is not verified.",
      { path: at, blocking: false, to, reason: "cycle", cycle: x.cycle }));
  } else {
    ctx.issues.push(ctx.problem(m.file, "import-unverified", to + " forwards " + name + " through a re-export that does not resolve to a declaration; the " + verb + " is not verified.",
      { path: at, blocking: false, to, reason: x.reason }));
  }
};
  return { lookup, bind };
}
