// Call, callback and condition checks for the Lira checker.
import { expand, family, display, mismatch, known, nonNull, isNullable, primitive, ordering, arithmetic, STD_METHODS, STD_STATICS, STD_NAMES, LIST_CALLBACKS, UNKNOWN, sameType, complete, substitute } from "./semantics-types.mts";
export function callback(ctx: any, frame: any, arg: any, params: any, what: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        frame.lambdaContext = arg?.kind === "lambda" ? params : null;
        const t = expression(arg);
        frame.lambdaContext = null;
        if (family(t) !== "function") {
          if (known(t)) error("argument-type-mismatch", `${what} expects a function, got ${display(t)}.`);
          return;
        }
        if (t.params.length !== params.length) {
          error("argument-count-mismatch", `${what} passes ${params.length} argument${params.length === 1 ? "" : "s"} to its callback, which takes ${t.params.length}. TypeScript would also pass the position and the list.`);
          return;
        }
        params.forEach((p: any, k: any) => {
          if (mismatch(t.params[k], p)) error("argument-type-mismatch", `The callback of ${what} takes ${display(t.params[k])}, but receives ${display(p)}.`);
        });
        return t.returns;
      
}

export function callReceiver(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const parts = e.callee.parts;
        if (parts.length === 2) return { type: bindingType(lookup(parts[0])) };
        return memberPath(parts.slice(0, -1), false, e.callee);
      
}

export function standardCall(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const parts = e.callee.parts, method = parts[parts.length - 1], what = parts.join(".");
        let spec, receiver, kind;
        if (parts.length === 2 && STD_STATICS[parts[0]] && !resolve(parts[0])) {
          spec = STD_STATICS[parts[0]][method];
          if (!spec) {
            error("unresolved-member", `${parts[0]} has no portable member ${method}.`, what);
            e.args.forEach(expression);
            return { type: undefined };
          }
        } else {
          if (!STD_NAMES.has(method)) return;
          const found = callReceiver(e);
          receiver = found.type;
          // An unknown receiver was already reported (or is external); do not
          // resolve the path a second time.
          if (!known(receiver)) { e.args.forEach(expression); return { type: undefined }; }
          if (found.length && STD_METHODS[family(nonNull(receiver))]?.[method]) {
            error("unsupported-member-value", `Read ${parts.slice(0, -1).join(".")} into a constant before calling ${method} on it.`, what);
            e.args.forEach(expression);
            return { type: undefined };
          }
          return standardMethod(e, receiver, method, parts.slice(0, -1).join("."), e.callee);
        }
        stdCalls?.set(e.callee, { helper: spec.helper, static: true });
        notAsync(e);
        return standardArgs(e, spec, what);
      
}

export function standardMethod(ctx: any, frame: any, e: any, receiver: any, method: any, receiverText: any, key: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const kind = family(nonNull(receiver)), spec = STD_METHODS[kind]?.[method];
        if (!spec) return;
        const what = receiverText + "." + method;
        if (isNullable(receiver)) error("nullable-access", `${receiverText} can be null. Check it with != null before calling ${method}.`, what);
        stdCalls?.set(key, { helper: spec.helper, static: false });
        notAsync(e);
        return standardArgs(e, spec, what, receiver, kind, method);
      
}

