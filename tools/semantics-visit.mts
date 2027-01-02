// Statement walk and per-node frame for the Lira checker.
import { memberPath } from "./semantics-members.mts";
import { callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, awaitedBy, notAsync } from "./semantics-calls.mts";
import { typeOf } from "./semantics-expr.mts";
import { checkStatement } from "./semantics-stmt.mts";

export function visit(ctx: any, nodes: any, base: any, scopes: any, fn: any, members: any, owner: any): any {
  const { python, report, flow, unassignedFields, isSubclass, needsInit, findMember } = ctx;
  const declare = (...args: any[]) => ctx.declare(ctx, ...args);
  const reserved = (...args: any[]) => ctx.reserved(ctx, ...args);
  const checkTypeNames = (...args: any[]) => ctx.checkTypeNames(ctx, ...args);
    const current = scopes.at(-1);
    const resolve = (name: any) => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        if (!scopes[i].has(name)) continue;
        const floor = scopes.findLastIndex((scope: any) => scope.lambda);
        if (floor > i && scopes.slice(0, i + 1).some((scope: any) => scope.loop)) {
          report(scopes[floor].lambda.node, scopes[floor].lambda.path, "unsupported-capture",
            `The lambda captures ${name}, which is declared inside a loop. TypeScript gives each iteration its own ${name}, Python shares one. Move the lambda out of the loop or pass ${name} as an argument.`, name);
        }
        return scopes[i].get(name);
      }
    };
    // A block-local declaration hides its outer namesake throughout the
    // block. Reading it before initialization would fail in TypeScript.
    if (fn) nodes.forEach((node: any, i: any) => {
      if (node.op !== "define") return;
      reserved(node.name, node, base + "/" + i);
      checkTypeNames(node.type, node, base + "/" + i);
      if (python && scopes.length > 2 && resolve(node.name) && !current.has(node.name)) {
        report(node, base + "/" + i, "unsupported-shadow", "Python cannot preserve block shadowing of " + node.name, node.name);
      }
      declare(current, node.name, { pending: node }, node, base + "/" + i);
    });
    // LIRA-88: in a class body, properties are checked before methods and
    // constructors, so a method reads the inferred type of a field declared
    // below it. TypeScript types a class body independent of member order.
    const order = nodes.map((node: any, i: any) => [node, i]);
    if (members && !fn) order.sort(([a]: any, [b]: any) => Number(a.kind !== "property") - Number(b.kind !== "property"));
    order.forEach(([node, i]: any) => {
      const path = base + "/" + i;
      const error = (code: any, message: any, token: any) => report(node, path, code, message, token);
      const inStatic = !!(fn ?? node).modifiers?.static;
      const inConstructor = fn?.kind === "constructor";
      // A constructor may not hand out this (method call, value) before every
      // field is assigned: TypeScript would read undefined, Python would fail.
      // LIRA-91: a field initializer runs in declaration order before the
      // constructor body, so it may read only fields initialized above it.
      const inInitializer = !fn && members && node.kind === "property" && !node.modifiers?.static;
      const fieldIndex = inInitializer ? owner.members.indexOf(node) : -1;
      const ready = (m: any) => m.op === "define" && m.kind === "property" && !m.modifiers?.static && !!m.init && owner.members.indexOf(m) < fieldIndex;
      // The field being initialized is not ready either: a method it calls could read it.
      const notReady = () => owner.members.filter((m: any) => m.op === "define" && m.kind === "property" && !m.modifiers?.static && !ready(m));
      const initializing = node;
      const earlyThis = (what: any) => {
        const missing = inConstructor ? unassignedFields(owner) : inInitializer ? notReady() : [];
        if (missing.length) error("unassigned-read", `${inConstructor ? "The constructor" : `The initializer of ${initializing.name}`} ${what} before ${missing.map((m: any) => m.name).join(", ")} ${missing.length === 1 ? "is" : "are"} ${inConstructor ? "assigned" : "initialized"}.`, "this");
      };
      const lookup = (name: any) => {
        if (name === "this" && members) {
          if (!inStatic) return { kind: "receiver", type: owner.name };
          error("unresolved-name", "this is not available in a static member. Use " + owner.name + " instead.", name);
          return;
        }
        const binding = resolve(name);
        if (!binding) error("unresolved-name", "Undeclared name " + name, name);
        if (binding?.pending) {
          error("uninitialized-name", "Use before declaration of " + name, name);
          return;
        }
        if (binding?.kind === "caught error") {
          error("unsupported-catch-binding", `The caught error ${name} cannot be read yet: TypeScript and Python describe errors differently.`, name);
          return;
        }
        if (binding?.needsInit && !flow.assigned.has(binding.needsInit)) {
          error("unassigned-read", `${name} is read before it is assigned on every path. Give it an initial value or assign it first in every branch.`, name);
        }
        return binding;
      };
      const bindingType = (b: any) => b?.narrowed ?? b?.type;
      // The class whose private members this code may access.
      const accessible = (m: any, holder: any) => {
        if (m.modifiers?.private) return owner?.name === holder.name;
        if (m.modifiers?.protected) return !!owner && isSubclass(owner.name, holder.name);
        return true;
      };
    const frame: any = {
      error, lookup, bindingType, accessible, earlyThis, inStatic, inConstructor, inInitializer,
      ready, notReady, initializing, path, node, fn, members, owner, scopes, resolve, current,
      i, nodes, lambdaContext: null, awaiting: null,
    };
    const bind = (name: string, impl: any) => { frame[name] = (...args: any[]) => impl(ctx, frame, ...args); };
    bind("memberPath", memberPath);
    bind("callback", callback);
    bind("callReceiver", callReceiver);
    bind("standardCall", standardCall);
    bind("standardMethod", standardMethod);
    bind("standardArgs", standardArgs);
    bind("listMethod", listMethod);
    bind("listCallback", listCallback);
    bind("invoke", invoke);
    bind("describeCall", describeCall);
    bind("checkArgs", checkArgs);
    bind("awaitCall", awaitCall);
    bind("superCall", superCall);
    bind("genericCall", genericCall);
    bind("callResult", callResult);
    bind("condition", condition);
    bind("awaitedBy", awaitedBy);
    bind("notAsync", notAsync);
    bind("typeOf", typeOf);
    frame.expression = (e: any) => {
      const type = frame.typeOf(e);
      if (e && ctx.exprTypes && type !== undefined && type !== null) ctx.exprTypes.set(e, type);
      return type;
    };
    checkStatement(ctx, frame);
  });
}
