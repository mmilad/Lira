// LIRA-101: a lowered parameter property links like its explicit form. The
// set this.x = x added for `constructor(private x: T)` gets the receiver link
// (this -> constructor) that `this.x = x` has, in the same order, while the
// synthetic target keeps no source span.
import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
function sameAsExplicit(lowered, explicit) {
  const a = importTypeScript(lowered), b = importTypeScript(explicit);
  assert.ok(a.ir && b.ir, JSON.stringify([a.errors, b.errors]));
  assert.deepEqual(a.ir, b.ir);
  assert.deepEqual(a.links, b.links);
  const trip = roundTrip(lowered);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(trip.after.links, a.links);
  return a;
}

test("a minimal parameter property round trips with the explicit form's links", () => {
  const lowered = "export class P {\n  constructor(private xs: number) {}\n}\n";
  const a = sameAsExplicit(lowered, "export class P {\n  private xs: number\n  constructor(xs: number) {\n    this.xs = xs\n  }\n}\n");
  const ctor = "/body/0/members/1";
  assert.deepEqual(a.links, [
    { at: ctor + "/body/0/target", name: "this", binding: ctor, capture: false },
    { at: ctor + "/body/0/value", name: "xs", binding: ctor + "/params/0", capture: false },
  ]);
  assert.deepEqual(a.ir.body[0].members[0], { op: "define", kind: "property", name: "xs", modifiers: { private: true }, type: "number" });
  // Spans stay real: the property, the write and the value come from the
  // parameter; the synthetic this target has no span.
  assert.equal(slice(lowered, a.spans["/body/0/members/0"]), "private xs: number");
  assert.equal(slice(lowered, a.spans[ctor + "/body/0"]), "private xs: number");
  assert.equal(slice(lowered, a.spans[ctor + "/body/0/value"]), "xs");
  assert.equal(a.spans[ctor + "/body/0/target"], undefined);
  // The explicit form keeps its own real target span.
  const explicit = "export class P {\n  private xs: number\n  constructor(xs: number) {\n    this.xs = xs\n  }\n}\n";
  assert.equal(slice(explicit, importTypeScript(explicit).spans[ctor + "/body/0/target"]), "this.xs");
});

test("in a derived constructor the receiver link follows super(...)", () => {
  const base = "class B {\n  constructor(n: number) {}\n}\n";
  const a = sameAsExplicit(base + "export class D extends B {\n  constructor(n: number, readonly tag: string) {\n    super(n)\n  }\n}\n",
    base + "export class D extends B {\n  readonly tag: string\n  constructor(n: number, tag: string) {\n    super(n)\n    this.tag = tag\n  }\n}\n");
  const ctor = "/body/1/members/1";
  assert.deepEqual(a.ir.body[1].members[1].body.map(s => s.op), ["super", "set"]);
  const at = a.links.map(l => l.at);
  assert.ok(at.indexOf(ctor + "/body/1/target") > at.findIndex(p => p.startsWith(ctor + "/body/0/")), JSON.stringify(a.links));
  assert.deepEqual(a.links.filter(l => l.at.startsWith(ctor + "/body/1/")), [
    { at: ctor + "/body/1/target", name: "this", binding: ctor, capture: false },
    { at: ctor + "/body/1/value", name: "tag", binding: ctor + "/params/1", capture: false },
  ]);
  assert.deepEqual(a.ir.body[1].members[0].modifiers, { readonly: true });
});

// LIRA-116 (D114): a field after the constructor without an initializer
// keeps the lowering exact; an initialized field above it keeps the text.
test("a later field and an explicit write keep their links next to the lowered ones", () => {
  const a = sameAsExplicit(
    "export class Q {\n  constructor(private step: number) {\n    this.count = step + 1\n    this.count = this.count + step\n  }\n  count: number\n}\n",
    "export class Q {\n  private step: number\n  constructor(step: number) {\n    this.step = step\n    this.count = step + 1\n    this.count = this.count + step\n  }\n  count: number\n}\n");
  const ctor = "/body/0/members/1";
  assert.deepEqual(a.links.filter(l => l.name === "this").map(l => [l.at, l.binding]), [
    [ctor + "/body/0/target", ctor], [ctor + "/body/1/target", ctor], [ctor + "/body/2/target", ctor], [ctor + "/body/2/value/left", ctor],
  ]);
});

test("an initialized field above the constructor keeps its text and adds no synthetic links", () => {
  const r = importTypeScript("export class Q {\n  count: number = 1\n  constructor(private step: number) {\n    this.count = this.count + step\n  }\n}\n");
  assert.ok(r.ir);
  assert.deepEqual(r.ir.body[0].members.map(m => m.op === "opaque" ? m.syntax : m.kind), ["property", "Constructor"]);
  assert.deepEqual(r.links.filter(l => l.name === "this" || l.name === "step"), []);
});

test("parameter properties that stay opaque add no synthetic links", () => {
  for (const ctor of ["constructor(private x?: number) {}", "constructor(private x: number = 1) {}"]) {
    const r = importTypeScript(`export class A {\n  ${ctor}\n}\n`);
    assert.ok(r.ir, ctor);
    assert.equal(r.ir.body[0].members[0].op, "opaque", ctor);
    assert.deepEqual(r.links.filter(l => l.name === "this"), [], ctor);
  }
});
