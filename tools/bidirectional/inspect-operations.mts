// @ts-nocheck
import { bindingLeaves } from "./binding-leaves.mts";
import { params, value, segment } from "./value.mts";
import { isStrictGroupedExpression, strictDefaultExpressionProfile } from "./native-projections.mts";

// Facts describe syntax and lexical ownership, never a guess about a role.
// Each nested callable gets its own scope, even when passed as an argument.
export function operations(ir: any): any {
  const events = [];
  // LIRA-85: reads, calls and constructions of environment-provided names.
  const externals = new Set((ir.module?.externals ?? []).map((x: any) => x.name));
  // LIRA-87: an argument that is a parameter or receiver path is forwarded.
  let inputs = new Set();
  const forwards = (arg: any, at: any) => {
    const root = arg?.kind === "ref" ? arg.name : arg?.kind === "member" ? arg.parts[0] : null;
    if (root !== null && (root === "this" || inputs.has(root))) events.push({ action: "forward", name: value(arg), at, scope: currentScope });
  };
  const inputNames = (n: any) => n.params.flatMap((p: any) => p.pattern
    ? bindingLeaves(p.pattern, "").map((l: any) => l.name) : p.name ? [p.name] : []);
  // The shared forwarding model lacks native block TDZ/hoisting. A new
  // native group can shadow an input even before the declaration executes.
  // Conservatively suppress forwarding of those names in this callable.
  function withoutNativeShadows(names: any,n: any,native: any=false): any {
    const out=new Set(names);
    function walk(v: any): any {
      if(!v||typeof v!=="object")return;
      if(v.op==="ts.variable_group")for(const d of v.declarations)out.delete(d.name);
      if(v.op==="ts.nested_function"){out.delete(v.name);return;}
      // Native lexical TDZ/block or loop declarations can shadow an input
      // before their declaration is visited. Suppress conservatively in new
      // native contexts; catch binders are scoped locally in the try visitor.
      if(native&&v.op==="define"&&!v.params&&["variable","constant"].includes(v.kind))out.delete(v.name);
      if(native&&v.op==="for")out.delete(v.name);
      if(native&&v.op==="ts.for_of")for(const d of bindingLeaves(v.pattern,""))out.delete(d.name);
      if(v.kind==="lambda"||v.kind==="ts.native_callable"||v.kind==="ts.generator_expression"||(v.op==="define"&&v.params))return;
      for(const child of Object.values(v))walk(child);
    }
    walk(n.body);return out;
  }
  let currentScope = "";
  const nativeScopes=new Set();
  const inNativeScope=(scope: any) =>[...nativeScopes].some((p: any) =>scope===p||scope.startsWith(p+"/"));
  // LIRA-118 (D117): a native chain in evaluation order: the base once, then
  // each segment (an element's index, a call's arguments) followed by its
  // read or call of the prefix so far. From the first optional segment on,
  // those events carry conditional: true, since a nullish value skips the
  // rest of the chain; nothing claims they run. Arguments of an
  // unconditional call segment are forwarded like other call arguments. As
  // an assignment target, the last segment is the write, not a read.
  function chain(n: any, at: any, scope: any, target: any = false): any {
    visit(n.base, at + "/base", scope);
    currentScope = scope;
    const root = n.base.kind === "ref" ? n.base.name : null;
    let prefix = n.base.kind === "ts.chain" ? "(" + value(n.base) + ")" : value(n.base);
    let conditional = false;
    n.segments.forEach((s: any, i: any) => {
      const where = at + "/segments/" + i;
      conditional ||= s.optional === true;
      // Events of an index or arguments after an optional segment may be skipped too.
      const from = events.length;
      if (s.segment === "element") visit(s.index, where + "/index", scope);
      if (s.segment === "call") s.args.forEach((arg: any, k: any) => {
        visit(arg, where + "/args/" + k, scope);
        currentScope = scope;
        if (!conditional) forwards(arg, where + "/args/" + k);
      });
      if (conditional) for (const e of events.slice(from)) if(e.scope===scope)e.conditional = true;
      currentScope = scope;
      prefix += segment(s);
      if (s.segment === "non-null" || (target && i === n.segments.length - 1)) return;
      events.push({ action: s.segment === "call" ? "call" : "read", name: prefix, at: where, scope,
        ...(root !== null && externals.has(root) ? { external: true } : {}), ...(conditional ? { conditional: true } : {}) });
    });
  }
  function visit(n: any, at: any, scope: any): any {
    if (!n) return;
    currentScope = scope;
    const event = (action: any, name: any) => events.push({ action, name, at, scope,
      ...(["read", "call", "construct"].includes(action) && externals.has(String(name).split(/[.[(]/)[0]) ? { external: true } : {}) });
    const child = (key: any) => visit(n[key], at + "/" + key, scope);
    const list = (key: any) => n[key]?.forEach((item: any, i: any) => visit(item, at + "/" + key + "/" + i, scope));
    const args = (key: any) => n[key]?.forEach((item: any, i: any) => { visit(item, at + "/" + key + "/" + i, scope); currentScope = scope; forwards(item, at + "/" + key + "/" + i); });
    const saved = inputs;
    const bindings = () => {
      const patterns=n.params.some((p: any) =>p.pattern);
      const defaultProfile=ir.module?.tsTrivia?.exprSyntax===strictDefaultExpressionProfile;
      n.params.forEach((p: any, i: any) =>{
        if(p.pattern)visit(p,at+"/params/"+i,scope);
        else if(p.default){
          const nativeDefault=defaultProfile&&isStrictGroupedExpression(p.default);
          if(!patterns&&!nativeDefault)return;
          const from=events.length;visit(p.default,at+"/params/"+i+"/default",scope);
          // Defaults run only for omitted or undefined arguments. Preserve
          // prior fact behavior for old profiles and unrelated defaults.
          if(nativeDefault)for(const e of events.slice(from))if(e.scope===scope)e.conditional=true;
        }
      });
    };
    switch (n.op === "define" ? "define" : n.kind ?? n.op) {
      case "ts.namespace":
        events.push({action:"namespace",name:n.name,at,scope,syntactic:true});scope=at;nativeScopes.add(scope);inputs=new Set();list("body");inputs=saved;break;
      case "ts.variable_group": list("declarations"); break;
      case "ts.nested_function":
        event("function",n.name);
        scope=at; inputs=withoutNativeShadows(inputNames(n),n,inNativeScope(scope)); bindings(); list("body"); inputs=saved; break;
      case "ts.computed_member":
        // Syntactic key, not an actual evaluated property name or target.
        child("key");
        if(n.params){scope=at;inputs=withoutNativeShadows(inputNames(n),n,inNativeScope(scope));bindings();list("body");inputs=saved;}
        else if(n.init)visit(n.init,at+"/init",at);
        break;
      case "define":
        event(n.kind, n.name);
        // A local that shadows an input ends forwarding of that name for the
        // rest of the callable: facts may miss a forward but never invent one.
        if (!n.params && inputs.has(n.name)) { inputs = new Set(inputs); inputs.delete(n.name); }
        if (n.params) {
          scope = at;
          if(n.nativeGeneratorText||n.nativeAsyncGeneratorText)nativeScopes.add(scope);
          inputs = withoutNativeShadows(inputNames(n),n,inNativeScope(scope));
          bindings();
        }
        const start=events.length;
        child("init"); list("members"); list("body");
        // Async-generator body events describe syntax, not eager execution.
        if(n.nativeAsyncGeneratorText)for(const e of events.slice(start))if(e.scope===scope)e.syntactic=true;
        if (n.params) inputs = saved;
        break;
      case "ts.generator_expression":
        event("function",n.name??"anonymous");scope=at;nativeScopes.add(scope);inputs=withoutNativeShadows(inputNames(n),n,true);bindings();list("body");inputs=saved;break;
      case "ts.yield": child("expr");events.push({action:"yield",name:n.expr?value(n.expr):"",at,scope,syntactic:true});break;
      case "ts.native_callable":
        // Syntactic callable scope only; invocation and suspension timing are
        // not inferred. Do not mix deferred body events into the outer scope.
        event(n.form==="arrow"?"lambda":"function",n.form==="arrow"?"lexical":n.name??"anonymous");
        scope=at;nativeScopes.add(scope);inputs=withoutNativeShadows(n.form==="arrow"?[...inputs,...inputNames(n)]:inputNames(n),n,true);bindings();
        if(n.expression)child("expression");else list("body");inputs=saved;break;
      case "ts.iife": child("callee");list("args");break;
      case "ts.iife_chain":
        child("base");n.segments.forEach((s: any, i: any) =>{
          if(s.segment==="element")visit(s.index,`${at}/segments/${i}/index`,scope);
          if(s.segment==="call")s.args.forEach((a: any, k: any) =>visit(a,`${at}/segments/${i}/args/${k}`,scope));
        });break;
      case "ts.await": child("expr");events.push({action:"await",name:value(n.expr),at,scope,syntactic:true});break;
      case "lambda":
        event("lambda", "lexical");
        scope = at;
        // A lambda's own parameters join the captured ones; captures stay inputs.
        inputs = withoutNativeShadows([...inputs, ...inputNames(n)],n,inNativeScope(scope));
        bindings();
        if (n.expression) {
          child("expression");
          event("return", "expression");
        } else list("body");
        inputs = saved;
        break;
      case "ref": case "member": event("read", value(n)); break;
      case "literal": break;
      // D059: opaque text is not analyzed, so it reports no reads or writes.
      case "opaque": event("opaque", n.language + "." + n.syntax); break;
      case "call":
        child("callee"); args("args"); event("call", value(n.callee)); break;
      // LIRA-29: the receiver runs first, then the arguments, then the call.
      case "invoke":
        child("receiver"); args("args"); event("call", value(n.receiver) + "." + n.name); break;
      case "super": args("args"); event("call", "super"); break;
      // LIRA-31: the call runs first, then the caller suspends until it settles.
      case "await": {
        const call = n.op ? n.value : n.expr;
        child(n.op ? "value" : "expr");
        event("await", call.kind === "invoke" ? value(call.receiver) + "." + call.name : value(call.callee));
        if(inNativeScope(scope))events.at(-1).syntactic=true;
        break;
      }
      case "construct": args("args"); event("construct", n.type); break;
      case "index": child("target"); child("index"); event("read", value(n)); break;
      case "ts.chain": chain(n, at, scope); break;
      case "ts.instantiation": child("target"); break;
      // LIRA-119 (D118): the operand, then the test. typeof of an undeclared
      // name reads nothing at runtime; the read event is syntactic, as
      // everywhere. instanceof may run a custom Symbol.hasInstance; facts do
      // not claim which code runs.
      case "ts.as": case "ts.satisfies": case "ts.angle": case "ts.non_null": child("expr"); break;
      case "ts.new": child("target"); args("args"); event("construct", value(n.target)); break;
      case "ts.typeof": child("expr"); event("typeof", value(n.expr)); break;
      case "ts.instanceof": case "ts.in": child("left"); child("right"); event(n.kind.slice(3), value(n)); break;
      case "ts.nullish": {
        child("left"); const from=events.length; child("right");
        for (const e of events.slice(from)) if(e.scope===scope)e.conditional = true;
        break;
      }
      case "ts.object": n.properties.forEach((p: any, i: any) => {
        const where=at+"/properties/"+i;
        if (p.property === "computed") visit(p.key,where+"/key",scope);
        visit(p.value,where+"/value",scope);
      }); break;
      case "ts.comma": case "ts.binary_operator": child("left"); child("right"); break;
      case "ts.void": case "ts.bitwise_not": case "ts.unary_plus": child("expr"); break;
      // Resolve only the syntax of an lvalue, not its getters, setter or
      // actual storage identity. An ordinary assignment does not read it.
      case "ts.assignment_expression": case "ts.update_expression": {
        const target = n.target;
        if (n.operator !== "=") child("target");
        else if (target.kind === "index") {
          visit(target.target, at+"/target/target",scope); visit(target.index,at+"/target/index",scope);
        } else if (target.kind === "member") event("read",target.parts.slice(0,-1).join("."));
        else if (target.kind === "ts.chain") chain(target,at+"/target",scope,true);
        else if (target.kind === "opaque") child("target");
        const from = events.length;
        child("right"); event("write",value(target));
        if (["&&=","||=","??="].includes(n.operator)) for (const e of events.slice(from)) if(e.scope===scope)e.conditional = true;
        break;
      }
      case "ts.delete": {
        const operand = n.expr;
        if (operand.kind === "index") {visit(operand.target,at+"/expr/target",scope); visit(operand.index,at+"/expr/index",scope);}
        else if (operand.kind === "member") event("read",operand.parts.slice(0,-1).join("."));
        else if (operand.kind === "ts.chain" && ["property","element"].includes(operand.segments.at(-1)?.segment)) chain(operand,at+"/expr",scope,true);
        else if (operand.kind !== "ref") child("expr");
        // No guessed property existence, deletion success or getter read.
        break;
      }
      case "ts.regex_literal": case "ts.bigint_literal": case "ts.signed_number_literal": case "ts.signed_bigint_literal": break;
      case "unary": case "ts.grouped_unary": case "ts.expression_group": child("expr"); break;
      case "binary": case "ts.grouped_binary": {
        child("left"); const from=events.length; child("right");
        // Syntactic RHS events may be skipped. A deferred nested callable
        // owns its own scope rather than inheriting the surrounding branch.
        if(["and","or"].includes(n.op)||["&&","||"].includes(n.operator))for(const e of events.slice(from))if(e.scope===scope)e.conditional=true;
        break;
      }
      case "conditional": case "ts.grouped_conditional": {
        child("condition"); const from=events.length; child("then"); child("else");
        for(const e of events.slice(from))if(e.scope===scope)e.conditional=true;
        break;
      }
      case "template": case "ts.template": list("parts"); break;
      case "record": n.fields.forEach((f: any, i: any) => visit(f.value, at + "/fields/" + i + "/value", scope)); break;
      case "ts.spread": child("expr"); break;
      case "ts.array_hole": break;
      case "list": list("elements"); break;
      case "map": if (n.entries.length) throw Error("Unsupported map entries"); break;
      case "return": case "throw": case "ts.throw": child("value"); event(n.op === "ts.throw" ? "throw" : n.op, n.value ? value(n.value) : ""); break;
      case "ts.destructuring_assign": {
        const from=events.length;child("value");
        const targets=n.pattern.kind==="array"?n.pattern.targets:n.pattern.fields.map((f: any) =>f.target);
        inputs=new Set(inputs);
        targets.forEach((t: any, i: any) =>{
          const path=n.pattern.kind==="array"?at+"/pattern/targets/"+i:at+"/pattern/fields/"+i+"/target";
          events.push({action:"write",name:t.name,at:path,scope,syntactic:true});
          inputs.delete(t.name);
        });
        for(const e of events.slice(from))e.syntactic=true;
        break;
      }
      case "ts.do_while": {
        events.push({action:"do-while",name:value(n.condition),at,scope,syntactic:true});
        inputs=new Set(inputs);
        // The numeric parameter can have changed on a later iteration.
        // Do not infer input forwarding from the schematic body visit.
        for(const s of n.body)if(s.op==="update"&&s.target.kind==="ref")inputs.delete(s.target.name);
        n.body.forEach((s: any, i: any) =>{
          const from=events.length;visit(s,at+"/body/"+i,at);
          for(const e of events.slice(from)){e.syntactic=true;if(i>0)e.conditional=true;}
        });
        // The mandatory body may have changed a formal; keep the filtered
        // inputs for the condition and subsequent statements in this callable.
        const from=events.length;child("condition");
        for(const e of events.slice(from)){e.syntactic=true;e.conditional=true;}
        break;
      }
      case "ts.for_await_of": case "ts.for_in": {
        const field=n.op==="ts.for_await_of"?"iterable":"object";
        const fromIterable=events.length;child(field);
        if(n.op==="ts.for_await_of")for(const e of events.slice(fromIterable))e.syntactic=true;
        events.push({action:n.op==="ts.for_await_of"?"for-await-of":"for-in",name:value(n[field]),at,scope,syntactic:true});
        inputs=new Set(inputs);inputs.delete(n.binding.name);
        const loopScope=at,from=events.length;
        events.push({action:"bind",name:n.binding.name,at:at+"/binding",scope:loopScope,syntactic:true,conditional:true});
        n.body.forEach((s: any, i: any) =>visit(s,at+"/body/"+i,loopScope));
        for(const e of events.slice(from)){e.syntactic=true;e.conditional=true;}
        inputs=saved;
        break;
      }
      case "ts.switch": {
        child("selector");
        events.push({action:"switch",name:value(n.selector),at,scope,syntactic:true});
        const caseScope=at+"/caseBlock";
        for(const [i,c] of n.caseBlock.clauses.entries()){
          const where=caseScope+"/clauses/"+i,from=events.length;
          events.push({action:c.kind==="case"?"case":"default",name:c.kind==="case"?value(c.test):"",at:where,scope:caseScope,syntactic:true,conditional:true});
          if(c.kind==="case")visit(c.test,where+"/test",caseScope);
          c.body.forEach((s: any, j: any) =>visit(s,where+"/body/"+j,caseScope));
          for(const e of events.slice(from)){e.syntactic=true;e.conditional=true;}
        }
        inputs=saved;
        break;
      }
      case "ts.switch_break": events.push({action:"switch-break",name:"",at,scope,syntactic:true,conditional:true});break;
      case "ts.lexical_block": {
        event("block", "");
        scope=at;
        inputs=new Set(inputs);
        list("body");
        inputs=saved;
        break;
      }
      case "if": child("condition"); event("branch", value(n.condition)); list("then"); list("else"); break;
      case "ts.expression": case "ts.operator_statement": case "ts.native_expression_statement": child("value"); break;
      case "ts.binding_parameter": child("default"); child("pattern"); break;
      case "ts.array_pattern": case "ts.object_pattern": list("elements"); break;
      case "ts.hole": break;
      case "ts.binding_element": child("computed"); child("default"); child("target"); break;
      case "ts.binding_name": event("bind", n.name); break;
      case "ts.for_of":
        child("iterable");
        inputs = new Set(inputs);
        for (const leaf of bindingLeaves(n.pattern, "")) inputs.delete(leaf.name);
        event("loop", n.mode); child("pattern"); list("body");
        inputs = saved;
        break;
      case "for": child("iterable"); event("for", n.name); list("body"); break;
      case "break": case "continue": event(n.op, ""); break;
      case "while": child("condition"); event("loop", value(n.condition)); list("body"); break;
      // LIRA-111 (D108): the clauses and body in schematic execution order, once each. The
      // facts do not unroll iterations or claim how often a part runs.
      case "ts.for":
        list("init"); child("condition"); event("loop", n.condition ? value(n.condition) : ""); list("body"); list("update"); break;
      // D090: the try body, then the handler if it failed, then the cleanup.
      case "try":
        event("try", n.catch ? (n.finally ? "catch finally" : "catch") : "finally");
        list("body");
        if (n.catch) {
          if (n.catch.name) event("catch", n.catch.name);
          const beforeCatch=inputs,shadow=!!n.catch.pattern||(inNativeScope(scope)||n.catch.type?.kind==="ts.unknown"||n.catch.type?.kind==="ts.any")&&!!n.catch.name;
          if(shadow){inputs=new Set(inputs);inputs.delete(n.catch.name);}
          if(n.catch.pattern){
            for(const leaf of bindingLeaves(n.catch.pattern,""))inputs.delete(leaf.name);
            visit(n.catch.pattern,at+"/catch/pattern",scope);
          }
          n.catch.body.forEach((item: any, i: any) => visit(item, at + "/catch/body/" + i, scope));
          if(shadow)inputs=beforeCatch;
        }
        list("finally");
        break;
      case "assign": child("value"); event("write", n.name); break;
      case "set":
        if (n.target.kind === "index") {
          visit(n.target.target, at + "/target/target", scope);
          visit(n.target.index, at + "/target/index", scope);
        } else if (n.target.kind === "member") event("read", n.target.parts.slice(0, -1).join("."));
        else if (n.target.kind === "ts.chain") { chain(n.target, at + "/target", scope, true); currentScope = scope; }
        child("value"); event("write", value(n.target)); break;
      // LIRA-83: an update reads its target, then writes it.
      case "update":
        if (n.target.kind === "member") event("read", n.target.parts.slice(0, -1).join("."));
        event("read", value(n.target)); child("value"); event("write", value(n.target)); break;
      case "ts.side_effect_import": event("import", n.source); break;
      case "import": case "export": event(n.op, n.source ?? n.items.map((i: any) => i.name).join(", ")); break;
      // LIRA-113 (D111): a bodyless signature runs nothing and declares no binding.
      case "ts.signature": case "ts.type_alias": case "ts.interface": break;
      default: throw Error("Unknown operation " + (n.kind ?? n.op));
    }
  }
  ir.body.forEach((n: any, i: any) => visit(n, "/body/" + i, ""));
  return events;
}

