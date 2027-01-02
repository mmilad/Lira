// Member path resolution for the Lira checker.
import { expand, family, display, mismatch, known, nonNull, isNullable, primitive, ordering, arithmetic, STD_METHODS, STD_STATICS, STD_NAMES, LIST_CALLBACKS, UNKNOWN, sameType, complete, substitute, isAccessor } from "./semantics-types.mts";
export function memberPath(ctx: any, frame: any, parts: any, write: any = false, node: any = null): any {
  const { error, lookup, bindingType, accessible, callback, callReceiver, standardCall, standardMethod, standardArgs, listMethod, listCallback, invoke, describeCall, checkArgs, awaitCall, superCall, genericCall, callResult, condition, expression, typeOf, checkWrite, earlyThis, inStatic, inConstructor, inInitializer, ready, notReady, initializing, path, fn, members, owner, scopes, resolve, current, lambdaContext, awaiting, awaitedBy, notAsync } = frame;
  const { python, report, printTypes, indexTypes, orderTypes, exprTypes, textTypes, recordParts, listCalls, stdCalls, positions, legacyEquality, declare, reserved, globals, imported, types, typeScope, isTypeParam, findMember, constructorOf, accessorPair, checkTypeNames, isSubclass, flow, needsInit, bareField, fieldType, unassignedFields, fieldsAssigned, inferring, settle, inference, indexed, inferredFields } = ctx;

        if (parts[0] === "super") {
          error("invalid-super-call", `${parts.join(".")} can only be called: call super.name(...).`, parts.join("."));
          return {};
        }
        const root = lookup(parts[0]);
        if (!root) return {};
        if (root.kind === "receiver" && inConstructor) {
          const field = owner.members?.find((m: any) => m.name === parts[1] && needsInit(m) && !m.modifiers?.static);
          const found = findMember(owner.name, parts[1]);
          // Initialized fields and base fields are ready before the body runs.
          if (!field) { if (found?.member?.kind !== "property") earlyThis(`calls this.${parts[1]}`); }
          else if (!(write && parts.length === 2) && !flow.assigned.has(field)) {
            error("unassigned-read", `this.${field.name} is read before the constructor assigns it.`, "this." + field.name);
          }
        }
        if (root.kind === "receiver" && inInitializer) {
          const field = owner.members?.find((m: any) => m.op === "define" && m.kind === "property" && m.name === parts[1] && !m.modifiers?.static);
          if (field && !ready(field)) {
            error("unassigned-read", `The initializer of ${initializing.name} reads this.${field.name}, which is ${field.init ? "initialized below it" : "only assigned in the constructor"}. Field initializers run in order, before the constructor.`, "this." + field.name);
          } else if (!field && ["method", "getter", "setter"].includes(findMember(owner.name, parts[1])?.member?.kind)) {
            earlyThis(`calls this.${parts[1]}`);
          }
        }
        let type, isStatic = false;
        if (root.kind === "receiver") type = owner.name;
        else if ((root.kind === "class") && types.has(parts[0])) { type = parts[0]; isStatic = true; }
        else type = bindingType(root);
        let last: any = {};
        for (let k = 1; k < parts.length; k++) {
          const text = parts.slice(0, k + 1).join(".");
          if (isNullable(type) || type === "null") {
            error("nullable-access", `${parts.slice(0, k).join(".")} can be null. Check it with != null before reading ${parts[k]}.`, text);
            return {};
          }
          // LIRA-84: a record field. Python reads it with ["name"] (recordParts).
          type = expand(type);
          if (type?.kind === "record") {
            const field = type.fields.find((f: any) => f.name === parts[k]);
            if (!field) {
              error("unresolved-member", `${display(type)} has no field ${parts[k]}.`, text);
              return {};
            }
            if (node && recordParts) {
              if (!recordParts.has(node)) recordParts.set(node, new Set());
              recordParts.get(node).add(k);
            }
            type = field.type;
            last = { record: true };
            continue;
          }
          if (isTypeParam(type)) {
            error("unresolved-member", `${parts.slice(0, k).join(".")} has the type parameter ${type}, so its members are unknown.`, text);
            return {};
          }
          if (typeof type !== "string" || !types.has(type)) {
            // LIRA-86 part 2: length of a list or string (UTF-16 code units).
            if (parts[k] === "length" && k === parts.length - 1 && ["list", "string"].includes(family(type))) {
              if (write) {
                error("immutable-binding", `Cannot assign to ${text}. TypeScript would resize the list or ignore the write.`, text);
                return {};
              }
              // Only a full read is emitted as a length; a call receiver ending
              // in length is reported by the call (see standardCall).
              if (node?.kind === "member" && node.parts.length === parts.length) stdCalls?.set(node, { helper: family(type) === "list" ? "len" : "str_len" });
              return { type: "number", length: true };
            }
            if (known(type) && (primitive.has(family(type)) || ["list", "map"].includes(family(type)))) {
              error("unresolved-member", `${display(type)} has no portable member ${parts[k]}.`, text);
            }
            return {};
          }
          const found = findMember(type, parts[k]);
          if (found?.unknown) return {};
          if (!found) {
            error("unresolved-member", `${type} has no member ${parts[k]}.`, text);
            return {};
          }
          const { member, owner: holder } = found;
          if (!!member.modifiers?.static !== isStatic) {
            error("unresolved-member", `${parts[k]} is ${isStatic ? "an instance" : "a static"} member of ${holder.name}.`, text);
            return {};
          }
          if (!accessible(member, holder)) {
            const level = member.modifiers.private ? "private" : "protected";
            error("inaccessible-member", `${holder.name}.${parts[k]} is ${level}.`, text);
            return {};
          }
          if (bareField(member) && !(write && k === parts.length - 1)) {
            error("untyped-field-read", `${holder.name}.${parts[k]} has neither a type nor an initial value, so TypeScript reads undefined and Python has no attribute. Give it a type and assign it in the constructor, or give it a value.`, text);
          }
          last = { member, holder, static: isStatic };
          isStatic = false;
          type = member.kind === "property" ? fieldType(member) : undefined;
          if (isAccessor(member)) {
            const { getter, setter } = accessorPair(holder, parts[k]);
            last.accessor = { getter, setter };
            if (!(write && k === parts.length - 1) && !getter) {
              error("unresolved-member", `${holder.name}.${parts[k]} has a setter but no getter, so TypeScript reads undefined. Add a getter.`, text);
              return {};
            }
            type = getter ? callResult(getter, text) : setter.params?.[0]?.type;
          }
          if (member.kind === "method" && k < parts.length - 1) return {};
        }
        return { ...last, type };
      
}
