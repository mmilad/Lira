// @ts-nocheck
import { bindingLeaves } from "./binding-leaves.mts";
import { params, value } from "./value.mts";

// The description is intentionally a summary. Code generation never consumes it.
export function describe(ir: any, links: any = []): any {
  const lines = [];
  function visit(n: any, at: any, depth: any): any {
    if (!n) return;
    const say = (s: any) => lines.push("  ".repeat(depth) + s + ".");
    const many = (k: any, d: any) => n[k]?.forEach((item: any, i: any) => visit(item, at + "/" + k + "/" + i, d));
    const nested = (k: any, d: any = depth + 1) => visit(n[k], at + "/" + k, d);
    if (n.op === "opaque" || n.kind === "opaque") {
      if (n.op) say(`Keeps unmodeled ${n.language === "ts" ? "TypeScript" : n.language} ${n.syntax} verbatim`);
    } else if(n.op==="ts.destructuring_assign") {
      say("Keeps native destructuring assignment to existing locals in source order"); nested("value");
    } else if(n.op==="ts.do_while") {
      say("Keeps native do-while body before its condition"); many("body",depth+1); nested("condition");
    } else if(n.op==="ts.for_await_of") {
      say("Keeps native for-await-of sequential async iteration with a local const binding"); nested("iterable"); many("body",depth+1);
    } else if(n.op==="ts.for_in") {
      say("Keeps native for-in enumeration with a local const key"); nested("object"); many("body",depth+1);
    } else if(n.op==="ts.switch") {
      say("Keeps native switch selector and ordered clauses; execution follows matching and fallthrough");
      nested("selector");
      n.caseBlock.clauses.forEach((c: any, i: any) =>{
        const where=at+"/caseBlock/clauses/"+i;
        say(c.kind==="case"?"Case "+value(c.test):"Default clause");
        if(c.kind==="case")visit(c.test,where+"/test",depth+1);
        c.body.forEach((s: any, j: any) =>visit(s,where+"/body/"+j,depth+1));
      });
    } else if(n.op==="ts.switch_break") {
      say("Leaves the owning switch");
    } else if(n.op==="ts.lexical_block") {
      say("Runs a standalone lexical block"); many("body",depth+1);
    } else if(n.op==="ts.namespace") {
      say("Keeps native namespace "+n.name+" with ordered members");many("body",depth+1);
    } else if(n.op==="ts.variable_group") {
      say("Declares an ordered native " + n.mode + " group"); many("declarations",depth+1);
    } else if(n.op==="ts.nested_function") {
      say("Declares ordinary nested function " + n.name + params(n)); many("body",depth+1);
    } else if(n.op==="ts.computed_member") {
      say("Keeps native computed " + n.memberKind + " with unknown member identity"); nested("key"); nested("init"); many("body",depth+1);
    } else if (n.op === "define") {
      const flags = Object.keys(n.modifiers).sort().join(" ");
      const subject = [flags, n.kind, n.name + (n.params ? params(n) : "")].filter(Boolean).join(" ");
      if(n.nativeDefaultFunctionText)say("Defines native default function "+n.name+params(n)+" with its local name distinct from the default export");
      else if(n.nativeDefaultClassText)say("Defines native default class "+n.name+" with its local name distinct from the default export");
      else if(n.nativeConstGenericText)say("Defines native const generic function "+n.name+params(n));
      else if(n.nativeAsyncGeneratorText)say("Defines native async generator "+n.name+params(n));
      else say("Defines " + subject + (n.init ? " as " + value(n.init) : ""));
      nested("init"); many("members", depth + 1); many("body", depth + 1);
    } else if(n.kind==="ts.generator_expression") {
      say("Keeps native generator expression "+params(n));many("body",depth+1);
    } else if(n.kind==="ts.yield") {say(n.delegate?"Contains native delegated yield syntax":"Contains native yield syntax");nested("expr");
    } else if(n.kind==="ts.native_callable") {
      say("Keeps native "+(n.async?"async ":"")+(n.form==="arrow"?"lexical arrow":"ordinary function expression")+" "+params(n));nested("expression");many("body",depth+1);
    } else if(n.kind==="ts.iife") {say("Contains an immediate callable expression and ordered argument syntax");nested("callee");many("args",depth+1);
    } else if(n.kind==="ts.iife_chain") {say("Keeps immediate callable access chain syntax");nested("base");n.segments.forEach((s: any, i: any) =>{if(s.segment==="element")visit(s.index,at+"/segments/"+i+"/index",depth+1);if(s.segment==="call")s.args.forEach((a: any, k: any) =>visit(a,at+"/segments/"+i+"/args/"+k,depth+1));});
    } else if(n.kind==="ts.await") {say("Contains native await syntax");nested("expr");
    } else if (n.kind === "lambda") {
      const captures = links.filter((l: any) => l.capture && l.at.startsWith(at + "/") &&
        !l.binding.startsWith(at + "/")).map((l: any) => l.name);
      const unique = [...new Set(captures)];
      if (unique.length) say("Captures " + unique.join(", "));
      say("When called " + params(n) + (n.expression ? ", returns " + value(n.expression) : ", runs the following body"));
      nested("expression"); many("body", depth + 1);
    } else if (n.op === "set" || n.op === "assign") {
      say("Writes " + value(n.value) + " to " + (n.name ?? value(n.target)));
      nested("value");
    } else if (n.op === "update") {
      say(`Updates ${value(n.target)} with ${n.operator} ${value(n.value)}`);
      nested("value");
    } else if (n.op === "return" || n.op === "throw" || n.op === "ts.throw") {
      say((n.op === "return" ? "Returns" : "Throws") + (n.value ? " " + value(n.value) : ""));
      nested("value");
    } else if (n.op === "if") {
      say("Tests " + value(n.condition));
      nested("condition");
      say("If true"); many("then", depth + 1);
      if (n.else) { say("Otherwise"); many("else", depth + 1); }
    } else if (n.op === "break" || n.op === "continue") {
      say(n.op === "break" ? "Leaves the loop" : "Continues with the next iteration");
    } else if (n.op === "try") {
      say("Tries the following");
      many("body", depth + 1);
      if (n.catch) {
        say("If it fails" + (n.catch.name ? ", as " + n.catch.name : ""));
        n.catch.body.forEach((item: any, i: any) => visit(item, at + "/catch/body/" + i, depth + 1));
      }
      if (n.finally) { say("Finally, in every case"); many("finally", depth + 1); }
    } else if (n.op === "while") {
      say("Repeats while " + value(n.condition));
      nested("condition"); many("body", depth + 1);
    } else if (n.op === "ts.interface") {
      say("Declares a native interface " + n.name + " (type only)");
    } else if (n.op === "ts.type_alias") {
      say("Declares a native type alias " + n.name + " (type only)");
    } else if (n.op === "ts.signature") {
      // LIRA-113 (D111): types only; it runs nothing.
      say("Declares a signature of " + n.name + params(n) + " without a body");
    } else if ((n.op === "ts.expression" || n.op === "ts.operator_statement" || n.op === "ts.native_expression_statement")) {
      say("Evaluates " + value(n.value)); nested("value");
    } else if (n.op === "ts.for_of") {
      say("Iterates over " + value(n.iterable) + " binding " +
        bindingLeaves(n.pattern, "").map((l: any) => l.name).join(", "));
      nested("iterable"); many("body", depth + 1);
    } else if (n.op === "ts.for") {
      // LIRA-111 (D108): a C-style loop, described clause by clause.
      say("Loops" + (n.condition ? " while " + value(n.condition) : " until it is left"));
      if (n.init.length) { say("First"); many("init", depth + 1); }
      nested("condition");
      say("Each time"); many("body", depth + 1);
      if (n.update.length) { say("Then, before testing again"); many("update", depth + 1); }
    } else if (n.op === "for") {
      say("Iterates over " + value(n.iterable) + " as " + n.name);
      nested("iterable"); many("body", depth + 1);
    } else if (n.op === "ts.side_effect_import") {
      say("Imports " + n.source + " for side effects");
    } else if (n.op === "import" || n.op === "export") {
      say(n.op === "import" ? "Imports from " + n.source : "Exports " + (n.style === "star" ? "everything" : n.style === "namespace" ? "the namespace " + n.namespace.name : n.items.map((i: any) => i.name).join(", ")) + (typeof n.source === "string" ? " from " + n.source : ""));
    } else {
      if (n.op === "call") say("Calls " + value({ ...n, kind: "call" }));
      if (n.op === "super") say("Runs the base constructor with " + (n.args.length ? n.args.map(value).join(", ") : "no arguments"));
      if (n.op === "await") say("Calls " + value(n.value) + " and waits for its result");
      if (n.op && n.op !== "call" && n.op !== "super" && n.op !== "await" && !n.kind) throw Error("Unknown statement " + n.op);
      for (const k of ["left", "right", "expr", "receiver", "index", "target", "base"]) nested(k, depth);
      if (n.op === "await") nested("value", depth);
      many("args", depth); many("elements", depth);
      // LIRA-118: lambdas inside a chain's indices and arguments are described too.
      if (n.kind === "ts.chain") n.segments.forEach((s: any, i: any) => {
        if (s.segment === "element") visit(s.index, at + "/segments/" + i + "/index", depth);
        if (s.segment === "call") s.args.forEach((x: any, k: any) => visit(x, at + "/segments/" + i + "/args/" + k, depth));
      });
    }
  }
  ir.body.forEach((n: any, i: any) => visit(n, "/body/" + i, 0));
  return lines.join("\n");
}
