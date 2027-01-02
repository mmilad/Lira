import { bindingLeaves } from "./bidirectional/binding-leaves.mts";

// Stable symbol ids (LIRA-75). An IR path changes when anything is inserted
// above a node; a symbol id changes only when the symbol or one of its
// containers is renamed, or a same-named sibling is added before it.
// Id: <module>:<container>.<name>, with #n for the n-th declaration of the
// same name in the same container (n >= 2). Blocks do not form containers,
// so locals belong to their callable. Nothing inside opaque text is listed.

const CALLABLE = new Set(["function", "method", "constructor", "getter", "setter"]);

export function symbolsOf(ir: any) {
  if (!ir?.module || !Array.isArray(ir.body)) throw TypeError("Expected Lira IR");
  const out: any[] = [];
  const prefix = ir.module.name + ":";
  function declare(container: any, counts: Map<string, number>, kind: string, name: string, path: string) {
    const n = (counts.get(name) ?? 0) + 1;
    counts.set(name, n);
    const id = prefix + (container ? container.slice(prefix.length) + "." : "") + name + (n > 1 ? "#" + n : "");
    out.push({ id, kind, name, path, container: container ?? null });
    return id;
  }
  // Anonymous callbacks have no named container. Keep their pattern leaves
  // under the nearest named declaration, with the full lexical IR path.
  function patterns(n: any, path: string, container: any, counts: Map<string, number>, statementRoot = false) {
    if (!n || typeof n !== "object" || n.kind === "opaque" || n.op === "opaque") return;
    if(n.kind==="ts.native_callable"||n.kind==="ts.generator_expression") return; // No synthetic named expression container.
    if(n.op==="ts.variable_group"||n.op==="ts.nested_function"||n.op==="ts.namespace") return statement(n,path,container,counts);
    if (n.kind === "ts.binding_parameter" || n.op === "ts.for_of") {
      for (const leaf of bindingLeaves(n.pattern, path + "/pattern"))
        declare(container, counts, n.op ? "variable" : "parameter", leaf.name, leaf.path);
    }
    for (const [key, child] of Object.entries(n)) {
      if (statementRoot && ["then", "else", "body"].includes(key))
        statements(child, path + "/" + key, container, counts);
      else patterns(child, path + "/" + key, container, counts);
    }
  }
  function statements(list: any, base: string, container: any, counts: Map<string, number>) {
    (list ?? []).forEach((n: any, i: number) => statement(n, `${base}/${i}`, container, counts));
  }
  function statement(n: any, path: string, container: any, counts: Map<string, number>) {
    if (!n || n.op === "opaque") return;
    if (n.op === "define") return define(n, path, container, counts);
    if(n.op==="ts.namespace") {const id=declare(container,counts,"namespace",n.name,path);return statements(n.body,path+"/body",id,new Map());}
    if(n.op==="ts.variable_group") return statements(n.declarations,path+"/declarations",container,counts);
    if(n.op==="ts.nested_function") return define({...n,kind:"function"},path,container,counts);
    if (n.op === "ts.interface") {declare(container,counts,"interface",n.name,path);return;}
    if (n.op === "ts.type_alias") {declare(container,counts,"type",n.name,path);return;}
    if (n.op === "import") {
      if (n.style === "namespace") declare(container, counts, "import", n.alias, path);
      else n.items.forEach((item: any, k: number) => declare(container, counts, "import", item.alias ?? item.name, `${path}/items/${k}`));
      return;
    }
    if (n.op === "for") declare(container, counts, "variable", n.name, path);
    patterns(n, path, container, counts, true);
  }
  function define(n: any, path: string, container: any, counts: Map<string, number>) {
    const name = n.name ?? n.kind;
    const id = declare(container, counts, n.kind, name, path);
    const inner = new Map();
    (n.params ?? []).forEach((p: any, i: number) => {
      if (p.name) declare(id, inner, "parameter", p.name, `${path}/params/${i}`);
      patterns(p, `${path}/params/${i}`, id, inner);
    });
    patterns(n.init, path + "/init", id, inner);
    (n.members ?? []).forEach((m: any, i: number) => { if (m.op !== "opaque" && m.op !== "ts.computed_member") define(m, `${path}/members/${i}`, id, inner); });
    if (CALLABLE.has(n.kind) || n.body) statements(n.body, path + "/body", id, inner);
  }
  statements(ir.body, "/body", null, new Map());
  return out;
}
