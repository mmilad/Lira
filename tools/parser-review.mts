// Line orchestration for authored Lira: indent tree, diagnostics, spans.
import { checkBindings } from "./lira_semantics.mjs";
import { issue, indentWidth } from "./parser-helpers.mts";
import { reviewFlowLine } from "./parser-flow-lines.mts";
import { reviewStatementLine } from "./parser-stmt-lines.mts";
import { reviewDeclLine } from "./parser-decl-lines.mts";
import { lineSpans } from "./parser-spans.mts";

export function reviewSource(text: any) {
  const issues: any[] = [];
  let module: any = null;
  const body: any[] = [];
  const stack: any[] = [];
  const locations = new WeakMap();
  const counters = { imp: 0, exp: 0, stmt: 0 };

  const lines = text.split(/\r?\n/);
  for (let idx = 1; idx <= lines.length; idx += 1) {
    const raw = lines[idx - 1];
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (raw.includes("\t")) {
      issues.push(issue("tabs are not allowed; use spaces", ["D005"], idx));
      continue;
    }

    const indent = indentWidth(raw);
    const line = raw.trim();
    // D090: catch and finally continue a try at the same indent, like else.
    const catchMatch = /^catch(?:\s+([A-Za-z_]\w*))?$/.exec(line);
    const isElse = line === "else" || line === "finally" || !!catchMatch;

    if (isElse) {
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
    } else {
      while (stack.length && indent <= stack[stack.length - 1].indent) stack.pop();
    }

    const scope = stack.length ? stack[stack.length - 1].scope : "module";
    const owner = stack.length ? stack[stack.length - 1].node : null;
    const state = { issues, module, body, stack, locations, counters, idx, indent, line, scope, owner, catchMatch, isElse };

    if (reviewFlowLine(state) || reviewDeclLine(state) || reviewStatementLine(state)) {
      module = state.module;
      continue;
    }

    issues.push(issue(`unsupported keyword statement: ${line}`, ["keyword-dsl-v0"], idx));
  }

  if (!module) issues.push(issue("missing module header", ["keyword-dsl-v0"]));

  // Check structural errors before resolving names.
  function walk(nodes: any, inInterface: any = false) {
    for (const n of nodes || []) {
      if (n.op === "define" && n.kind === "interface") {
        for (const m of n.members || []) {
          if (m.kind === "method" && m.body !== null && m.body !== undefined) {
            issues.push(
              issue("interface methods must not have bodies", ["F7"], null),
            );
          }
          if (m.kind === "constructor") {
            issues.push(issue("constructor is invalid inside interface", ["F7"], null));
          }
        }
        walk(n.members, true);
      } else if (n.op === "define" && (n.kind === "class" || n.kind === "interface")) {
        walk(n.members, n.kind === "interface");
      } else if (n.op === "define" && Array.isArray(n.body)) {
        walk(n.body, inInterface);
      }
    }
  }
  walk(body);
  if (!issues.length) checkBindings(body, (node: any, path: any, code: any, message: any, token: any) => {
    if (!node) {
      issues.push(issue(message, ["D046"], 1, { code, severity: "error", path }));
      return;
    }
    const line = locations.get(node);
    const raw = lines[line - 1];
    const words = raw.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*/g);
    const match = token && Array.from(words).find((m: any) => m[0] === token || m[0].startsWith(token + "."));
    const column = code === "return-type-mismatch" && node.value
      ? raw.match(/^\s*return\s+/)[0].length + 1
      : (match?.index ?? indentWidth(raw)) + 1;
    const rules = code === "return-type-mismatch" ? ["F1", "D043"]
      : code === "immutable-binding" ? ["F2", "D020"]
      : ["unresolved-name", "uninitialized-name", "duplicate-name", "unsupported-shadow", "unsupported-global-write"].includes(code)
        ? ["D046"] : ["D053"];
    const endColumn = match ? column + token.length : raw.trimEnd().length + 1;
    issues.push(issue(message, rules, line, { code, severity: "error", path, column, endColumn }));
  }, { externals: module?.externals });

  if (issues.length) {
    return {
      legal: false,
      issues,
      toDict: () => ({ legal: false, issues: issues.map((i: any) => i.toDict()) }),
    };
  }
  return { legal: true, ir: { module, body }, issues: [], spans: lineSpans(text, body, locations),
    toDict: () => ({ legal: true, ir: { module, body } }) };
}
