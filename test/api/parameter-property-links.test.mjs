// LIRA-101 gave the former lowered parameter property the links of its
// explicit form. Since LIRA-116 (D114) a parameter-property constructor keeps
// its exact text and gets no synthetic links; the explicit form keeps its own
// links (the receiver of `this.x = x` binds to the constructor) and spans.
import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip } from "@mmilad/lira/typescript";
import { importTypeScript } from "../../tools/bidirectional/index.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
function stable(source) {
  const r = read(source);
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  assert.deepEqual(trip.after.links, r.links);
  return r;
}

test("native: parameter-property constructors keep their text and add no links", () => {
  for (const source of [
    "export class P {\n  constructor(private xs: number) {}\n}\n",
    "class B {\n  constructor(n: number) {}\n}\nexport class D extends B {\n  constructor(n: number, readonly tag: string) {\n    super(n)\n  }\n}\n",
    "export class Q {\n  count: number = 1\n  constructor(private step: number) {\n    this.count = this.count + step\n  }\n}\n",
    "export class A {\n  constructor(private x?: number) {}\n}\n",
    "export class A {\n  constructor(private x: number = 1) {}\n}\n",
  ]) {
    const r = stable(source);
    const cls = r.ir.body.at(-1), at = cls.members.findIndex(m => m.op === "opaque");
    assert.equal(cls.members[at].syntax, "Constructor", source);
    const path = `/body/${r.ir.body.length - 1}/members/${at}`;
    assert.equal(slice(source, r.spans[path]), cls.members[at].text, source);
    assert.deepEqual(r.links.filter(l => l.at.startsWith(path + "/")), [], source);
    assert.ok(!cls.members.some(m => m.kind === "property" && ["xs", "tag", "step", "x"].includes(m.name)), source);
  }
});

test("portable: the explicit form links its receiver and value with real spans", () => {
  const explicit = "export class P {\n  private xs: number\n  constructor(xs: number) {\n    this.xs = xs\n  }\n}\n";
  const a = stable(explicit);
  const ctor = "/body/0/members/1";
  assert.deepEqual(a.links, [
    { at: ctor + "/body/0/target", name: "this", binding: ctor, capture: false },
    { at: ctor + "/body/0/value", name: "xs", binding: ctor + "/params/0", capture: false },
  ]);
  assert.deepEqual(a.ir.body[0].members[0], { op: "define", kind: "property", name: "xs", modifiers: { private: true }, type: "number" });
  assert.equal(slice(explicit, a.spans["/body/0/members/0"]), "private xs: number");
  assert.equal(slice(explicit, a.spans[ctor + "/body/0/target"]), "this.xs");

  const base = "class B {\n  constructor(n: number) {}\n}\n";
  const d = stable(base + "export class D extends B {\n  readonly tag: string\n  constructor(n: number, tag: string) {\n    super(n)\n    this.tag = tag\n  }\n}\n");
  const derived = "/body/1/members/1";
  assert.deepEqual(d.ir.body[1].members[1].body.map(s => s.op), ["super", "set"]);
  assert.deepEqual(d.links.filter(l => l.at.startsWith(derived + "/body/1/")), [
    { at: derived + "/body/1/target", name: "this", binding: derived, capture: false },
    { at: derived + "/body/1/value", name: "tag", binding: derived + "/params/1", capture: false },
  ]);
});
