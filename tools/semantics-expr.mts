// Expression typing for the Lira checker.
import { expand, family, display, mismatch, known, nonNull, isNullable, primitive, ordering, arithmetic, STD_METHODS, STD_STATICS, STD_NAMES, LIST_CALLBACKS, UNKNOWN, sameType, complete, substitute } from "./semantics-types.mts";
export function typeOf(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;
  const declare = (...args: any[]) => ctx.declare(ctx, ...args);
  const reserved = (...args: any[]) => ctx.reserved(ctx, ...args);
  const checkTypeNames = (...args: any[]) => ctx.checkTypeNames(ctx, ...args);

        if (!e) return;
        switch (e.kind) {
          case "literal": return e.type;
          case "lambda": {
            if (!e.expression) {
              error("unsupported-lambda", "Lira lambdas have one expression as their body.");
              return;
            }
            const params = new Map();
            const context = lambdaContext;
            frame.lambdaContext = null;
            const types = e.params.map((p: any, k: any) => p.type ?? context?.[k]);
            e.params.forEach((p: any, k: any) => {
              reserved(p.name, node, path);
              checkTypeNames(p.type, node, path);
              if (p.type === null && !context) error("unsupported-lambda", `Give lambda parameter ${p.name} a type. Only list callbacks such as map take it from their call.`, p.name);
              declare(params, p.name, { kind: "parameter", type: types[k] }, node, path);
            });
            (params as any).lambda = { node, path };
            scopes.push(params);
            let result;
            try { result = expression(e.expression); } finally { scopes.pop(); }
            if (result === "void") error("unsupported-lambda", "A lambda must produce a value; call the function directly instead.");
            if (e.returns !== null && mismatch(e.returns, result)) {
              error("return-type-mismatch", `The lambda returns ${display(result)}, but its result type is ${display(e.returns)}.`);
            }
            return { kind: "function", params: types, returns: e.returns ?? result };
          }
          case "ref": {
            const b = lookup(e.name);
            if (b?.kind === "receiver") { earlyThis("uses this as a value"); return owner.name; }
            if (b?.kind === "function" && b.typeParams?.length) {
              error("unsupported-generic", `${e.name} is generic and can only be called, not used as a value.`, e.name);
              return;
            }
            return bindingType(b);
          }
          case "member": {
            const { member, type } = memberPath(e.parts, false, e);
            if (member?.kind === "method") {
              error("unsupported-member-value", `${e.parts.join(".")} is a method. Call it with call.`, e.parts.join("."));
              return;
            }
            return type;
          }
          case "list": {
            const items = e.elements.map(expression);
            if (!items.length || !items.every(known)) return { kind: "list" };
            // LIRA-67: all items share one base type; null items make it
            // nullable. Anything else has no portable element type.
            const bases = items.map(nonNull).filter(known);
            if (!bases.length) return { kind: "list", element: "null" };
            if (!bases.every((t: any) => !mismatch(bases[0], t) && !mismatch(t, bases[0]))) {
              error("mixed-list", `List items have different types (${items.map(display).join(", ")}). Use one element type.`);
              return { kind: "list" };
            }
            const nullable = items.some((t: any) => t === "null" || isNullable(t));
            return { kind: "list", element: nullable && !isNullable(bases[0]) ? { kind: "nullable", inner: bases[0] } : bases[0] };
          }
          case "map": return { kind: "map" };
          case "index": {
            const type = expression(e.target);
            indexed.set(e, type);
            const index = expression(e.index);
            if (isNullable(type)) {
              error("nullable-access", "Indexed value can be null. Check it with != null first.");
              return;
            }
            const f = family(type);
            if (isTypeParam(type)) {
              error("index-type-mismatch", `A value of the type parameter ${type} cannot be indexed.`);
              return;
            }
            if (f === "list" || f === "string") {
              // D069: only list and string positions go through _lira_index; map keys stay values.
              indexTypes?.set(e, index);
              positions?.set(e, f);
              if (known(index) && index !== "number") error("index-type-mismatch", `${display(type)} index must be a number, got ${display(index)}.`);
              const literal = e.index.kind === "literal" ? e.index.value
                : e.index.kind === "unary" && e.index.op === "-" && e.index.expr.kind === "literal" ? -e.index.expr.value : null;
              if (typeof literal === "number" && (literal < 0 || !Number.isInteger(literal))) {
                error("invalid-index", `Index ${literal} is not a non-negative integer. TypeScript and Python disagree on its meaning.`);
              }
              return f === "string" ? "string" : type.element;
            }
            if (f === "map") {
              if (mismatch(type.key, index)) error("index-type-mismatch", `Map key must be ${display(type.key)}, got ${display(index)}.`);
              return type.value;
            }
            if (known(type) && type !== undefined && (primitive.has(f) || types.has(f))) {
              error("index-type-mismatch", `${display(type)} cannot be indexed.`);
            }
            return;
          }
          case "unary": {
            if (e.op === "not") {
              condition(e.expr, "not");
              return "boolean";
            }
            const t = expression(e.expr);
            if (known(t) && t !== "number") error("operand-type-mismatch", `Unary - expects a number, got ${display(t)}.`);
            return "number";
          }
          case "record": {
            // LIRA-84: a record literal; TypeScript object, Python dict.
            const names = e.fields.map((f: any) => f.name);
            if (new Set(names).size !== names.length) error("duplicate-field", "A record literal names each field once.");
            if (names.includes("__proto__")) error("reserved-name", "__proto__ sets the prototype in TypeScript and cannot be a field.");
            return { kind: "record", fields: e.fields.map((f: any) => ({ name: f.name, type: expression(f.value) })) };
          }
          case "template": {
            // LIRA-83, D074: text parts and String(v) of numbers and booleans.
            let previous = false;
            e.parts.forEach((part: any) => {
              const t = expression(part);
              const literal = part?.kind === "literal" && part.type === "string";
              if (literal && (part.value === "" || previous)) {
                error("template-form", "A template has no empty or adjacent text parts. Join them into one string.");
              }
              previous = literal;
              if (!["string", "number", "boolean"].includes(t)) {
                error("template-part-type", `A template part must be a string, number or boolean, got ${known(t) ? display(t) : "an unknown type"}. TypeScript and Python format other values differently.`);
              } else if (t !== "string") textTypes?.set(part, t);
            });
            return "string";
          }
          case "await": return awaitCall(e.expr);
          case "invoke": return invoke(e);
          case "conditional": {
            // LIRA-83: both targets evaluate the condition, then one branch.
            condition(e.condition, "if ... then ... else");
            const a = expression(e.then), b = expression(e.else);
            if (!known(a) || !known(b)) return;
            const l = nonNull(a), r = nonNull(b);
            if (!l && !r) return "null";
            if (!l || !r) return { kind: "nullable", inner: l ?? r };
            if (mismatch(l, r) || mismatch(r, l)) {
              error("operand-type-mismatch", `Both branches of if ... then ... else need the same type, got ${display(a)} and ${display(b)}.`);
              return;
            }
            return isNullable(a) || isNullable(b) ? { kind: "nullable", inner: l } : l;
          }
          case "binary": {
            if (e.op === "and" || e.op === "or") {
              const left = condition(e.left, e.op), right = condition(e.right, e.op);
              if (!known(left) || !known(right)) return;
              // LIRA-68: and/or return one of their operands in both targets,
              // so the operands must share a base type.
              const l = nonNull(left), r = nonNull(right);
              if (!l) return e.op === "or" ? right : "null";
              if (!r) return e.op === "or" ? (isNullable(left) ? left : { kind: "nullable", inner: l }) : { kind: "nullable", inner: l };
              if (mismatch(l, r) || mismatch(r, l)) {
                error("operand-type-mismatch", `${e.op} returns one of its operands, so both need the same type, got ${display(left)} and ${display(right)}.`);
                return;
              }
              // `a or b` is b when a is falsy; `a and b` is a when a is falsy.
              const nullable = e.op === "or" ? isNullable(right) : isNullable(left) || isNullable(right);
              return nullable ? { kind: "nullable", inner: l } : l;
            }
            const left = expression(e.left), right = expression(e.right);
            const l = nonNull(left), r = nonNull(right);
            const both = known(left) && known(right);
            if (e.op === "==" || e.op === "!=") {
              // LIRA-60: version 1 documents were written when == meant loose
              // TypeScript equality. It equals strict equality only when both
              // operand types are known, so nothing can coerce.
              if (legacyEquality && !both) {
                error("legacy-equality", `${e.op} meant loose equality in IR version 1 and its operand types are unknown here. Re-save the document as version 2 after checking the comparison.`);
              }
              // A null check on a nullable collection is the same in both targets.
              if (left !== "null" && right !== "null" && (isTypeParam(l) || isTypeParam(r))) {
                error("comparison-type-mismatch", `${e.op} on a value of a type parameter could compare lists or records, which TypeScript compares by identity and Python by contents.`);
              } else if (left !== "null" && right !== "null" && (["list", "map", "record"].includes(family(l)) || ["list", "map", "record"].includes(family(r)))) {
                error("comparison-type-mismatch", `${e.op} on collections and records compares identity in TypeScript and contents in Python.`);
              } else if (both && left !== "null" && right !== "null" && l && r && family(l) !== family(r) &&
                  (primitive.has(family(l)) || primitive.has(family(r)))) {
                error("comparison-type-mismatch", `Cannot compare ${display(left)} with ${display(right)}.`);
              }
              return "boolean";
            }
            if (both && (isNullable(left) || isNullable(right) || left === "null" || right === "null")) {
              error("operand-type-mismatch", `${e.op} cannot use a value that can be null.`);
            }
            if (ordering.has(e.op)) {
              // LIRA-79: string order differs between the runtimes; record the operand types.
              orderTypes?.set(e, l === r && (l === "number" || l === "string") ? l : undefined);
              if (both && !((l === "number" && r === "number") || (l === "string" && r === "string"))) {
                error("operand-type-mismatch", `${e.op} expects two numbers or two strings, got ${display(left)} and ${display(right)}.`);
              }
              return "boolean";
            }
            if (e.op === "+") {
              if (l === "string" && r === "string") return "string";
              if (l === "number" && r === "number") return "number";
              // LIRA-83, D074: text plus a number or boolean formats it as String(v) does.
              const text = (t: any) => ["string", "number", "boolean"].includes(t);
              if (both && (l === "string") !== (r === "string") && text(l) && text(r)) {
                textTypes?.set(l === "string" ? e.right : e.left, l === "string" ? r : l);
                return "string";
              }
              if ((known(l) && l !== "string" && l !== "number") || (known(r) && r !== "string" && r !== "number") ||
                  (both && l !== r)) {
                error("operand-type-mismatch", `+ expects two numbers or two strings, got ${display(left)} and ${display(right)}. Python cannot add them.`);
              }
              return l === "string" || r === "string" ? "string" : l === "number" || r === "number" ? "number" : undefined;
            }
            if (arithmetic.has(e.op)) {
              for (const t of [l, r]) {
                if (known(t) && t !== "number") {
                  error("operand-type-mismatch", `${e.op} expects numbers, got ${display(left)} and ${display(right)}.`);
                  break;
                }
              }
              return "number";
            }
            return;
          }
          case "construct": {
            const target = lookup(e.type);
            const type = types.get(e.type);
            if (target && type?.kind === "interface") {
              error("invalid-construct", `${e.type} is an interface and cannot be constructed.`, e.type);
              e.args.forEach(expression);
              return e.type;
            }
            if (target && type && target.kind !== "class" && target.kind !== "import") {
              error("invalid-construct", `${e.type} is not a class.`, e.type);
            }
            if (type?.modifiers?.abstract) {
              error("abstract-instantiation", `${e.type} is abstract and cannot be constructed.`, e.type);
            }
            if (!type) { e.args.forEach(expression); return target ? e.type : undefined; }
            const ctor = constructorOf(e.type);
            if (ctor.unknown) e.args.forEach(expression);
            else {
              if (ctor.member.modifiers?.private && owner?.name !== ctor.owner?.name) {
                error("inaccessible-member", `The constructor of ${e.type} is private.`, e.type);
              }
              checkArgs(ctor.member.params ?? [], e.args, "construct " + e.type);
            }
            return e.type;
          }
          case "call": {
            const builtin = e.callee.kind === "ref" && !e.callee.ordinary && ["print", "append"].includes(e.callee.name);
            if (builtin) {
              const args = e.args.map(expression);
              if (e.callee.name === "append" && args.length === 2) {
                const list = args[0];
                if (known(list) && family(list) !== "list") {
                  error("argument-type-mismatch", `append expects a list, got ${display(list)}.`);
                } else if (list?.element && mismatch(list.element, args[1])) {
                  error("argument-type-mismatch", `append to ${display(list)} expects ${display(list.element)}, got ${display(args[1])}.`);
                }
              }
              notAsync(e);
              if (e.callee.name === "print" && args.length === 1) printTypes?.set(e.args[0], args[0]);
              if (e.callee.name === "print" && args.length === 1 && known(args[0]) &&
                  !["string", "number", "boolean"].includes(args[0])) {
                error("unsupported-print", `print accepts a string, number or boolean, got ${display(args[0])}. TypeScript and Python format other values differently.`);
              }
              return "void";
            }
            if (e.callee.kind === "ref") {
              const called = lookup(e.callee.name);
              if (!called) { e.args.forEach(expression); return; }
              if (called.kind === "function" && called.typeParams?.length) return genericCall(called, e);
              if (called.kind === "function") {
                checkArgs(called.params, e.args, e.callee.name);
                return callResult(called, e.callee.name, e);
              }
              const fnType = bindingType(called);
              if (family(fnType) === "function" && called.kind !== "class" && called.kind !== "interface") {
                // Lambdas and function values are never async.
                notAsync(e);
                checkArgs(fnType.params.map((type: any, k: any) => ({ name: "#" + (k + 1), type })), e.args, e.callee.name);
                return fnType.returns;
              }
              if (["class", "interface", "variable", "constant", "parameter", "loop binding"].includes(called.kind)) {
                if (called.kind === "class" || called.kind === "interface") {
                  error("invalid-call", `${e.callee.name} is a type. Use construct ${e.callee.name}(...).`, e.callee.name);
                } else if (known(bindingType(called))) {
                  error("invalid-call", `${e.callee.name} is not callable.`, e.callee.name);
                }
              }
              e.args.forEach(expression);
              return;
            }
            if (e.callee.parts[0] === "super") return superCall(e);
            const standard = standardCall(e);
            if (standard) return standard.type;
            const listed = listMethod(e);
            if (listed) return listed.type;
            const { member, record } = memberPath(e.callee.parts, false, e.callee);
            const what = e.callee.parts.join(".");
            if (record) {
              error("invalid-call", `${what} is a record field. Read it into a local function first.`, what);
              e.args.forEach(expression);
              return;
            }
            if (!member) { e.args.forEach(expression); return; }
            if (member.kind !== "method") {
              error("invalid-call", `${what} is a ${member.kind}, not a method.`, what);
              e.args.forEach(expression);
              return;
            }
            checkArgs(member.params ?? [], e.args, what);
            return callResult(member, what, e);
          }
        }
      
}
