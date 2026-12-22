#!/usr/bin/env node
// TypeScript whole-file gate (LIRA-97). Reads the .ts and .mts files given on
// the command line (files or directories), never executes them, and prints
// one JSON line per file:
// - status: "refused" (no IR; errors carry the exact refused range),
//   "opaque" (read, with at least one opaque IR node) or
//   "accepted" (read without opaque IR nodes).
// - directives: every compiler directive with its line and whether it was
//   kept (with the index of its opaque top-level statement) or refused.
// - roundTrip: "equal" when TS -> IR -> TS keeps IR, links and the native
//   diagnostics by canonical identity (compiler.mjs canonicalFingerprint),
//   otherwise the failing check.
// - nativeAst, rawDiagnostics ([code, message, excerpt]) and
//   canonicalDiagnostics are reported separately whenever output was
//   reimported, with the diagnostics that differ (LIRA-98).
// Usage: node tools/ts_directive_gate.mjs <file-or-dir>...
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { roundTrip } from "@mmilad/lira/typescript";
import { ts } from "./bidirectional/platform.mjs";
import { directivePlan } from "./bidirectional/import.mjs";
import { canonicalFingerprint, fingerprint } from "./bidirectional/compiler.mjs";

function countCoverage(ir) {
  let modeledOps = 0, opaqueOps = 0, opaqueExpressions = 0;
  function walk(n) {
    if (!n || typeof n !== "object") return;
    if (n.op === "opaque") opaqueOps++;
    else if (typeof n.op === "string") modeledOps++;
    if (n.kind === "opaque" && n.op !== "opaque") opaqueExpressions++;
    for (const child of Object.values(n)) walk(child);
  }
  walk(ir.body);
  return { modeledOps, opaqueOps, opaqueExpressions };
}

// A source AST shape check, not an execution or a proof of semantics.
// Includes declaration kind, literal contents and raw tagged-template pieces;
// ignores source positions, optional punctuation and ordinary trivia.
function astShape(n) {
  const shape = [n.kind];
  if (typeof n.text === "string" && !ts.isSourceFile(n)) shape.push(n.text);
  if (ts.isTemplateLiteralToken(n)) shape.push(n.rawText);
  if (ts.isVariableDeclarationList(n)) shape.push(n.flags & ts.NodeFlags.BlockScoped);
  ts.forEachChild(n, child => { shape.push(astShape(child)); });
  return shape;
}

function firstShapeDifference(left, right, path = "$") {
  if (Array.isArray(left) && Array.isArray(right)) {
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const differ = firstShapeDifference(left[i], right[i], path + "/" + i);
      if (differ) return differ;
    }
  } else if (left !== right) {
    const brief = value => Array.isArray(value) ? { kind: ts.SyntaxKind[value[0]] } : value ?? null;
    return { path, before: brief(left), after: brief(right) };
  }
  return null;
}

function difference(left, right) {
  const counts = new Map();
  for (const value of right) counts.set(value, (counts.get(value) ?? 0) + 1);
  return left.filter(value => {
    const count = counts.get(value) ?? 0;
    if (!count) return true;
    counts.set(value, count - 1);
    return false;
  }).map(value => JSON.parse(value));
}

export function gate(source) {
  return evaluate(source).report;
}

// The report plus the IR and the checked TypeScript output (null unless the
// round trip passed), for the project gate (LIRA-100).
export function evaluate(source) {
  const file = ts.createSourceFile("input.ts", source, ts.ScriptTarget.ES2022, true);
  const plan = directivePlan(file);
  const line = at => file.getLineAndCharacterOfPosition(at).line + 1;
  const directives = [
    ...plan.accepted.map(d => ({ directive: d.directive, line: line(d.start), start: d.start, end: d.end, status: "kept", statement: d.statement })),
    ...plan.refused.map(d => ({ directive: d.directive, line: line(d.start), start: d.start, end: d.end, status: "refused", message: d.message })),
  ].sort((a, b) => a.start - b.start);
  const r = roundTrip(source);
  const coverage = r.before.ir ? countCoverage(r.before.ir) : null;
  const status = !coverage ? "refused" : coverage.opaqueOps || coverage.opaqueExpressions ? "opaque" : "accepted";
  const native = r.before.diagnostics.map(d => ({ code: d.code, message: d.message, line: line(d.start) }));
  const out = { status, coverage, directives, nativeDiagnostics: native,
    errors: r.before.ir ? [] : r.before.errors.map(({ code, kind, message, start, end }) => ({ code, kind, message, start, end, line: line(start) })) };
  if (r.ok) out.roundTrip = "equal";
  else if (!r.before.ir) out.roundTrip = "not-read";
  else if (!r.after) out.roundTrip = "blocked: " + r.errors.map(e => e.message).join("; ");
  else out.roundTrip = r.errors[0].code;
  if (r.after) {
    // Three separate answers (LIRA-98): the raw AST shape, the raw diagnostic
    // identity [code, message, excerpt] and the canonical diagnostic identity
    // roundTrip uses. Equal canonical diagnostics are not a semantic proof.
    const emitted = ts.createSourceFile("input.ts", r.after.source, ts.ScriptTarget.ES2022, true);
    const differ = firstShapeDifference(astShape(file), astShape(emitted));
    out.nativeAst = differ ? "changed" : "equal";
    if (differ) out.firstNativeAstDifference = differ;
    const located = (list, text) => list.map(d => ({ code: d.code, message: d.message, text: d.text, start: d.start, end: d.end,
      line: text.slice(0, d.start).split("\n").length }));
    for (const [key, fp] of [["rawDiagnostics", fingerprint], ["canonicalDiagnostics", canonicalFingerprint]]) {
      const before = fp(r.before.diagnostics, source), after = fp(r.after.diagnostics, r.after.source);
      const onlyBefore = difference(before, after), onlyAfter = difference(after, before);
      out[key] = onlyBefore.length || onlyAfter.length ? { status: "changed", onlyBefore, onlyAfter } : { status: "equal" };
    }
    if (out.rawDiagnostics.status === "changed") {
      out.rawDiagnostics.before = located(r.before.diagnostics, source);
      out.rawDiagnostics.after = located(r.after.diagnostics, r.after.source);
    }
  }
  return { report: out, ir: r.before.ir, spans: r.before.spans ?? null, code: r.ok ? r.code : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const roots = process.argv.slice(2);
  if (!roots.length) throw Error("Usage: node tools/ts_directive_gate.mjs <file-or-dir>...");
  const skip = new Set(["node_modules", ".git", "dist", "build", "coverage"]);
  const files = [];
  for (const root of roots) {
    (function walk(full) {
      if (statSync(full).isDirectory()) {
        for (const name of readdirSync(full).sort()) if (!skip.has(name)) walk(path.join(full, name));
      } else if (/\.m?ts$/.test(full) && !/\.d\.m?ts$/.test(full)) files.push(full);
    })(root);
  }
  for (const full of files) console.log(JSON.stringify({ file: full, ...gate(readFileSync(full, "utf8")) }));
}
