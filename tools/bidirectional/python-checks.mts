// @ts-nocheck
// D067. Lezer offsets and Lira spans both count UTF-16 code units.
import { equalData } from "./equal.mts";
import { issue } from "./issues.mts";

export const types = new Map([["float", "number"], ["bool", "boolean"], ["str", "string"],
  ["None", "void"], ["int", "py.int"]]);
export const spelling = new Map([...types].map(([k, v]) => [v, k]));
export const unsupported = Symbol("preserve declaration");
// A parameter or result written without an annotation. Its type is unknown:
// the reader never guesses one. As an opaque py type it keeps Python output
// and blocks TypeScript and Lira (py.syntax.OmittedAnnotation).
export const omitted = () => ({ kind: "opaque", language: "py", syntax: "OmittedAnnotation", text: "" });
export const isOmittedAnnotation =(t: any) => t?.kind === "opaque" && t.language === "py" && t.syntax === "OmittedAnnotation";
export function expect(condition: any): any {
  if (!condition) throw unsupported;
}
export function children(node: any): any {
  const result = [];
  for (let c = node.firstChild; c; c = c.nextSibling) result.push(c);
  return result;
}
// D094: a comment inside brackets is a child of the node around it.
export function hasComment(node: any): any {
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === "Comment" || hasComment(c)) return true;
  return false;
}

