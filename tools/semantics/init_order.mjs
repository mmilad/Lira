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

function names(value, out, locals) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) { for (const v of value) names(v, out, locals); return; }
  if (value.kind === "opaque" || value.op === "opaque") return;
  if (value.kind === "ref" && !locals.has(value.name)) out.add(value.name);
  if (value.kind === "member" && !locals.has(value.parts[0])) out.add(value.parts[0]);
  if (value.kind === "construct") out.add(value.type);
  if (value.op === "assign" && !locals.has(value.name)) out.add(value.name);
  for (const [k, v] of Object.entries(value)) if (k !== "type" && k !== "returns") names(v, out, locals);
}

function localNames(callable) {
  const locals = new Set((callable.params ?? []).map(p => p.name));
  (function collect(statements) {
    for (const s of statements ?? []) {
      if (s.op === "define" && s.name) locals.add(s.name);
      if (s.op === "for") locals.add(s.name);
      for (const key of ["then", "else", "body"]) if (Array.isArray(s[key])) collect(s[key]);
    }
  })(callable.body);
  return locals;
}

export function checkInitOrder(body, report) {
  const index = new Map();
  body.forEach((n, i) => { if (n.op === "define" && n.name && !index.has(n.name)) index.set(n.name, i); });
  const decl = name => body[index.get(name)];
  const typeName = t => typeof t === "string" ? t : t?.kind === "nullable" ? typeName(t.inner) : null;

  // Every module name that evaluating `roots` may read, following calls.
  function reach(roots) {
    const seen = new Set(), queue = [...roots];
    while (queue.length) {
      const name = queue.pop();
      if (seen.has(name) || !index.has(name)) continue;
      seen.add(name);
      const d = decl(name);
      const found = new Set();
      if (d.kind === "function") names(d.body, found, localNames(d));
      else if (d.kind === "class") {
        if (d.extends) found.add(d.extends);
        for (const m of d.members ?? []) names(m.params ? m.body : m.init, found, m.params ? localNames(m) : new Set());
      } else if (d.kind === "variable" || d.kind === "constant") {
        const t = typeName(d.type);
        if (t) found.add(t); // its methods may run
      }
      queue.push(...found);
    }
    return seen;
  }

  body.forEach((n, i) => {
    const path = "/body/" + i;
    const roots = new Set();
    if (n.op === "define" && (n.kind === "variable" || n.kind === "constant") && n.init) names(n.init, roots, new Set());
    if (n.op === "define" && n.kind === "class") {
      if (n.extends) roots.add(n.extends);
      for (const m of n.members ?? []) if (m.kind === "property" && m.modifiers?.static && m.init) names(m.init, roots, new Set());
    }
    if (n.op === "export") for (const it of n.items) if (it.alias && it.alias !== it.name) roots.add(it.name);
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
