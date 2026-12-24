// LIRA-98: the TypeScript printer writes module specifiers with double
// quotes. A module-not-found diagnostic on a reprinted specifier keeps its
// code and message but its excerpt changes from './is.js' to "./is.js".
// roundTrip compares such diagnostics by the specifier's value and the
// declaration's syntax shape; everything else keeps its raw identity, and
// public diagnostics keep their exact text and spans.
import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";
import { canonicalFingerprint, diagnosticIdentity, fingerprint } from "../../tools/bidirectional/compiler.mjs";
import { ts } from "../../tools/bidirectional/platform.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";

const SINGLE = "import { id } from './is.js'\nexport function run(x: number): number {\n  return id(x)\n}\n";
const DOUBLE = SINGLE.replace("'./is.js'", '"./is.js"');
const parsed = source => ts.createSourceFile("input.ts", source, ts.ScriptTarget.ES2022, true);
const diagnostics = source => importTypeScript(source).diagnostics;
const same = (a, b) => assert.deepEqual(canonicalFingerprint(diagnostics(a), a), canonicalFingerprint(diagnostics(b), b));
const differ = (a, b) => assert.notDeepEqual(canonicalFingerprint(diagnostics(a), a), canonicalFingerprint(diagnostics(b), b));

test("a single-quoted import retains exact raw and canonical module diagnostic", () => {
  const r = roundTrip(SINGLE);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const [before] = r.before.diagnostics, [after] = r.after.diagnostics;
  assert.equal(r.before.diagnostics.length, 1);
  assert.equal(r.after.diagnostics.length, 1);
  assert.equal(before.code, 2792);
  assert.equal(after.code, before.code);
  assert.equal(after.message, before.message);
  assert.match(before.message, /'\.\/is\.js'/);
  // Public excerpts and spans stay exact in each text.
  assert.equal(before.text, "'./is.js'");
  assert.equal(SINGLE.slice(before.start, before.end), "'./is.js'");
  assert.equal(before.start, SINGLE.indexOf("'./is.js'"));
  assert.equal(after.text, before.text);
  assert.equal(r.after.source.slice(after.start, after.end), before.text);
  assert.ok(r.code.includes("from './is.js'"));
  // Native spelling now keeps the raw identity too. The explicit canonical
  // spelling control still exercises D098 on independently supplied sources.
  assert.deepEqual(fingerprint(r.before.diagnostics), fingerprint(r.after.diagnostics));
  assert.notDeepEqual(fingerprint(diagnostics(SINGLE)),fingerprint(diagnostics(DOUBLE)));
  assert.deepEqual(canonicalFingerprint(diagnostics(SINGLE),SINGLE),canonicalFingerprint(diagnostics(DOUBLE),DOUBLE));
  assert.deepEqual(canonicalFingerprint(r.before.diagnostics, SINGLE), canonicalFingerprint(r.after.diagnostics, r.after.source));
  const g = gate(SINGLE);
  assert.equal(g.roundTrip, "equal");
  assert.equal(g.rawDiagnostics.status, "equal");
  
  assert.equal(after.start,r.after.source.indexOf(before.text));
  assert.equal(after.end-after.start,before.end-before.start);
  assert.deepEqual(g.rawDiagnostics,{status:"equal"});
  assert.deepEqual(g.canonicalDiagnostics, { status: "equal" });
  // The double-quoted source is the raw control.
  const d = gate(DOUBLE);
  assert.deepEqual([d.roundTrip, d.rawDiagnostics.status, d.canonicalDiagnostics.status], ["equal", "equal", "equal"]);
});

test("a different module, binding or declaration context is a different diagnostic", () => {
  same(SINGLE, DOUBLE);
  differ(SINGLE, DOUBLE.replace("./is.js", "./other.js"));
  differ(SINGLE, DOUBLE.replace("{ id }", "{ id as id2 }").replace("id(x)", "id2(x)"));
  differ("import { id } from './is.js'\n", 'import type { id } from "./is.js"\n');
  differ("import { id } from './is.js'\n", 'export { id } from "./is.js"\n');
  differ("import * as m from './is.js'\n", 'import { m } from "./is.js"\n');
});

test("multiplicity counts", () => {
  const two = "import { a } from './is.js'\nimport { b } from './is.js'\n";
  const [first] = diagnostics(two);
  assert.equal(diagnostics(two).length, 2);
  assert.notDeepEqual(canonicalFingerprint([first, first], two), canonicalFingerprint([first], two));
  assert.notDeepEqual(canonicalFingerprint(diagnostics(two), two),
    canonicalFingerprint(diagnostics('import { a } from "./is.js"\n'), 'import { a } from "./is.js"\n'));
});

test("other codes, other spans, mismatched excerpts and non-import strings keep their raw identity", () => {
  const [d] = diagnostics(SINGLE);
  const file = parsed(SINGLE);
  const raw = x => JSON.stringify([x.code, x.message, x.text]);
  assert.notEqual(diagnosticIdentity(d, file), raw(d));
  for (const changed of [
    { ...d, code: 2322 },
    { ...d, start: d.start - 1, text: SINGLE.slice(d.start - 1, d.end) },
    { ...d, end: d.end - 1, text: SINGLE.slice(d.start, d.end - 1) },
    { ...d, text: '"./is.js"' },
  ]) assert.equal(diagnosticIdentity(changed, file), raw(changed), JSON.stringify(changed));
  // A module-not-found code on an ordinary string literal is compared raw.
  const plain = "export const s: string = './is.js'\n";
  const at = plain.indexOf("'./is.js'");
  const fake = { ...d, start: at, end: at + 9, text: "'./is.js'" };
  assert.equal(diagnosticIdentity(fake, parsed(plain)), raw(fake));
  assert.notDeepEqual(canonicalFingerprint([fake], plain), canonicalFingerprint([{ ...fake, text: '"./is.js"' }], plain.replace("'./is.js'", '"./is.js"')));
});

test("native roundTrip still refuses a changed non-module diagnostic excerpt", () => {
  const source = "export function f(x: number): number { return x }\n" +
    "export function g(): number { return f('foo') }\n";
  const trip = roundTrip(source);
  assert.equal(trip.ok, false);
  assert.equal(trip.errors[0].code, "diagnostics-changed");
  assert.deepEqual(trip.before.diagnostics.map(({ code, text }) => [code, text]), [[2345, "'foo'"]]);
  assert.deepEqual(trip.after.diagnostics.map(({ code, text }) => [code, text]), [[2345, '"foo"']]);
});