// D093 (LIRA-77): Lezer recovers from some input CPython rejects. These
// checks refuse it: indentation and tabs, unterminated strings and bracket
// pairs, decimal literals with leading zeros, and grammar rules Lezer does
// not enforce. Returns { start, message } for the first problem, or null.
export function cpythonChecks(source: any, tree: any): any {
  const width = (ws: any, tab: any) => { let w = 0; for (const c of ws) w = c === "\t" ? (Math.floor(w / tab) + 1) * tab : c === "\f" ? 0 : w + 1; return w; };
  const cmp = (a: any, b: any) => Math.sign(a - b);
  const stack = [[0, 0]];
  let depth = 0, i = 0, lineStart = true, expectIndent = false, last = "";
  const n = source.length;
  while (i < n) {
    if (lineStart) {
      lineStart = false;
      let j = i;
      while (j < n && " \t\f".includes(source[j])) j++;
      // Blank, comment-only and continuation lines do not change indentation.
      if (j >= n || "\r\n#".includes(source[j]) || source.startsWith("\\\n", j) || source.startsWith("\\\r", j)) { i = j; if (j < n && source[j] !== "#") { if (source[j] === "\\") i = j + 1; } continue; }
      const ws = source.slice(i, j), cur = [width(ws, 8), width(ws, 1)], top = stack.at(-1);
      if (cmp(cur[0], top[0]) !== cmp(cur[1], top[1])) return { start: i, message: "inconsistent use of tabs and spaces in indentation" };
      if (expectIndent) {
        if (cur[0] <= top[0]) return { start: j, message: "expected an indented block" };
        stack.push(cur);
      } else if (cur[0] > top[0]) return { start: j, message: "unexpected indent" };
      else {
        while (stack.at(-1)[0] > cur[0]) stack.pop();
        const back = stack.at(-1);
        if (back[0] !== cur[0]) return { start: j, message: "unindent does not match any outer indentation level" };
        if (cmp(cur[1], back[1]) !== 0) return { start: i, message: "inconsistent use of tabs and spaces in indentation" };
      }
      expectIndent = false;
      i = j;
      continue;
    }
    const c = source[i];
    if (c === "#") { while (i < n && !"\r\n".includes(source[i])) i++; continue; }
    if (c === "\\" && "\r\n".includes(source[i + 1] ?? "")) { i += source.startsWith("\r\n", i + 1) ? 3 : 2; continue; }
    if (c === "\r" || c === "\n") {
      i += source.startsWith("\r\n", i) ? 2 : 1;
      if (depth === 0) { lineStart = true; if (last === ":") expectIndent = true; last = ""; }
      continue;
    }
    if (c === "'" || c === '"') {
      const triple = source.startsWith(c.repeat(3), i), close = triple ? c.repeat(3) : c, start = i;
      i += close.length;
      for (;;) {
        if (i >= n) return { start, message: "unterminated string literal" };
        if (source[i] === "\\") { i += source.startsWith("\r\n", i + 1) ? 3 : 2; continue; }
        if (!triple && "\r\n".includes(source[i])) return { start, message: "unterminated string literal" };
        if (source.startsWith(close, i)) { i += close.length; break; }
        i++;
      }
      last = "string";
      continue;
    }
    if (/[0-9]/.test(c) && !/[\w.]/.test(source[i - 1] ?? "")) {
      const m = /^[0-9][0-9_]*(?:\.[0-9_]*)?(?:[eE][+-]?[0-9_]+)?[jJ]?|^0[xXoObB][0-9a-fA-F_]+/.exec(source.slice(i));
      const lit = m[0];
      if (/^0[0-9_]*[1-9]/.test(lit) && /^[0-9_]+$/.test(lit)) return { start: i, message: "leading zeros in decimal integer literals are not permitted" };
      i += lit.length; last = lit; continue;
    }
    if ("([{".includes(c)) depth++;
    if (")]}".includes(c)) { depth--; if (depth < 0) return { start: i, message: "unmatched " + c }; }
    if (!" \t\f".includes(c)) last = c === ":" && depth === 0 ? ":" : /\w/.test(c) ? "word" : c;
    // A string prefix such as rb"..." is part of a word; the quote handles itself next.
    i++;
  }
  if (depth > 0) return { start: n, message: "a bracket was never closed" };
  if (expectIndent) return { start: n, message: "expected an indented block" };
  let found = null;
  const kids = (node: any) => { const out = []; for (let c = node.firstChild; c; c = c.nextSibling) out.push(c); return out; };
  tree.iterate({ enter(node) {
    if (found) return false;
    const parts = kids(node.node).filter((p: any) => p.name !== "Comment"), names = parts.map((p: any) => p.name);
    const fail = (message: any) => { found = { start: node.from, message }; };
    if (node.name === "PrintStatement") return fail("Missing parentheses in call to 'print'");
    if (node.name === "AssignStatement" && names.includes("TypeDef") && names.filter((x: any) => x === "AssignOp").length > 1) return fail("only single target (not tuple) can be annotated");
    if (node.name === "ArgList") {
      const items = parts.slice(1, -1), args = [];
      let cur = [];
      for (const p of items) { if (p.name === ",") { args.push(cur); cur = []; } else cur.push(p); }
      if (cur.length) args.push(cur);
      // Lezer flattens a bare generator into the argument list: no other
      // argument may precede it or follow its last in clause.
      const firstFor = names.indexOf("for"), lastIn = names.lastIndexOf("in");
      if (firstFor > 0 && (names.slice(0, firstFor).includes(",") || (lastIn > firstFor && names.slice(lastIn).includes(","))))
        return fail("Generator expression must be parenthesized");
      if (firstFor > 0) return;
      let keyword = false, doubleStar = false;
      for (const a of args) {
        if (a[0]?.name === "**") doubleStar = true;
        else if (a[0]?.name === "*") { if (doubleStar) return fail("iterable argument unpacking follows keyword argument unpacking"); }
        else if (a[1]?.name === "AssignOp" && source.slice(a[1].from, a[1].to) === "=") keyword = true;
        else if (keyword || doubleStar) return fail("positional argument follows keyword argument");
      }
    }
    if (node.name === "ParamList" && node.node.parent?.name === "FunctionDefinition") {
      let defaulted = false;
      for (let k = 1; k < parts.length - 1; k++) {
        const p = parts[k];
        if (p.name === "*" || p.name === "**") break;
        if (p.name !== "VariableName") continue;
        let m = k + 1;
        if (parts[m]?.name === "TypeDef") m++;
        if (parts[m]?.name === "AssignOp") { defaulted = true; k = m + 1; }
        else if (defaulted) return fail("parameter without a default follows parameter with a default");
      }
    }
    const target = (t: any) => ["VariableName", "MemberExpression"].includes(t.name);
    if (node.name === "UpdateStatement" && !target(parts[0])) return fail("illegal expression for augmented assignment");
    if (node.name === "DeleteStatement") {
      const bad = (t: any) => !(target(t) || ((t.name === "TupleExpression" || t.name === "ArrayExpression" || t.name === "ParenthesizedExpression") && kids(t).every((x: any) => "(),[]".includes(x.name) || !bad(x))));
      if (parts.slice(1).some((t: any) => t.name !== "," && bad(t))) return fail("cannot delete this expression");
    }
  } });
  return found;
}