export function standardArgs(ctx: any, frame: any, e: any, spec: any, what: any, receiver: any, kind: any, method: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const element = nonNull(receiver)?.element;
        const actual = e.args.map(expression);
        if (spec.rest) {
          actual.forEach((t: any, k: any) => {
            if (known(t) && t !== "number") error("argument-type-mismatch", `Argument ${k + 1} of ${what} must be a number, got ${display(t)}.`);
          });
        } else {
          const min = spec.args.length - (spec.optional ?? 0);
          if (actual.length < min || actual.length > spec.args.length) {
            const count = min === spec.args.length ? `${min}` : `${min} or ${spec.args.length}`;
            error("argument-count-mismatch", `${what} expects ${count} argument${spec.args.length === 1 ? "" : "s"}, got ${actual.length}.`);
          }
          actual.forEach((t: any, k: any) => {
            if (k >= spec.args.length) return;
            const expected = spec.args[k] === "element" ? element : spec.args[k];
            if (known(expected) && known(t) && (mismatch(expected, t) || (isNullable(t) && !isNullable(expected)))) {
              error("argument-type-mismatch", `Argument ${k + 1} of ${what} must be ${display(expected)}, got ${display(t)}.`);
            }
          });
        }
        // join and includes compare or format elements; only text joins and
        // only primitive values compare the same way in both targets.
        if (kind === "list" && ["join", "includes"].includes(method) && !known(element)) {
          error("unknown-element-type", `${what} needs a list whose element type is known. Give the list a type such as list[string].`);
        } else if (kind === "list" && method === "join" && element !== "string") {
          error("argument-type-mismatch", `${what} joins text only, got ${display(receiver)}. TypeScript and Python format other values differently.`);
        }
        if (kind === "list" && method === "includes" && known(element) && !primitive.has(family(nonNull(element)) ?? "null")) {
          error("comparison-type-mismatch", `${what} on ${display(receiver)} compares identity in TypeScript and contents in Python.`);
        }
        return { type: spec.returns === "receiver" ? nonNull(receiver) : spec.returns };
      
}

export function listMethod(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const parts = e.callee.parts, method = parts[parts.length - 1];
        if (!LIST_CALLBACKS.has(method)) return;
        const receiver = callReceiver(e).type;
        if (!known(receiver)) { e.args.forEach(expression); return { type: undefined }; }
        return listCallback(e, receiver, method, parts.slice(0, -1).join("."), e.callee);
      
}

export function listCallback(ctx: any, frame: any, e: any, receiver: any, method: any, receiverText: any, key: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        if (family(nonNull(receiver)) !== "list") return;
        const what = receiverText + "." + method;
        if (isNullable(receiver)) error("nullable-access", `${receiverText} can be null. Check it with != null before calling ${method}.`, what);
        listCalls?.set(key, method);
        notAsync(e);
        const element = nonNull(receiver).element;
        const count = method === "reduce" ? 2 : 1;
        if (e.args.length !== count) {
          error("argument-count-mismatch", `${what} expects ${count} argument${count === 1 ? "" : "s"}${method === "reduce" ? " (a callback and a start value)" : ""}, got ${e.args.length}.`);
          // Still type the callback, so its parameters are not reported twice.
          e.args.forEach((a: any, k: any) => k === 0 ? callback(a, method === "reduce" ? [undefined, element] : [element], what) : expression(a));
          return { type: undefined };
        }
        if (method === "reduce") {
          const start = expression(e.args[1]);
          const result = callback(e.args[0], [start, element], what);
          if (known(start) && mismatch(start, result)) error("argument-type-mismatch", `The callback of ${what} returns ${display(result)}, but the start value is ${display(start)}.`);
          return { type: start };
        }
        const result = callback(e.args[0], [element], what);
        if (method === "map") {
          if (result === "void") error("argument-type-mismatch", `The callback of ${what} must produce a value.`);
          return { type: { kind: "list", ...(known(result) && result !== "void" ? { element: result } : {}) } };
        }
        // TypeScript tests the callback result for truthiness; only booleans agree.
        if (known(result) && result !== "boolean") error("condition-type-mismatch", `The callback of ${what} must return a boolean, got ${display(result)}.`);
        return { type: method === "filter" ? nonNull(receiver) : "boolean" };
      
}

