// Statement checking for the Lira checker.
import { display, mismatch, known, isNullable, family, isAccessor, recursiveAlias } from "./semantics-types.mts";
import { exits, widenLoopWrites } from "./semantics/flow.mjs";

export function checkStatement(ctx: any, frame: any): any {
  const { error, lookup, bindingType, memberPath, expression, path, node, fn, members, owner, scopes, resolve, current, i, nodes, inConstructor, awaitCall, condition } = frame;
  const { python, report, globals, types, flow, needsInit, inferredFields, inferring, indexed } = ctx;
  const loopScope = (scope: any) => Object.assign(scope, { loop: true });
  const declare = (...args: any[]) => ctx.declare(ctx, ...args);
  const reserved = (...args: any[]) => ctx.reserved(ctx, ...args);
  const checkTypeNames = (...args: any[]) => ctx.checkTypeNames(ctx, ...args);
  const fieldsAssigned = (...args: any[]) => ctx.fieldsAssigned(...args);
  const settle = (...args: any[]) => ctx.settle(...args);
  const constructorOf = (...args: any[]) => ctx.constructorOf(...args);
  const checkArgs = (...args: any[]) => frame.checkArgs(...args);
  let typeScope = ctx.typeScope;

      function checkWrite(name: any, expected: any, actual: any) {
        if (mismatch(expected, actual)) error("assignment-type-mismatch",
          `Assignment to ${name} expected ${display(expected)}, got ${display(actual)}.`, name);
      }

      if (node.op === "define" && node.kind === "type") {
        // LIRA-84: a named record type; checked once, never a value.
        checkTypeNames(node.type, node, path);
        if (recursiveAlias(node.name, node.type)) error("recursive-type", `${node.name} contains itself. Recursive record types are not supported yet.`, node.name);
      } else if (node.op === "define") {
        if (node.members) {
          const fields = new Map();
          // D088: a getter and a setter of the same name form one accessor.
          node.members.forEach((m: any, j: any) => {
            if (isAccessor(m) && isAccessor(fields.get(m.name)) && fields.get(m.name).kind !== m.kind) return;
            declare(fields, m.name, m, m, path + "/members/" + j);
          });
          ctx.visit(node.members, path + "/members", scopes, null, fields, node);
          if (node.kind === "class") {
            const hasConstructor = node.members.some((m: any) => m.kind === "constructor");
            node.members.forEach((m: any, j: any) => {
              if (needsInit(m) && (m.modifiers?.static || !hasConstructor)) {
                report(m, path + "/members/" + j, "uninitialized-field", `${node.name}.${m.name} has no initial value${m.modifiers?.static ? "" : " and no constructor assigns it"}. TypeScript would leave it undefined and Python would have no attribute.`, m.name);
              }
            });
          }
        } else if (node.params) {
          const savedScope = ctx.typeScope;
          if (node.typeParams) ctx.typeScope = new Set([...ctx.typeScope, ...node.typeParams]);
          const params = new Map();
          for (const p of node.params) declare(params, p.name, { kind: "parameter", type: p.type }, node, path);
          if (node.body) {
            if (node.returns === null) inferring.set(node, { values: [], pending: false });
            flow.assigned = new Set();
            ctx.visit(node.body, path + "/body", [...scopes, params], node, members, owner);
            if (node.kind === "constructor" && !exits(node.body)) fieldsAssigned(owner, error);
            if (node.returns === null) settle(node, error);
            const returns = node.returns;
            if (returns && returns !== "void" && node.kind !== "constructor" && !exits(node.body)) {
              error("missing-return", `${node.name} must return ${display(returns)} on every path.`, node.name);
            }
          }
          ctx.typeScope = savedScope;
        } else {
          const actual = expression(node.init);
          if (node.init && (node.init.kind === "call" || node.init.kind === "await") && actual === "void") {
            error("assignment-type-mismatch", `${node.name} cannot store the result of a call that returns nothing.`, node.name);
          }
          checkWrite(node.name, node.type, actual);
          const empty = node.init?.kind === "map" || (node.init?.kind === "list" && !node.init.elements.length);
          if (empty && !node.type) {
            const kind = node.init.kind;
            error("untyped-empty-collection", `${node.name} starts as an empty ${kind}, so TypeScript cannot know its ${kind === "map" ? "value" : "element"} type. Write it, for example ${node.name}: ${kind === "map" ? "map[string, number]" : "list[number]"}.`, node.name);
          }
          if (!fn && !members && !node.init) {
            error("missing-initializer", `Module ${node.kind} ${node.name} needs an initial value. TypeScript would start with undefined and Python with None.`, node.name);
          }
          if (fn) {
            if (current.get(node.name)?.pending === node) {
              const entry = { ...node, type: node.type ?? actual };
              if (!node.init) entry.needsInit = node;
              if (isNullable(node.type) && known(actual) && actual !== "null" && !isNullable(actual)) entry.narrowed = node.type.inner;
              current.set(node.name, entry);
            }
          } else if (!members && !node.type) globals.get(node.name).type = actual;
          else if (members && !node.type && known(actual) && actual !== "null") inferredFields.set(node, actual);
        }
      } else if (node.op === "return") {
        if (scopes.some((scope: any) => scope.finally)) error("unsupported-finally-exit", "return cannot leave a finally block: it would discard an error or an earlier return. Python 3.14 warns about it.");
        const expected = fn.returns ?? "void";
        const actual = node.value ? expression(node.value) : "void";
        if (fn.returns === null) inferring.get(fn)?.values.push(node.value ? actual : null);
        if (fn.kind === "constructor") fieldsAssigned(owner, error);
        if (fn.returns === null) {
          // inferred: no declared type to compare
        } else if (fn.kind === "constructor" && node.value) {
          error("return-type-mismatch", "A constructor cannot return a value.");
        } else if (mismatch(expected, actual)) error("return-type-mismatch",
          `Return type mismatch in ${fn.name}. Expected ${display(expected)}, got ${display(actual)}.`);
      } else if (node.op === "throw") {
        const t = expression(node.value);
        // LIRA-32: an unknown message could format differently in each target.
        if (t !== "string") error("throw-type-mismatch", `throw expects a string message, got ${display(t)}.`);
      } else if (node.op === "assign" || node.op === "set" || node.op === "update") {
        const target = node.target ?? { kind: "ref", name: node.name };
        if (node.op === "update") {
          if (!["+", "-", "*", "/"].includes(node.operator) || !["ref", "member"].includes(target.kind)) {
            error("unsupported-update", "An update needs +, -, * or / and a name or property target.");
            return;
          }
          // Python spells x /= y as x = _lira_div(x, y), reading the receiver twice.
          if (node.operator === "/" && target.kind === "member" && target.parts.length > 2) {
            error("unsupported-update", "/= on a nested property would read its receiver twice in Python. Use a local.");
          }
        }
        const name = target.name ?? target.parts?.join(".") ?? "index";
        let expected;
        if (target.kind === "member") {
          const { member, type, accessor } = memberPath(target.parts, true, target);
          expected = accessor?.setter ? accessor.setter.params?.[0]?.type : type;
          if (accessor && !accessor.setter) {
            error("immutable-binding", `Cannot assign to ${name}: it has a getter but no setter.`, name);
          } else if (accessor && node.op === "update" && !accessor.getter) {
            error("unresolved-member", `${name} has a setter but no getter, so it cannot be updated.`, name);
          } else if (member && member.kind !== "property" && !accessor) {
            error("immutable-binding", `Cannot assign to ${member.kind} ${name}`, name);
          }
          if (member?.modifiers?.readonly && !(fn.kind === "constructor" && target.parts[0] === "this" && target.parts.length === 2)) {
            error("immutable-binding", "Cannot assign to property " + name, name);
          }
        } else if (target.kind === "index") {
          expected = expression(target);
          // Strings are immutable in both targets (LIRA-66).
          if (family(indexed.get(target)) === "string") error("immutable-binding", "Cannot assign to a string index. Strings are immutable.", name);
        } else {
          const binding = resolve(name);
          expected = binding?.type;
          if (!binding || binding.pending) lookup(name);
        }
        const binding = target.kind === "ref" ? resolve(name) : null;
        if (python && binding?.kind === "variable" && (binding.origin ?? binding) === globals.get(name)) {
          error("unsupported-global-write", "Python requires an explicit global declaration to rebind " + name, name);
        }
        if (binding && !binding.pending && !["variable", "parameter"].includes(binding.kind)) {
          error("immutable-binding", "Cannot assign to " + binding.kind + " " + name, name);
        }
        // LIRA-83: an update reads the target, then evaluates the value.
        const actual = expression(node.op === "update" ? { kind: "binary", op: node.operator, left: target, right: node.value } : node.value);
        checkWrite(name, expected, actual);
        if (binding?.needsInit) flow.assigned.add(binding.needsInit);
        if (target.kind === "member" && inConstructor && target.parts[0] === "this" && target.parts.length === 2) {
          const field = owner.members?.find((m: any) => m.name === target.parts[1] && needsInit(m));
          if (field) flow.assigned.add(field);
        }
        // A write replaces any narrowing. A known non-null value narrows again.
        if (binding && !binding.pending && fn && isNullable(binding.type)) {
          const next = { ...binding, origin: binding.origin ?? binding };
          delete next.narrowed;
          if (known(actual) && actual !== "null" && !isNullable(actual)) next.narrowed = binding.type.inner;
          else {
            // A possibly-null write inside a branch widens the name in every enclosing block.
            for (const scope of scopes) {
              const entry = scope.get(name);
              if (entry?.narrowed !== undefined && (entry.origin ?? entry) === next.origin) {
                const wide = { ...entry };
                delete wide.narrowed;
                scope.set(name, wide);
              }
            }
          }
          current.set(name, next);
        }
      } else if (node.op === "super") {
        if (fn?.kind !== "constructor" || !owner?.extends || i !== 0 || nodes !== fn.body) {
          error("invalid-super-call", "call super(...) is only allowed as the first statement of a derived constructor.");
          node.args.forEach(expression);
        } else {
          const ctor = constructorOf(owner.extends);
          if (ctor.unknown || !types.has(owner.extends)) node.args.forEach(expression);
          else checkArgs(ctor.member.params ?? [], node.args, "super");
        }
      } else if (node.op === "call") expression({ ...node, kind: "call" });
      else if (node.op === "await") awaitCall(node.value);
      else if (node.op === "if") {
        condition(node.condition, "if");
        // x != null narrows x in the then branch; x == null narrows the else
        // branch and, when the then branch always exits, the rest of the block.
        const test = node.condition;
        let narrowName = null, positive = false;
        if (test?.kind === "binary" && (test.op === "==" || test.op === "!=")) {
          const [a, b] = [test.left, test.right];
          const ref = a.kind === "ref" && b.kind === "literal" && b.type === "null" ? a
            : b.kind === "ref" && a.kind === "literal" && a.type === "null" ? b : null;
          if (ref) { narrowName = ref.name; positive = test.op === "!="; }
        }
        const binding = narrowName && resolve(narrowName);
        const narrowable = binding && !binding.pending && isNullable(binding.type);
        const narrowed = () => ({ ...binding, origin: binding.origin ?? binding, narrowed: binding.type.inner });
        const narrowScope = () => narrowable ? new Map([[narrowName, narrowed()]]) : new Map();
        const before = flow.assigned;
        flow.assigned = new Set(before);
        ctx.visit(node.then, path + "/then", [...scopes, positive ? narrowScope() : new Map()], fn, members, owner);
        const afterThen = exits(node.then) ? null : flow.assigned;
        flow.assigned = new Set(before);
        const elseScope = positive ? new Map() : narrowScope();
        if (node.else) ctx.visit(node.else, path + "/else", [...scopes, elseScope], fn, members, owner);
        const afterElse = node.else && exits(node.else) ? null : flow.assigned;
        // A branch that always exits does not constrain what follows.
        flow.assigned = !afterThen ? afterElse ?? before : !afterElse ? afterThen
          : new Set([...afterThen].filter((x: any) => afterElse.has(x)));
        // The rest of the block only stays narrowed if the else branch did not
        // write a possibly-null value (LIRA-65).
        if (narrowable && !positive && exits(node.then) && fn && elseScope.get(narrowName)?.narrowed !== undefined) {
          current.set(narrowName, narrowed());
        }
      } else if (node.op === "try") {
        // D090: any statement of the try body may be the one that fails, so
        // the catch and finally bodies only rely on what held before it.
        if (!fn) error("invalid-try", "try is only allowed in the body of a function, method, accessor or constructor.");
        widenLoopWrites([node.body, node.catch?.body ?? [], node.finally ?? []], scopes);
        const before = flow.assigned;
        flow.assigned = new Set(before);
        ctx.visit(node.body, path + "/body", [...scopes, new Map()], fn, members, owner);
        const afterTry = exits(node.body) ? null : flow.assigned;
        let after = afterTry ?? before;
        if (node.catch) {
          const caught = new Map();
          if(Object.hasOwn(node.catch,"pattern"))error("unsupported-catch-pattern","Native catch patterns require checked TypeScript source.");
          const name = node.catch.name;
          if (name) {
            reserved(name, node, path);
            if (python && resolve(name)) error("unsupported-shadow", "Python cannot preserve catch shadowing of " + name, name);
            caught.set(name, { kind: "caught error" });
          }
          flow.assigned = new Set(before);
          ctx.visit(node.catch.body, path + "/catch/body", [...scopes, caught], fn, members, owner);
          const afterCatch = exits(node.catch.body) ? null : flow.assigned;
          after = !afterTry ? afterCatch ?? before : !afterCatch ? afterTry
            : new Set([...afterTry].filter((x: any) => afterCatch.has(x)));
        }
        if (node.finally) {
          flow.assigned = new Set(before);
          ctx.visit(node.finally, path + "/finally", [...scopes, Object.assign(new Map(), { finally: true })], fn, members, owner);
          after = new Set([...after, ...flow.assigned]);
        }
        flow.assigned = after;
      } else if (node.op === "break" || node.op === "continue") {
        // D090: Python 3.14 warns when break or continue leaves a finally block.
        const loop = scopes.findLastIndex((scope: any) => scope.loop), fin = scopes.findLastIndex((scope: any) => scope.finally);
        if (fin > loop) error("unsupported-finally-exit", `${node.op} cannot leave a finally block. Python 3.14 warns about it and the result is easy to misread.`);
      } else if (node.op === "while") {
        widenLoopWrites(node.body, scopes);
        condition(node.condition, "while");
        const before = flow.assigned;
        flow.assigned = new Set(before);
        ctx.visit(node.body, path + "/body", [...scopes, loopScope(new Map())], fn, members, owner);
        flow.assigned = before; // the body may not run
      } else if (node.op === "for") {
        const iterable = expression(node.iterable);
        widenLoopWrites(node.body, scopes);
        const f = family(iterable);
        if (isNullable(iterable)) error("nullable-access", "The loop collection can be null. Check it with != null first.");
        else if (f === "map") error("unsupported-iteration", "Iterating a map is not portable. TypeScript records are not iterable.");
        else if (known(iterable) && f !== "list" && f !== "string") error("unsupported-iteration", `Cannot iterate ${display(iterable)}.`);
        reserved(node.name, node, path);
        if (python && resolve(node.name)) {
          error("unsupported-shadow", "Python cannot preserve loop shadowing of " + node.name, node.name);
        }
        const loop = new Map([[node.name, { kind: "loop binding", type: f === "string" ? "string" : iterable?.element }]]);
        const before = flow.assigned;
        flow.assigned = new Set(before);
        ctx.visit(node.body, path + "/body", [...scopes, loopScope(loop)], fn, members, owner);
        flow.assigned = before; // the loop may not run

      } else if (node.op === "export") {
        for (const item of node.items) {
          // LIRA-103: a re-export names a binding of another module.
          if (typeof node.source !== "string") lookup(item.name);
          if (item.alias) reserved(item.alias, node, path);
        }
      }
}
