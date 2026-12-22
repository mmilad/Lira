// Project input (LIRA-28). Resolves imports between the files of an explicit
// file map. Nothing is read from disk or the network: a path outside the map
// is reported, never looked up. Each file is parsed on its own by the
// caller's single-file parsers, so the isolated compiler host is unchanged.

const EXTENSIONS = { ".lira": "lira", ".ts": "ts", ".mts": "ts", ".py": "py" };
const languageOf = file => Object.entries(EXTENSIONS).find(([ext]) => file.endsWith(ext))?.[1];

function problem(file, code, message, extra = {}) {
  return { origin: "api", code, severity: "error", blocking: extra.blocking ?? true, message, file,
    ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== "blocking")) };
}

// POSIX-normalize a project-relative path; null if it leaves the project.
function normalize(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(part);
  }
  return parts.join("/");
}

const dirname = file => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";

// LIRA-102: what a declaration means. Interfaces and type aliases are types,
// functions and variables are values, a class is both. A namespace import
// or a re-exported value import gets its meaning from another module ("any");
// a type-only import item is a type.
const meaningOf = n => n.kind === "class" ? "both" : n.kind === "interface" || n.kind === "type" ? "type" : "value";
const itemMeaning = (n, item) => n.typeOnly === true || item?.typeOnly === true ? "type" : "any";
// A type use accepts every meaning (a value through typeof); a value use
// needs a value.
const serves = (meaning, lane) => meaning === "any" || meaning === "both" || meaning === lane;
const collide = (a, b) => a === "any" || b === "any" || a === "both" || b === "both" || a === b;

function exportsOf(ir) {
  const declared = new Map();
  const add = (name, path, meaning) => declared.set(name, [...(declared.get(name) ?? []), { path, meaning }]);
  ir.body.forEach((n, i) => {
    if (n.op === "define" && n.name) add(n.name, "/body/" + i, meaningOf(n));
    // A re-exported import points at its import item; follow the import edge from there.
    if (n.op === "import" && n.style === "named") n.items.forEach((item, k) => add(item.alias ?? item.name, `/body/${i}/items/${k}`, itemMeaning(n, item)));
    if (n.op === "import" && n.style === "namespace") add(n.alias, "/body/" + i, itemMeaning(n));
  });
  const out = [];
  ir.body.forEach((n, i) => {
    if (n.op === "define" && n.modifiers?.export) out.push({ name: n.name, local: n.name, path: "/body/" + i, meaning: meaningOf(n) });
    if (n.op === "export") n.items.forEach((item, k) => {
      const at = `/body/${i}/items/${k}`, found = declared.get(item.name);
      // export { X } exports every local meaning of X (a type and a value of the same name).
      if (!found) out.push({ name: item.alias ?? item.name, local: item.name, path: null, at, meaning: "any" });
      else for (const d of found) out.push({ name: item.alias ?? item.name, local: item.name, path: d.path, at, meaning: d.meaning });
    });
  });
  return out;
}

