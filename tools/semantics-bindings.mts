// Binding, scope and class-structure checks for the Lira checker.
import { primitive, display, known, isAccessor, mentions, sameType, complete, UNKNOWN, isNullable, aliases, RESERVED, RESERVED_MEMBER } from "./semantics-types.mts";
import { exits } from "./semantics/flow.mts";

export function declare(ctx: any, scope: any, name: any, binding: any, node: any, path: any): any {
    if (scope.has(name)) ctx.report(node, path, "duplicate-name", "Duplicate declaration of " + name, name);
    else scope.set(name, binding);
  }

export function reserved(ctx: any, name: any, node: any, path: any, member: any = false): any {
    // Python applies NFKC to identifiers, unlike TypeScript. Do not emit a
    // spelling that can silently change a binding or capture a generated name.
    if (ctx.python && typeof name === "string" && name.normalize("NFKC") !== name) {
      ctx.report(node, path, "python-identifier-normalization", "Python normalizes the identifier " + name + " to " + name.normalize("NFKC") + ". Choose a name whose spelling stays the same.", name);
    }
    // `_lira_` names belong to generated helpers (_lira_str, _lira_div, ...).
    if (typeof name === "string" && ((member ? RESERVED_MEMBER : RESERVED).has(name) || !member && name.startsWith("_lira_"))) {
      ctx.report(node, path, "reserved-name", `${name} is reserved in a target language. Choose another name.`, name);
    }
  }

export function chain(ctx: any, name: any): any {
    const out = [];
    const seen = new Set();
    let current = ctx.types.get(name);
    while (current) {
      if (seen.has(current.name)) return null;
      seen.add(current.name);
      out.push(current);
      if (!current.extends) return out;
      current = ctx.types.get(current.extends);
      if (!current) return null;
    }
    return null;
  }

export function findMember(ctx: any, typeName: any, name: any): any {
    const classes = chain(ctx, typeName);
    if (!classes) return { unknown: true };
    for (const owner of classes) {
      const member = owner.members?.find((m: any) => m.name === name && m.kind !== "constructor");
      if (member) return { member, owner };
    }
    return null;
  }

export function constructorOf(ctx: any, typeName: any): any {
    const classes = chain(ctx, typeName);
    if (!classes) return { unknown: true };
    for (const owner of classes) {
      const ctor = owner.members?.find((m: any) => m.kind === "constructor");
      if (ctor) return { member: ctor, owner };
    }
    return { member: { params: [] } };
  }

export function checkAccessor(ctx: any, owner: any, m: any, path: any): any {
    const bad = (message: any) => ctx.report(m, path, "invalid-accessor", message, m.name);
    if (owner.kind !== "class" || m.body === null || m.body === undefined || m.modifiers?.abstract) {
      ctx.report(m, path, "unsupported-accessor", `${m.name} must be a concrete accessor of a class. Abstract and interface accessors are not supported yet.`, m.name);
    } else if (m.modifiers?.static) {
      ctx.report(m, path, "unsupported-accessor", `Static accessor ${m.name} has no portable Python form. Use a static method.`, m.name);
    } else if (m.modifiers?.async) {
      bad(`Accessor ${m.name} cannot be async.`);
    }
    if (m.kind === "getter") {
      if (m.params?.length) bad(`Getter ${m.name} takes no parameters.`);
      if (m.returns === "void") bad(`Getter ${m.name} must return a value.`);
      return;
    }
    if (m.params?.length !== 1 || !m.params[0].type) bad(`Setter ${m.name} takes exactly one typed parameter.`);
    if (m.returns !== undefined) bad(`Setter ${m.name} has no result type.`);
    const { getter } = ctx.accessorPair(owner, m.name);
    if (!getter) return;
    if (getter.returns && m.params?.[0]?.type && !sameType(getter.returns, m.params[0].type)) {
      bad(`The getter of ${m.name} returns ${display(getter.returns)}, but its setter takes ${display(m.params[0].type)}. Use one type for both.`);
    }
    const level = (x: any) => x.modifiers?.private ? "private" : x.modifiers?.protected ? "protected" : "public";
    if (level(getter) !== level(m)) bad(`The getter and setter of ${m.name} need the same access level.`);
  }

export function isSubclass(ctx: any, name: any, base: any): any {
    return !!chain(ctx, name)?.some((c: any) => c.name === base);
  }

