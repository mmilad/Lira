// LIRA-63: module initializers run top to bottom. TypeScript hoists function
// declarations but keeps classes, `let` and `const` in their temporal dead
// zone until their declaration runs; Python hoists nothing. The Python
// emitter hoists function definitions (defs have no side effects in the
// subset), so a call to a later function is portable. Reading a later class,
// variable or constant while the module initializes is not, even through a
// call, and is refused here.
//
// The search is a sound over-approximation: it follows calls to local
// functions, every member of a local class that is constructed or named, and
// lambda bodies, whether or not they run.

// Free module-level names read by an expression or statement list. Lira
// scopes are lexical: a declaration hides its outer namesake in its own block
// only (a later read outside the block still reaches the module name), and a
// loop variable only in its loop body.
const bound = (scopes: any, name: any) => scopes.some((s: any) => s.has(name));
function expressionNames(e: any, out: any, scopes: any) {
  if (!e || typeof e !== "object") return;
  if (Array.isArray(e)) { for (const x of e) expressionNames(x, out, scopes); return; }
  if (e.kind === "opaque" || e.op === "opaque") return;
  if (e.kind === "lambda") {
    const inner = [...scopes, new Set((e.params ?? []).map((p: any) => p.name))];
    if (e.expression) expressionNames(e.expression, out, inner);
    else blockNames(e.body, out, inner);
    return;
  }
  if (e.kind === "ref" && !bound(scopes, e.name)) out.add(e.name);
  if (e.kind === "member" && !bound(scopes, e.parts[0])) out.add(e.parts[0]);
  if (e.kind === "construct") out.add(e.type);
  for (const [k, v] of Object.entries(e)) if (k !== "type" && k !== "returns") expressionNames(v, out, scopes);
}
function blockNames(statements: any, out: any, scopes: any) {
  const here = new Set((statements ?? []).filter((s: any) => s.op === "define" && s.name).map((s: any) => s.name));
  const inner = [...scopes, here];
  for (const s of statements ?? []) {
    if (s.op === "opaque") continue;
    if (s.op === "assign" && !bound(inner, s.name)) out.add(s.name);
    if (s.op === "for") {
      expressionNames(s.iterable, out, inner);
      blockNames(s.body, out, [...inner, new Set([s.name])]);
      continue;
    }
    for (const [k, v] of Object.entries(s)) {
      if (k === "type" || k === "returns") continue;
      if (k === "then" || k === "else" || k === "body") blockNames(v, out, inner);
      else expressionNames(v, out, inner);
    }
  }
}
function callableNames(callable: any, out: any) {
  blockNames(callable.body, out, [new Set((callable.params ?? []).map((p: any) => p.name))]);
}

export function checkInitOrder(body: any, report: any) {
  const index = new Map();
  body.forEach((n: any, i: number) => { if (n.op === "define" && n.name && !index.has(n.name)) index.set(n.name, i); });
  const decl = (name: any) => body[index.get(name)];
  const typeName = (t: any): any => typeof t === "string" ? t : t?.kind === "nullable" ? typeName(t.inner) : null;

  // Every module name that evaluating `roots` may read, following calls.
  function reach(roots: any) {
    const seen = new Set(), queue = [...roots];
    while (queue.length) {
      const name = queue.pop();
      if (seen.has(name) || !index.has(name)) continue;
      seen.add(name);
      const d = decl(name);
      const found = new Set();
      if (d.kind === "function") callableNames(d, found);
      else if (d.kind === "class") {
        if (d.extends) found.add(d.extends);
        for (const m of d.members ?? []) m.params ? callableNames(m, found) : expressionNames(m.init, found, []);
      } else if (d.kind === "variable" || d.kind === "constant") {
        const t = typeName(d.type);
        if (t) found.add(t); // its methods may run
      }
      queue.push(...found);
    }
    return seen;
  }

  body.forEach((n: any, i: number) => {
    const path = "/body/" + i;
    const roots = new Set();
    if (n.op === "define" && (n.kind === "variable" || n.kind === "constant") && n.init) expressionNames(n.init, roots, []);
    if (n.op === "define" && n.kind === "class") {
      if (n.extends) roots.add(n.extends);
      for (const m of n.members ?? []) if (m.kind === "property" && m.modifiers?.static && m.init) expressionNames(m.init, roots, []);
    }
    if (n.op === "export" && typeof n.source !== "string") for (const it of n.items) if (it.alias && it.alias !== it.name) roots.add(it.name);
    if (!roots.size) return;
    const direct = [...roots].filter(r => index.has(r));
    for (const name of reach(direct)) {
      const d = decl(name);
      if (d.kind === "function" || d.kind === "interface" || index.get(name) < i) continue;
      if (n.op === "define" && name === n.name && n.kind === "class") continue; // a class naming itself in a static
      const how = direct.includes(name) ? "" : " through a call";
      report(n, path, "init-order", `${name} is read${how} before its declaration runs. ` +
        `TypeScript throws a ReferenceError and Python a NameError. Move ${name} above this declaration.`, name);
      return;
    }
  });
}
