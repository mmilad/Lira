// One checker pass: module bindings, class structure, then the statement walk.
import { setAliases } from "./semantics-types.mts";
import { declare, reserved, chain, findMember, constructorOf, checkAccessor, isSubclass, checkTypeNames, checkTypeParams, inferable, fieldsAssigned, settle } from "./semantics-bindings.mts";
import { visit } from "./semantics-visit.mts";
import { isAccessor } from "./semantics-types.mts";

export function checkPass(body: any, report: any, { python = false, printTypes = null, indexTypes = null, orderTypes = null, exprTypes = null, textTypes = null, recordParts = null, externals = null, listCalls = null, stdCalls = null, positions = null, legacyEquality = false }: any = {}, inference: any) {
  const ctx: any = {
    body, report, python, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts,
    externals, listCalls, stdCalls, positions, legacyEquality, inference,
    indexed: new WeakMap(), globals: new Map(), typeParamNames: new Set(), typeScope: new Set(),
    types: new Map(), imported: new Set(),
  };
  ctx.isTypeParam = (t: any) => typeof t === "string" && ctx.typeParamNames.has(t);
  setAliases(new Map(body.filter((n: any) => n.op === "define" && n.kind === "type").map((n: any) => [n.name, n.type])));
  ctx.declare = declare;
  ctx.reserved = reserved;
  ctx.chain = (name: any) => chain(ctx, name);
  ctx.findMember = (typeName: any, name: any) => findMember(ctx, typeName, name);
  ctx.constructorOf = (typeName: any) => constructorOf(ctx, typeName);
  ctx.checkAccessor = (owner: any, m: any, path: any) => checkAccessor(ctx, owner, m, path);
  ctx.isSubclass = (name: any, base: any) => isSubclass(ctx, name, base);
  ctx.checkTypeNames = checkTypeNames;
  ctx.checkTypeParams = (node: any, path: any) => checkTypeParams(ctx, node, path);
  ctx.inferable = (n: any, path: any) => inferable(ctx, n, path);
  ctx.fieldsAssigned = (cls: any, error: any) => fieldsAssigned(ctx, cls, error);
  ctx.settle = (fn: any, error: any) => settle(ctx, fn, error);
  ctx.visit = (nodes: any, base: any, scopes: any, fn: any, members: any, owner: any) => visit(ctx, nodes, base, scopes, fn, members, owner);

  (externals ?? []).forEach((x: any, i: number) => {
    const path = "/module/externals/" + i;
    reserved(ctx, x.name, null, path);
    ctx.imported.add(x.name);
    declare(ctx, ctx.globals, x.name, { kind: "external" }, null, path);
  });
  body.forEach((node: any, i: number) => {
    const path = "/body/" + i;
    const bind = (name: any) => {
      reserved(ctx, name, node, path);
      ctx.imported.add(name);
      declare(ctx, ctx.globals, name, { kind: "import" }, node, path);
    };
    if (node.op === "define") {
      reserved(ctx, node.name, node, path);
      declare(ctx, ctx.globals, node.name, { ...node, decl: node }, node, path);
      if (node.kind === "class" || node.kind === "interface") ctx.types.set(node.name, node);
      for (const t of node.typeParams ?? []) ctx.typeParamNames.add(t);
    }
    if (node.op === "import") {
      if (node.style === "namespace") bind(node.alias);
      else for (const item of node.items) bind(item.alias ?? item.name);
    }
  });

  ctx.accessorPair = (owner: any, name: any) => ({
    getter: owner.members?.find((m: any) => m.kind === "getter" && m.name === name),
    setter: owner.members?.find((m: any) => m.kind === "setter" && m.name === name),
  });
  const category = (m: any) => isAccessor(m) ? "accessor" : m.kind;

  body.forEach((node: any, i: number) => {
    const path = "/body/" + i;
    if (node.op !== "define") return;
    if (node.typeParams) checkTypeParams(ctx, node, path);
    ctx.typeScope = new Set(node.typeParams ?? []);
    checkTypeNames(ctx, node.type, node, path);
    checkTypeNames(ctx, node.returns, node, path);
    inferable(ctx, node, path);
    for (const p of node.params ?? []) {
      reserved(ctx, p.name, node, path);
      checkTypeNames(ctx, p.type, node, path);
    }
    ctx.typeScope = new Set();
    if (node.kind !== "class" && node.kind !== "interface") return;
    for (const base of [node.extends, ...(node.implements ?? [])].filter(Boolean)) {
      if (!ctx.types.has(base) && !ctx.imported.has(base)) {
        report(node, path, "unresolved-type", "Unknown type " + base + ". Declare or import it.", base);
      }
    }
    if (node.extends && ctx.types.get(node.extends)?.kind === "interface") {
      report(node, path, "invalid-inheritance", `${node.name} cannot extend interface ${node.extends}. Use implements.`, node.extends);
    }
    for (const name of node.implements ?? []) {
      if (ctx.types.get(name)?.kind === "class") {
        report(node, path, "invalid-inheritance", `${node.name} cannot implement class ${name}. Use extends.`, name);
      }
    }
    if (node.extends) {
      const seen = new Set([node.name]);
      let c = ctx.types.get(node.extends);
      while (c && !seen.has(c.name)) { seen.add(c.name); c = c.extends ? ctx.types.get(c.extends) : null; }
      if (c) report(node, path, "invalid-inheritance", "Inheritance cycle through " + node.name, node.extends);
    }
    (node.members ?? []).forEach((m: any, j: number) => {
      const mpath = path + "/members/" + j;
      if (isAccessor(m)) checkAccessor(ctx, node, m, mpath);
      if (m.kind !== "constructor") reserved(ctx, m.name, m, mpath, true);
      checkTypeNames(ctx, m.type, m, mpath);
      checkTypeNames(ctx, m.returns, m, mpath);
      inferable(ctx, m, mpath);
      for (const p of m.params ?? []) {
        reserved(ctx, p.name, m, mpath);
        checkTypeNames(ctx, p.type, m, mpath);
      }
    });
    if (node.kind === "class" && node.extends) {
      (node.members ?? []).forEach((m: any, j: number) => {
        if (m.kind === "constructor") return;
        const base = findMember(ctx, node.extends, m.name);
        if (base?.member && (isAccessor(m) || isAccessor(base.member)) && category(base.member) !== category(m)) {
          report(m, path + "/members/" + j, "invalid-inheritance", `${node.name}.${m.name} is ${category(m) === "accessor" ? "an accessor" : "a " + category(m)}, but ${base.owner.name}.${m.name} is ${category(base.member) === "accessor" ? "an accessor" : "a " + category(base.member)}. Keep the same kind of member.`, m.name);
        }
      });
    }
    if (node.kind === "class") {
      const ctor = (node.members ?? []).findIndex((m: any) => m.kind === "constructor");
      const first = node.members?.[ctor]?.body?.[0];
      if (ctor >= 0 && node.extends && first?.op !== "super") {
        report(node.members[ctor], path + "/members/" + ctor, "missing-super-call",
          `${node.name} extends ${node.extends}, so its constructor must start with call super(...).`);
      }
    }
    if (node.kind !== "class" || node.modifiers?.abstract) return;
    const classes = chain(ctx, node.name);
    const have = (name: any) => classes?.some((c: any) => c.members?.some((m: any) => m.name === name && m.body !== null));
    if (classes) {
      for (const owner of classes.slice(1)) {
        for (const m of owner.members ?? []) {
          if (m.body === null && !have(m.name)) {
            report(node, path, "missing-implementation", `${node.name} must implement abstract method ${owner.name}.${m.name}.`, node.name);
          }
        }
      }
    }
    for (const name of node.implements ?? []) {
      const iface = ctx.types.get(name);
      if (iface?.kind !== "interface") continue;
      for (const m of iface.members ?? []) {
        const found = classes ? classes.flatMap((c: any) => c.members ?? []).find((x: any) => x.name === m.name) : node.members?.find((x: any) => x.name === m.name);
        if (!found && classes) {
          report(node, path, "missing-implementation", `${node.name} must implement ${name}.${m.name}.`, node.name);
        }
      }
    }
  });

  ctx.flow = { assigned: new Set() };
  ctx.needsInit = (m: any) => m.op === "define" && m.kind === "property" && !m.init && m.type != null;
  ctx.bareField = (m: any) => m?.op === "define" && m.kind === "property" && !m.init && m.type == null;
  ctx.inferredFields = new Map();
  ctx.fieldType = (m: any) => m.type ?? (m.init?.kind === "literal" && m.init.type !== "null" ? m.init.type : ctx.inferredFields.get(m));
  ctx.unassignedFields = (cls: any) => (cls?.members ?? []).filter((m: any) => ctx.needsInit(m) && !m.modifiers?.static && !ctx.flow.assigned.has(m));
  ctx.inferring = new Map();
  visit(ctx, body, "/body", [ctx.globals], null, null, null);
}