export function invoke(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const receiver = expression(e.receiver);
        const text = e.receiver.kind === "call" || e.receiver.kind === "invoke" ? `${describeCall(e.receiver)}` : "(...)";
        const what = text + "." + e.name;
        if (!known(receiver)) { e.args.forEach(expression); return; }
        const standard = standardMethod(e, receiver, e.name, text, e) ?? listCallback(e, receiver, e.name, text, e);
        if (standard) return standard.type;
        const type = expand(nonNull(receiver));
        if (isNullable(receiver)) error("nullable-access", `${text} can be null. Check it with != null before calling ${e.name}.`, what);
        if (typeof type === "string" && types.has(type)) {
          const found = findMember(type, e.name);
          if (found?.unknown) { e.args.forEach(expression); return; }
          const member = found?.member;
          if (!member || member.modifiers?.static || member.kind !== "method") {
            error(member ? "invalid-call" : "unresolved-member", member ? `${type}.${e.name} is not an instance method.` : `${type} has no member ${e.name}.`, e.name);
            e.args.forEach(expression);
            return;
          }
          if (!accessible(member, found.owner)) {
            error("inaccessible-member", `${found.owner.name}.${e.name} is ${member.modifiers.private ? "private" : "protected"}.`, e.name);
          }
          checkArgs(member.params ?? [], e.args, what);
          return callResult(member, what, e);
        }
        if (known(type)) error("unresolved-member", `${display(type)} has no portable member ${e.name}.`, e.name);
        e.args.forEach(expression);
      
}

export function checkArgs(ctx: any, frame: any, params: any, args: any, what: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const actual = args.map(expression);
        if (!params) return;
        if (params.length !== args.length) {
          error("argument-count-mismatch", `${what} expects ${params.length} argument${params.length === 1 ? "" : "s"}, got ${args.length}.`);
          return;
        }
        params.forEach((p: any, k: any) => {
          if (mismatch(p.type, actual[k])) {
            error("argument-type-mismatch", `Argument ${p.name} of ${what} expects ${display(p.type)}, got ${display(actual[k])}.`);
          }
        });
      
}

export function awaitCall(ctx: any, frame: any, call: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const what = call.kind === "invoke" ? call.name : call.callee.kind === "ref" ? call.callee.name : call.callee.parts.join(".");
        if (!fn?.modifiers?.async || scopes.some((scope: any) => scope.lambda)) {
          error("invalid-await", `await is only allowed in the body of an async function or method${scopes.some((scope: any) => scope.lambda) ? ", not in a lambda" : ""}.`, "await");
        }
        const saved = awaiting;
        const mine = frame.awaiting = { callee: call.callee ?? call, async: undefined };
        let type;
        try { type = expression(call); } finally { frame.awaiting = saved; }
        if (mine.async === false) error("invalid-await", `${what} is not async. TypeScript would await the plain value, but Python can only await an async call.`, what);
        return type;
      
}

export function superCall(ctx: any, frame: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const parts = e.callee.parts, what = parts.join(".");
        const fail = (message: any) => { error("invalid-super-call", message, what); e.args.forEach(expression); };
        if (parts.length !== 2) return fail(`${what} is not supported. Call a base method directly: call super.name(...).`);
        if (!members || !owner?.extends || !fn || fn.kind === "constructor") return fail(`call ${what}(...) is only allowed in a method or accessor of a derived class.`);
        if (inStatic) return fail(`call ${what}(...) is not supported in a static method: Python's super() needs an instance.`);
        if (scopes.some((scope: any) => scope.lambda)) return fail(`call ${what}(...) is not supported in a lambda: Python's super() would not find the receiver.`);
        const found = findMember(owner.extends, parts[1]);
        if (found?.unknown) { e.args.forEach(expression); return; }
        if (!found || found.member.kind !== "method" || found.member.modifiers?.static) {
          return fail(`${owner.extends} has no instance method ${parts[1]} to call through super.`);
        }
        if (found.member.body === null || found.member.body === undefined) {
          return fail(`${found.owner.name}.${parts[1]} is abstract, so super has no implementation to call.`);
        }
        if (!accessible(found.member, found.owner)) return fail(`${found.owner.name}.${parts[1]} is private.`);
        checkArgs(found.member.params ?? [], e.args, what);
        return callResult(found.member, what, e);
      
}

