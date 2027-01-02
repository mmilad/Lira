// @ts-nocheck
import { ts } from "./platform.mts";
import { kindName } from "./ts-syntax-kind.mts";

const K = ts.SyntaxKind;
// LIRA-97: source directives as the compiler itself finds them, never by
// matching string, template or ordinary comment content. The compiler's
// scanner records @ts-ignore and @ts-expect-error comments
// (file.commentDirectives) and its pragma table records leading-comment
// pragmas such as /// <reference>, @ts-nocheck, @ts-check, amd-* and @jsx*
// (file.pragmas). Both are internal fields of the pinned TypeScript 5.9.3
// (compiler.mjs refuses any other version); an absent field means none.
// Source map comments have no compiler meaning but locate the generated
// file for tools; they are found among real comment tokens only.
const SOURCE_MAP_COMMENT = /^\/[/*][#@][ \t]*source(?:Mapping)?URL=/;
const EXPECT_ERROR = ts.CommentDirectiveType?.ExpectError ?? 0;
function commentsOf(file: any): any {
  const text = file.text, found = new Map();
  const add = (list: any) => list?.forEach((c: any) => found.set(c.pos, c));
  (function visit(n: any): any {
    if (n.kind >= K.FirstJSDocNode && n.kind <= K.LastJSDocNode) return;
    if (n.kind <= K.LastToken) { add(ts.getLeadingCommentRanges(text, n.pos)); add(ts.getTrailingCommentRanges(text, n.end)); return; }
    for (const c of n.getChildren(file)) visit(c);
  })(file);
  return [...found.values()];
}
// Sorted real compiler comment tokens for the strict native trivia profile.
export const compilerComments = (file: any): any[] => commentsOf(file).sort((a: any, b: any) =>a.pos-b.pos||a.end-b.end);
// The pinned compiler alone decides whether a block comment is JSDoc and
// which syntax node receives each ordered documentation token. EOF and nested
// owners are returned as real compiler nodes, not guessed declaration paths.
export function compilerDocAttachments(file: any): any {
  const found=[];
  function walk(n: any): any{for(const [ordinal,d] of (n.jsDoc??[]).entries())found.push({start:d.getStart(file),end:d.end,node:n,ordinal});ts.forEachChild(n,walk);}
  walk(file);return found;
}

// The existing first-line module marker is reserved writer metadata.
export const moduleMarker = (source: any) => /^\/\/ module ([A-Za-z_]\w*)[ \t]*(?:\r?\n|$)/.exec(source);
const commentKind = (text: any, start: any) => text.startsWith("//", start) ? "SingleLineCommentTrivia" : "MultiLineCommentTrivia";
export function sourceDirectives(file: any): any {
  const text = file.text, out = [];
  const shebang = ts.getShebang(text);
  if (shebang) out.push({ directive: "shebang", kind: "ShebangTrivia", start: 0, end: shebang.length });
  for (const [name, value] of file.pragmas ?? []) {
    for (const p of [value].flat()) out.push({ directive: name, kind: commentKind(text, p.range.pos), start: p.range.pos, end: p.range.end });
  }
  for (const d of file.commentDirectives ?? []) {
    out.push({ directive: d.type === EXPECT_ERROR ? "ts-expect-error" : "ts-ignore", kind: commentKind(text, d.range.pos), start: d.range.pos, end: d.range.end });
  }
  for (const c of commentsOf(file)) {
    if (SOURCE_MAP_COMMENT.test(text.slice(c.pos, c.end))) out.push({ directive: "source-map", kind: kindName(c.kind), start: c.pos, end: c.end });
  }
  return out.sort((a: any, b: any) => a.start - b.start || a.end - b.end);
}

// The checker applies @ts-ignore and @ts-expect-error to the first later line
// that is neither blank nor a // comment line, counting from the line where
// the directive ends (checker markPrecedingCommentDirectiveLine). Returns the
// end of that line's content, or the directive's end when no line follows.
function governedEnd(file: any, end: any): any {
  const starts = file.getLineStarts(), text = file.text;
  for (let line = file.getLineAndCharacterOfPosition(end).line + 1; line < starts.length; line++) {
    const raw = text.slice(starts[line], starts[line + 1] ?? text.length);
    const trimmed = raw.trim();
    if (trimmed !== "" && !/^\s*\/\/.*$/.test(trimmed)) return starts[line] + raw.trimEnd().length;
  }
  return end;
}

// A @ts-ignore or @ts-expect-error comment keeps its exact meaning when it
// and the line it governs lie inside the text of one top-level statement:
// that statement is then kept opaque with its exact text, so the directive
// governs the same code in the output. Every other directive (file pragmas,
// a shebang, source map comments, a directive in leading trivia or one that
// governs code outside its statement) cannot be kept and is refused at its
// own range. Returns the statements to keep opaque and the refusals.
export function directivePlan(file: any): { keep: Set<any>; accepted: any[]; refused: any[] } {
  const keep = new Set(), refused: any[] = [], accepted: any[] = [];
  for (const d of sourceDirectives(file)) {
    if (d.directive === "ts-ignore" || d.directive === "ts-expect-error") {
      const governs = governedEnd(file, d.end);
      const owner = file.statements.find((n: any) => n.getStart() <= d.start && governs <= n.end);
      if (owner) { keep.add(owner); accepted.push({ ...d, statement: file.statements.indexOf(owner) }); continue; }
      refused.push({ ...d, message: `// @${d.directive} must lie, with the line it governs, inside one top-level statement to be kept` });
      continue;
    }
    const what = d.directive === "shebang" ? "A shebang line" : d.directive === "source-map" ? "A source map comment" : `The ${d.directive} pragma`;
    refused.push({ ...d, message: `${what} cannot be kept in its position; source directives are outside the supported TypeScript subset` });
  }
  return { keep, accepted, refused };
}
