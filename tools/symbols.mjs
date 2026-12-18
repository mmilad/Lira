// Stable symbol ids (LIRA-75). An IR path changes when anything is inserted
// above a node; a symbol id changes only when the symbol or one of its
// containers is renamed, or a same-named sibling is added before it.
// Id: <module>:<container>.<name>, with #n for the n-th declaration of the
// same name in the same container (n >= 2). Blocks do not form containers,
// so locals belong to their callable. Nothing inside opaque text is listed.

const CALLABLE = new Set(["function", "method", "constructor", "getter", "setter"]);

export function symbolsOf(ir) {
  if (!ir?.module || !Array.isArray(ir.body)) throw TypeError("Expected Lira IR");
  const out = [];
  const prefix = ir.module.name + ":";
  function declare(container, counts, kind, name, path) {
    const n = (counts.get(name) ?? 0) + 1;
    counts.set(name, n);
    const id = prefix + (container ? container.slice(prefix.length) + "." : "") + name + (n > 1 ? "#" + n : "");
    out.push({ id, kind, name, path, container: container ?? null });
    return id;
  }
  function statements(list, base, container, counts) {
    (list ?? []).forEach((n, i) => statement(n, `${base}/${i}`, container, counts));
  }
  function statement(n, path, container, counts) {
    if (!n || n.op === "opaque") return;
    if (n.op === "define") return define(n, path, container, counts);
    if (n.op === "import") {
      if (n.style === "namespace") declare(container, counts, "import", n.alias, path);
      else n.items.forEach((item, k) => declare(container, counts, "import", item.alias ?? item.name, `${path}/items/${k}`));
      return;
    }
    if (n.op === "for") declare(container, counts, "variable", n.name, path);
    for (const key of ["then", "else", "body"]) statements(n[key], `${path}/${key}`, container, counts);
  }
  function define(n, path, container, counts) {
    const name = n.name ?? n.kind;
    const id = declare(container, counts, n.kind, name, path);
    const inner = new Map();
    (n.params ?? []).forEach((p, i) => { if (p.kind !== "opaque") declare(id, inner, "parameter", p.name, `${path}/params/${i}`); });
    (n.members ?? []).forEach((m, i) => { if (m.op !== "opaque") define(m, `${path}/members/${i}`, id, inner); });
    if (CALLABLE.has(n.kind) || n.body) statements(n.body, path + "/body", id, inner);
  }
  statements(ir.body, "/body", null, new Map());
  return out;
}