// Tokens of opaque TypeScript text, read lazily and only as far as needed.
// Whitespace and comments are skipped. A token the reader cannot classify
// safely (template, escape, unterminated comment) yields null, which callers
// treat as "any name may come from here".
const SPACE = /\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\//y;
const NAME = /[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*/uy;
const STRING = /(["'])((?:(?!\1)[^\\\n\r])*)\1/y;
function tokens(text) {
  let i = 0;
  const at = re => { re.lastIndex = i; const m = re.exec(text); if (m) i = re.lastIndex; return m; };
  return () => {
    while (at(SPACE));
    if (i >= text.length) return { type: "end" };
    if (text.startsWith("/*", i)) return null;
    let m;
    if ((m = at(NAME))) return { type: "name", value: m[0] };
    if ((m = at(STRING))) return { type: "string", value: m[2] };
    if (/[\\`"']/.test(text[i])) return null;
    return { type: "punct", value: text[i++] };
  };
}
const isPunct = (t, value) => t?.type === "punct" && t.value === value;
const isWord = (t, value) => t?.type === "name" && t.value === value;

// Names one top-level opaque statement may export: undefined when it is not
// an export, { names: [...] } for a finite list, { names: null } when any
// name may come from it and { names: null, default: false } for `export *`,
// which never re-exports `default`.
const ANY = { names: null };
function exportedNames(text) {
  const next = tokens(text);
  let t = next();
  // Decorators may precede `export` on a class: `@a.b(...)` or `@(...)`.
  // A decorator this reader cannot skip leaves the statement uncertain.
  const skipCall = () => {
    for (let depth = 1; depth;) {
      t = next();
      if (!t || t.type === "end") return false;
      if (isPunct(t, "(")) depth++;
      if (isPunct(t, ")")) depth--;
    }
    t = next();
    return true;
  };
  const decorated = isPunct(t, "@");
  while (isPunct(t, "@")) {
    t = next();
    if (isPunct(t, "(")) { if (!skipCall()) return ANY; continue; }
    for (;;) {
      if (t?.type !== "name") return ANY;
      t = next();
      if (!isPunct(t, ".")) break;
      t = next();
    }
    if (isPunct(t, "(") && !skipCall()) return ANY;
  }
  if (!t) return decorated ? ANY : undefined;
  if (!isWord(t, "export")) return;
  t = next();
  if (isWord(t, "default")) return { names: ["default"] };
  // `export type { T }` and `export type * from` list names like their value forms.
  if (isWord(t, "type")) { t = next(); if (!isPunct(t, "{") && !isPunct(t, "*")) return ANY; }
  if (isPunct(t, "*")) {
    t = next();
    if (isWord(t, "from")) return { names: null, default: false };
    if (!isWord(t, "as")) return ANY;
    t = next();
    return t?.type === "name" || t?.type === "string" ? { names: [t.value] } : ANY;
  }
  if (!isPunct(t, "{")) return ANY;
  // `{ [type] local [as exported], ... }`; the exported name is always last.
  const names = [];
  for (;;) {
    const parts = [];
    for (t = next(); t?.type === "name" || t?.type === "string"; t = next()) parts.push(t);
    if (!isPunct(t, ",") && !isPunct(t, "}")) return ANY;
    const word = k => parts[k].type === "name" ? parts[k].value : null;
    if (parts.length) {
      const shaped = parts.length === 1 || (parts.length === 2 && word(0) === "type") ||
        (parts.length === 3 && word(1) === "as") || (parts.length === 4 && word(0) === "type" && word(2) === "as");
      if (!shaped) return ANY;
      names.push(parts.at(-1).value);
    } else if (isPunct(t, ",")) return ANY;
    if (isPunct(t, "}")) return { names };
  }
}

// Top-level opaque text that may add exports the IR does not list, such as
// `export { f as g } from "./a"`, `export * from`, `export =` or an exported
// declaration the reader could not model.
function opaqueExportsOf(ir) {
  const out = [];
  ir.body.forEach((n, i) => {
    if (n.op !== "opaque") return;
    const declared = /^(ExportDeclaration|ExportAssignment)$/.test(n.syntax);
    const found = exportedNames(typeof n.text === "string" ? n.text : "") ?? (declared ? ANY : undefined);
    if (found) out.push({ path: "/body/" + i, ...found });
  });
  return out;
}

const mayProvide = (o, name) => o.names ? o.names.includes(name) : !(o.default === false && name === "default");

/**
 * parsers: { lira?, ts? } single-file parse functions of the public API.
 * input: { files: Record<string, string>, entry?: string }
 */
export function resolveProject(parsers, input) {
  if (!input || typeof input !== "object" || !input.files || typeof input.files !== "object" || Array.isArray(input.files)) {
    throw TypeError("Expected { files: { [path]: source }, entry? }");
  }
  const issues = [];
  const names = Object.keys(input.files).sort();
  const modules = new Map();
  for (const file of names) {
    const source = input.files[file];
    const normal = normalize(file);
    if (typeof source !== "string" || normal !== file) {
      issues.push(problem(file, "invalid-project-path", "Use project-relative POSIX paths such as src/a.ts with string sources."));
      continue;
    }
    const language = languageOf(file);
    const parse = language && parsers[language];
    if (!parse) {
      issues.push(problem(file, "unsupported-project-file", `No reader for ${file} in this entry. Use .lira${parsers.ts ? ", .ts or .mts" : ""} files.`, { blocking: false }));
      continue;
    }
    const unit = parse({ from: language, source });
    modules.set(file, { file, language, unit, exports: unit.ir ? exportsOf(unit.ir) : [],
      opaqueExports: unit.ir ? opaqueExportsOf(unit.ir) : [] });
    if (!unit.ir) issues.push(problem(file, "unreadable-module", unit.issues[0]?.message ?? "The file could not be read."));
  }
  for (const m of modules.values()) {
    const seen = [];
    for (const e of m.exports) {
      // LIRA-102: a type and a value may share a name; two exports of one
      // meaning (or of one export item) may not.
      const where = e.at ?? e.path;
      if (seen.some(s => s.name === e.name && (s.at ?? s.path) !== where && collide(s.meaning, e.meaning)) &&
          !seen.some(s => s.name === e.name && (s.at ?? s.path) === where))
        issues.push(problem(m.file, "duplicate-export", `${e.name} is exported twice.`, { path: where }));
      seen.push(e);
      if (e.path === null) issues.push(problem(m.file, "unresolved-export", `${e.local} is exported but not declared in this module.`, { path: e.at }));
    }
  }

  const edges = [], links = [];
  const resolveSource = (from, source) => {
    if (!source.startsWith("./") && !source.startsWith("../")) return { status: "external" };
    const base = normalize((dirname(from) ? dirname(from) + "/" : "") + source);
    if (base === null) return { status: "outside" };
    // LIRA-96: TypeScript ESM writes the emitted name (`./is.js`) for the
    // source `./is.ts` (`.mjs` for `.mts`). Such a specifier names exactly
    // that source of the map; no extension is appended (`is.js.ts` is a
    // different file), and nothing else is looked up.
    const emitted = /\.m?js$/.exec(base)?.[0];
    const candidates = languageOf(base) ? [base]
      : emitted ? [base.slice(0, -emitted.length) + (emitted === ".mjs" ? ".mts" : ".ts")]
      : [".lira", ".ts", ".mts"].map(ext => base + ext);
    const to = candidates.find(c => modules.has(c));
    return to ? { status: "resolved", to } : { status: "missing", tried: candidates };
  };
  for (const m of modules.values()) {
    if (!m.unit.ir) continue;
    m.unit.ir.body.forEach((n, i) => {
      const path = "/body/" + i;
      if (n.op === "opaque" && /^(ImportDeclaration|ExportDeclaration|ImportEqualsDeclaration|ExportAssignment)$/.test(n.syntax)) {
        edges.push({ from: m.file, path, source: null, status: "opaque", syntax: n.syntax });
        issues.push(problem(m.file, "unsupported-import", `${n.language}.syntax.${n.syntax} is kept as text; its edge is not resolved.`, { path, blocking: false }));
        return;
      }
      if (n.op !== "import") return;
      const r = resolveSource(m.file, n.source);
      // LIRA-102: `import type` is erased with its module load (a type edge).
      // An ordinary clause loads the module even when every item is a type.
      const typeEdge = n.typeOnly === true;
      edges.push({ from: m.file, path, source: n.source, status: r.status, ...(r.to ? { to: r.to } : {}), ...(typeEdge ? { lane: "type" } : {}) });
      if (r.status === "outside") issues.push(problem(m.file, "import-outside-project", `${n.source} leaves the project root.`, { path }));
      if (r.status === "missing") issues.push(problem(m.file, "import-missing", `${n.source} is not in the file map (tried ${r.tried.join(", ")}).`, { path }));
      if (r.status !== "resolved") return;
      const target = modules.get(r.to);
      if (!target.unit.ir) return;
      if (n.style === "namespace") {
        links.push({ from: m.file, at: path, name: n.alias, to: r.to, binding: "namespace", ...(typeEdge ? { lane: "type" } : {}) });
        return;
      }
      n.items.forEach((item, k) => {
        const at = `${path}/items/${k}`;
        const lane = typeEdge || item.typeOnly === true ? "type" : "value";
        const named = target.exports.filter(e => e.name === item.name);
        const typed = m.language === "ts" && target.language === "ts";
        const matches = typed ? named.filter(e => serves(e.meaning, lane)) : named.slice(0, 1);
        const opaque = target.opaqueExports.filter(o => mayProvide(o, item.name)).map(o => o.path);
        // A type-only alias may refer to a type or, through typeof, to a
        // value. Without usage-specific linking a known type and a known
        // value of one name are both viable, so they stay unverified below
        // instead of preferring the type. An opaque export that may provide
        // the same name also leaves both meanings unverified.
        const candidates = !typed || lane !== "type" ? matches
          : opaque.length ? [] : named;
        const distinct = new Map(candidates.map(e => [e.path, e]));
        if (distinct.size > 1) {
          issues.push(problem(m.file, "import-unverified", r.to + " has multiple possible declarations for " + item.name + "; the import is not verified.",
            { path: at, blocking: false, to: r.to }));
          return;
        }
        const exported = distinct.values().next().value;
        if (!exported) {
          if (opaque.length) {
            issues.push(problem(m.file, "import-unverified", r.to + " does not prove a declaration for " + item.name + " in this lane; an opaque export may provide it.",
              { path: at, blocking: false, to: r.to, opaque }));
          } else if (typed && lane === "value" && named.some(e => e.meaning === "type")) {
            issues.push(problem(m.file, "import-type-as-value", item.name + " is only a type in " + r.to + "; import it with import type or a type specifier.",
              { path: at, blocking: false, to: r.to }));
          } else {
            issues.push(problem(m.file, "import-not-exported", r.to + " does not export " + item.name + ".", { path: at }));
          }
          return;
        }
        links.push({ from: m.file, at, name: item.alias ?? item.name, to: r.to, binding: "export",
          imported: item.name, ...(exported.path ? { declaration: exported.path } : {}),
          ...(lane === "type" ? { lane: "type", meaning: exported.meaning } : {}) });
      });
    });
  }

  // Cycles are legal ES modules but initialize partially; report each once.
  // Only runtime edges count: type edges (import type) load nothing.
  const graph = new Map([...modules.keys()].map(f => [f, edges.filter(e => e.from === f && e.to && e.lane !== "type").map(e => e.to)]));
  const state = new Map(), stack = [], cycles = [];
  const visit = f => {
    state.set(f, 1); stack.push(f);
    for (const next of [...new Set(graph.get(f))].sort()) {
      if (state.get(next) === 1) cycles.push(stack.slice(stack.indexOf(next)));
      else if (!state.has(next)) visit(next);
    }
    stack.pop(); state.set(f, 2);
  };
  for (const f of graph.keys()) if (!state.has(f)) visit(f);
  for (const cycle of cycles) {
    issues.push(problem(cycle[0], "import-cycle", `Import cycle: ${[...cycle, cycle[0]].join(" -> ")}. Modules in a cycle can observe each other before initialization.`, { blocking: false, cycle }));
  }

  let reachable = null;
  if (input.entry !== undefined) {
    if (!modules.has(input.entry)) issues.push(problem(input.entry, "missing-entry", "The entry is not a readable file of the project."));
    else {
      reachable = new Set();
      const walk = f => { if (reachable.has(f)) return; reachable.add(f); for (const n of graph.get(f)) walk(n); };
      walk(input.entry);
      reachable = [...reachable].sort();
    }
  }
  const sortedIssues = issues.sort((a, b) => a.file.localeCompare(b.file) || (a.path ?? "").localeCompare(b.path ?? "") || a.code.localeCompare(b.code));
  return {
    ok: !sortedIssues.some(i => i.blocking),
    issues: sortedIssues,
    modules: [...modules.values()].map(m => ({ file: m.file, language: m.language, ok: m.unit.ok, ir: m.unit.ir,
      issues: m.unit.issues, links: m.unit.links, spans: m.unit.spans,
      exports: m.exports.map(({ name, path }) => ({ name, path })) })),
    edges, links, ...(reachable ? { reachable } : {}),
  };
}