export function checkTypeNames(ctx: any, type: any, node: any, path: any): any {
    if (!type) return;
    if (typeof type === "string") {
      if (!primitive.has(type) && !ctx.types.has(type) && !ctx.imported.has(type) && !aliases.has(type) && !ctx.typeScope.has(type)) {
        ctx.report(node, path, "unresolved-type", "Unknown type " + type + ". Declare or import it.", type);
      }
      return;
    }
    checkTypeNames(ctx, type.inner, node, path);
    checkTypeNames(ctx, type.element, node, path);
    checkTypeNames(ctx, type.key, node, path);
    checkTypeNames(ctx, type.value, node, path);
    for (const p of type.params ?? []) checkTypeNames(ctx, p, node, path);
    // LIRA-84: TypeScript Record keys are strings or numbers; Python dict keys must hash.
    if (type.kind === "map" && known(type.key) && !["string", "number"].includes(type.key)) {
      ctx.report(node, path, "map-key-type", `A map key must be a string or a number, got ${display(type.key)}.`);
    }
    if (type.kind === "record") {
      const names = type.fields.map((f: any) => f.name);
      if (new Set(names).size !== names.length) ctx.report(node, path, "duplicate-field", "A record type names each field once.");
      if (names.includes("__proto__")) ctx.report(node, path, "reserved-name", "__proto__ sets the prototype in TypeScript and cannot be a field.");
      for (const f of type.fields) checkTypeNames(ctx, f.type, node, path);
    }
    checkTypeNames(ctx, type.returns, node, path);
    if (type.kind === "named") checkTypeNames(ctx, type.name, node, path);
  }

export function checkTypeParams(ctx: any, node: any, path: any): any {
    if (node.kind !== "function") {
      ctx.report(node, path, "unsupported-generic", `Only functions can have type parameters, not ${node.kind} ${node.name}.`, node.name);
    }
    node.typeParams.forEach((t: any, k: any) => {
      reserved(ctx, t, node, path);
      if (node.typeParams.indexOf(t) !== k) ctx.report(node, path, "duplicate-name", "Duplicate type parameter " + t, t);
      // Python declares type variables at module level, so they share the module's names.
      if (ctx.globals.has(t) || aliases.has(t)) ctx.report(node, path, "duplicate-name", `Type parameter ${t} has the name of a module declaration. Choose another name.`, t);
    });
    const missing = node.typeParams.filter((t: any) => !(node.params ?? []).some((p: any) => mentions(p.type, t)));
    if (missing.length) ctx.report(node, path, "unsupported-generic", `${node.name} must take ${missing.join(", ")} from a parameter, so each call can infer it.`, node.name);
  }

export function inferable(ctx: any, n: any, path: any): any {
    if (n.returns !== null || !n.params) return;
    if (n.kind === "constructor") ctx.report(n, path, "invalid-inferred-result", "A constructor has no result type to infer.");
    else if (n.body === null) {
      ctx.report(n, path, "invalid-inferred-result", `${n.name} has no body to infer its result from. Write its result type.`, n.name);
    }
  }

export function fieldsAssigned(ctx: any, cls: any, error: any): any {
    const missing = ctx.unassignedFields(cls);
    if (missing.length) error("uninitialized-field", `The constructor can finish before ${missing.map((m: any) => cls.name + "." + m.name).join(", ")} ${missing.length === 1 ? "is" : "are"} assigned. Assign ${missing.length === 1 ? "it" : "them"} on every path or give ${missing.length === 1 ? "it" : "them"} an initial value.`);
  }

export function settle(ctx: any, fn: any, error: any): any {
    const { values, pending } = ctx.inferring.get(fn);
    if (pending) {
      if (ctx.inference.final) error("uninferable-result", `${fn.name} depends on a call whose result is still being inferred, such as itself. Write its result type.`, fn.name);
      return;
    }
    const fail = (message: any) => { error("uninferable-result", `${fn.name}: ${message} Write its result type.`, fn.name); return UNKNOWN; };
    // Report on every pass (only the last one is visible); keep the first result.
    const result = (() => {
      const typed = values.filter((v: any) => v !== null);
      if (!typed.length) return "void";
      if (typed.length !== values.length) return fail("some returns have a value and others do not.");
      if (!exits(fn.body)) return fail("it can finish without returning a value, so TypeScript would add undefined.");
      if (typed.some((t: any) => !known(t))) return UNKNOWN;
      if (!typed.every(complete)) return fail("the element type of a returned collection is unknown.");
      const inner = typed.filter((t: any) => t !== "null").map((t: any) => t.kind === "nullable" ? t.inner : t);
      if (!inner.length) return "null";
      if (!inner.every((t: any) => sameType(t, inner[0]))) {
        return fail(`its returns have different types (${[...new Set(typed.map(display))].join(", ")}), which TypeScript would join into a union Lira cannot express.`);
      }
      return inner.length === typed.length && !typed.some(isNullable) ? inner[0] : { kind: "nullable", inner: inner[0] };
    })();
    if (!ctx.inference.results.has(fn)) ctx.inference.results.set(fn, result);
  }
