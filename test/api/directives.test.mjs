// LIRA-97: TypeScript source directives are found by the compiler (comment
// directives, pragmas, shebang, real comment tokens), never by matching the
// text of strings or ordinary comments. A @ts-ignore or @ts-expect-error that
// lies with its governed line inside one top-level statement is kept by
// keeping that statement as exact opaque text; every other directive is
// refused at its own range.
import test from "node:test";
import assert from "node:assert/strict";
import { parse, roundTrip } from "@mmilad/lira/typescript";
import { gate } from "../../tools/ts_directive_gate.mjs";

const read = source => parse({ from: "ts", source });
const lineOf = (source, at) => source.slice(0, at).split("\n").length;
const refusals = (source) => {
  const r = read(source);
  assert.equal(r.ir, null, source);
  return r.issues.filter(i => i.blocking).map(i => [i.code, i.kind, source.slice(i.start, i.end)]);
};

// Shaped like Immer's get() in src/utils/common.ts: the directive suppresses
// an implicit-any index error on the next line.
const IGNORED = "export function get(thing: Map<string, number> | object, prop: string): any {\n" +
  "  // @ts-ignore\n" +
  "  return thing instanceof Map ? thing.get(prop) : thing[prop]\n" +
  "}\n" +
  "export function twice(x: number): number {\n  return x * 2\n}\n";

test("a @ts-ignore inside a declaration keeps that declaration opaque and its siblings modeled", () => {
  const r = read(IGNORED);
  assert.ok(r.ir, JSON.stringify(r.issues));
  const [get, twice] = r.ir.body;
  assert.deepEqual([get.op, get.syntax], ["opaque", "FunctionDeclaration"]);
  assert.equal(get.text, IGNORED.slice(0, IGNORED.indexOf("}\n") + 1));
  assert.deepEqual([twice.op, twice.kind, twice.name], ["define", "function", "twice"]);
  assert.deepEqual(r.spans["/body/0"], { start: 0, end: get.text.length });
  const trip = roundTrip(IGNORED);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.match(trip.code, /\n  \/\/ @ts-ignore\n  return thing instanceof Map/);
  // The directive matters: without it the governed line has a native error.
  const governed = lineOf(IGNORED, IGNORED.indexOf("return thing"));
  assert.ok(!trip.before.diagnostics.some(d => lineOf(IGNORED, d.start) === governed));
  const bare = IGNORED.replace("  // @ts-ignore\n", "");
  const bareTrip = roundTrip(bare);
  assert.ok(bareTrip.before.diagnostics.some(d => lineOf(bare, d.start) === governed - 1), JSON.stringify(bareTrip.before.diagnostics));
  const g = gate(IGNORED);
  assert.equal(g.status, "opaque");
  assert.deepEqual(g.directives.map(d => [d.directive, d.line, d.status, d.statement]), [["ts-ignore", 2, "kept", 0]]);
  assert.equal(g.roundTrip, "equal");
});

test("@ts-expect-error keeps native diagnostics, including an unused directive, and skips blank and comment lines", () => {
  const used = "export function f(): number {\n  // @ts-expect-error\n\n  // why\n  return \"no\"\n}\n";
  const unused = "export function f(): number {\n  // @ts-expect-error\n  return 1\n}\n";
  for (const source of [used, unused]) {
    const g = gate(source);
    assert.equal(g.status, "opaque", source);
    assert.deepEqual(g.directives.map(d => [d.directive, d.status]), [["ts-expect-error", "kept"]], source);
    assert.equal(g.roundTrip, "equal", source);
  }
  assert.deepEqual(gate(used).nativeDiagnostics, []);
  assert.deepEqual(gate(unused).nativeDiagnostics, [{ code: 2578, message: "Unused '@ts-expect-error' directive.", line: 2 }]);
});

test("strings, templates and ordinary comments that mention directives stay modeled", () => {
  const source = "export function f(): string {\n" +
    "  // see @ts-ignore in the handbook; not a directive\n" +
    "  /// <reference path=\"x\" /> is an ordinary comment after the first statement\n" +
    "  // @ts-nocheck is only a pragma at the start of the file\n" +
    "  return \"// @ts-ignore #! //# sourceMappingURL=x.js.map @jsx h\"\n" +
    "}\n" +
    "export function g(): string {\n  return `\n// @ts-expect-error\n//# sourceMappingURL=y`\n}\n";
  const r = read(source);
  assert.ok(r.ir, JSON.stringify(r.issues));
  assert.deepEqual(r.ir.body.map(n => n.op), ["define", "define"]);
  assert.deepEqual(r.ir.body[0].body[0].value, { kind: "literal", type: "string", value: "// @ts-ignore #! //# sourceMappingURL=x.js.map @jsx h" });
  const g = gate(source);
  assert.deepEqual([g.status, g.directives, g.roundTrip], ["accepted", [], "equal"]);
});

test("file pragmas, shebangs, source map comments and directives outside one statement are refused at their range", () => {
  const typed = "export function f(): number {\n  return 1\n}\n";
  const cases = [
    ["// @ts-nocheck\n" + typed, ["SingleLineCommentTrivia", "// @ts-nocheck"]],
    ["// @ts-check\n" + typed, ["SingleLineCommentTrivia", "// @ts-check"]],
    ["/// <reference path=\"other.ts\" />\n" + typed, ["SingleLineCommentTrivia", "/// <reference path=\"other.ts\" />"]],
    ["/** @jsx h */\n" + typed, ["MultiLineCommentTrivia", "/** @jsx h */"]],
    ["#!/usr/bin/env node\n" + typed, ["ShebangTrivia", "#!/usr/bin/env node"]],
    [typed + "//# sourceMappingURL=f.js.map\n", ["SingleLineCommentTrivia", "//# sourceMappingURL=f.js.map"]],
    // Leading trivia is not part of the statement's text.
    [typed + "// @ts-ignore\nexport const x: number = 1\n", ["SingleLineCommentTrivia", "// @ts-ignore"]],
    // The directive governs a line of the next statement.
    ["export function h(): number { return 1 } // @ts-ignore\nexport const y: number = 2\n", ["SingleLineCommentTrivia", "// @ts-ignore"]],
  ];
  for (const [source, [kind, text]] of cases) {
    assert.deepEqual(refusals(source), [["unsupported-typescript", kind, text]], source);
    const g = gate(source);
    assert.equal(g.status, "refused", source);
    assert.deepEqual(g.directives.map(d => [d.status, source.slice(d.start, d.end)]), [["refused", text]], source);
  }
  // Every refused directive is reported, in source order.
  const both = "// @ts-nocheck\n" + typed + "//# sourceMappingURL=f.js.map\n";
  assert.deepEqual(refusals(both).map(r => r[2]), ["// @ts-nocheck", "//# sourceMappingURL=f.js.map"]);
  // The compiler only reads @ts-check and @ts-nocheck from // comments, so a
  // block comment of that shape is ordinary and the file stays readable.
  assert.ok(read("/* @ts-nocheck */\n" + typed).ir);
});