export function genericCall(ctx: any, frame: any, called: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const what = e.callee.name;
        const actual = e.args.map(expression);
        if (called.params.length !== e.args.length) {
          error("argument-count-mismatch", `${what} expects ${called.params.length} argument${called.params.length === 1 ? "" : "s"}, got ${e.args.length}.`);
          return;
        }
        const args = new Map();
        let conflict = null;
        const unify = (p: any, a: any) => {
          if (!p || !known(a)) return;
          if (typeof p === "string") {
            if (!called.typeParams.includes(p)) return;
            if (args.has(p) && !sameType(args.get(p), a)) conflict ??= `${p} would be both ${display(args.get(p))} and ${display(a)}`;
            else args.set(p, a);
            return;
          }
          a = expand(a);
          if (p.kind === "nullable") {
            if (a === "null") return;
            return unify(p.inner, a.kind === "nullable" ? a.inner : a);
          }
          if (p.kind !== a.kind) return;
          if (p.kind === "list") unify(p.element, a.element);
          if (p.kind === "map") { unify(p.key, a.key); unify(p.value, a.value); }
          if (p.kind === "function" && p.params.length === a.params.length) {
            p.params.forEach((x: any, k: any) => unify(x, a.params[k]));
            unify(p.returns, a.returns);
          }
          if (p.kind === "record") for (const f of p.fields) unify(f.type, a.fields.find((g: any) => g.name === f.name)?.type);
        };
        called.params.forEach((p: any, k: any) => unify(p.type, actual[k]));
        if (conflict) {
          error("argument-type-mismatch", `${what}: ${conflict}. TypeScript would infer a union Lira cannot express.`);
          return;
        }
        const missing = called.typeParams.filter((t: any) => !args.has(t) || !complete(args.get(t)));
        if (missing.length) {
          if (actual.every(known)) error("uninferable-type-argument", `Cannot infer ${missing.join(", ")} for ${what} from its arguments. Give them known element types.`, what);
          return;
        }
        called.params.forEach((p: any, k: any) => {
          const expected = substitute(p.type, args);
          if (mismatch(expected, actual[k])) {
            error("argument-type-mismatch", `Argument ${p.name} of ${what} expects ${display(expected)}, got ${display(actual[k])}.`);
          }
        });
        const result = callResult(called, what, e);
        return result && substitute(result, args);
      
}

export function callResult(ctx: any, frame: any, callable: any, what: any, e: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        if (callable.modifiers?.async) {
          const a = e && awaitedBy(e);
          if (a) a.async = true;
          else {
            error("unsupported-async-call", `${what} is async. Write await call ${what}(...): without await, Python would never run the call.`);
            return;
          }
        } else if (e) notAsync(e);
        const decl = callable.decl ?? callable;
        if (decl.returns !== null) return callable.returns ?? "void";
        if (!inference?.results.has(decl)) {
          const rec = fn && inferring.get(fn);
          if (rec) rec.pending = true;
          return;
        }
        const result = inference.results.get(decl);
        return result === UNKNOWN ? undefined : result;
      
}

export function condition(ctx: any, frame: any, e: any, where: any): any {
  const { error, lookup, bindingType, accessible, memberPath, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync, node } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        const type = expression(e);
        if (family(nonNull(type)) === "record") {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. Lira only tests booleans; compare it with null explicitly.`);
        }
        if (["list", "map"].includes(family(nonNull(type)))) {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. Empty collections are true in TypeScript and false in Python. Compare explicitly.`);
        }
        // D091: a type parameter may stand for a list, a number or a record.
        if (isTypeParam(nonNull(type))) {
          error("condition-type-mismatch", `${where} uses a value of the type parameter ${nonNull(type)} as a condition. Its truth differs between the targets for lists and numbers. Compare explicitly.`);
        }
        // NaN is falsy in TypeScript and truthy in Python (D064).
        if (family(nonNull(type)) === "number") {
          error("condition-type-mismatch", `${where} uses a ${display(type)} as a condition. NaN is false in TypeScript and true in Python. Compare explicitly, for example x != 0.`);
        }
        return type;
      
}
export function describeCall(ctx: any, frame: any, c: any): any {
  return c.kind === "invoke" ? describeCall(ctx, frame, c.receiver) + "." + c.name + "()" : (c.callee.kind === "ref" ? c.callee.name : c.callee.parts.join(".")) + "()";
}

export function awaitedBy(ctx: any, frame: any, e: any): any {
  return frame.awaiting && frame.awaiting.callee === (e.callee ?? e) ? frame.awaiting : null;
}
export function notAsync(ctx: any, frame: any, e: any): any {
  const a = frame.awaitedBy(e);
  if (a) a.async = false;
}
