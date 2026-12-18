import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip } from "../../tools/bidirectional/index.mjs";
import { fingerprint } from "../../tools/bidirectional/compiler.mjs";
import cases from "./cases.json" with { type: "json" };
import baseline from "./diagnostics.json" with { type: "json" };

// Independent expectations on the FIRST parse. A stable lossy adapter would
// also pass a plain round trip.
const checks = {
  numeric: f => f.returns === null && f.body[0].value.op === "+",
  predicate: f => f.body[0].value.op === ">=" && f.body[0].value.right.value === 18,
  discount: f => f.body[0].value.op === "*" && f.body[0].value.right.op === "-",
  within: f => f.body[0].value.op === "and" && f.body[0].value.right.op === "<=",
  currency: f => f.body[0].value.left.callee.parts.join(".") === "n.toFixed" &&
    f.body[0].value.left.args[0].value === 2 && f.body[0].value.right.value === " €",
  reader: f => f.members[1].body[0].value.parts.join(".") === "this.name",
  balance: f => f.members[2].body[0].value.op === "-" && !f.members[2].modifiers.static,
  "default-user": f => f.members[0].modifiers.static && f.members[0].body[0].value.type === "Account",
  mutation: f => f.body[0].op === "set" && f.body[0].target.parts.join(".") === "user.name",
  "reset-and-read": f => f.body[0].value.value === false && f.body[1].value.parts.join(".") === "s.id",
  publish: f => f.body.map(s => s.callee.name).join() === "save,notify",
  route: f => f.body[0].then[0].value.callee.name === "handleLocal" && f.body[1].value.callee.name === "handleRemote",
  opaque: f => f.params.every(p => p.type === null) && f.body[0].value.op === "+",
  unresolved: (f, links) => links[0].binding === "unresolved" && f.body[0].value.callee.parts[1] === "format",
  async: f => f.modifiers.async && f.returns === null,
  getter: f => f.members[1].kind === "getter" && f.members[1].params.length === 0,
  setter: f => f.members[1].kind === "setter" && f.members[1].body[0].target.parts[1] === "raw",
  "make-adder": (f, links) => f.init.expression.receiver === "lexical" &&
    links.filter(l => l.capture).map(l => l.binding).join() === "/body/0/init/params/0",
  "to-names": (f, links) => f.init.expression.callee.parts[1] === "map" &&
    links[1].binding === "/body/0/init/expression/args/0/params/0" && !links[1].capture,
  clamp: f => f.init.expression.callee.parts[1] === "min" &&
    f.init.expression.args[1].callee.parts[1] === "max",
  // D054: strict equality is Lira equality. Loose equality stays refused below.
  branches: f => f.body[0].condition.op === "==" && f.body[0].condition.right.value === 1,
};

for (const [id, check] of Object.entries(checks)) {
  test("round trip " + id, () => {
    const { source, target } = cases.find(c => c.id === id);
    const result = roundTrip(source);
    assert.ok(result.ok, JSON.stringify(result.errors));
    const { before, after } = result;
    const root = before.ir.body[0];
    assert.ok(root.name === target || root.members?.some(m => m.name === target));
    assert.ok(check(root, before.links));
    assert.deepEqual(before.diagnostics, baseline[id]);
    assert.deepEqual(fingerprint(after.diagnostics), fingerprint(baseline[id]));
    for (const link of before.links) {
      const span = before.spans[link.at];
      assert.ok(source.slice(span.start, span.end).includes(link.name));
    }
  });
}

const refusals = {
  canonical: ["CallExpression", "key.trim()"],
  shadow: ["Block", '{ const x = "local"; log(x) }'],
  "read-async": ["AwaitExpression", "await store.read(key)"],
  "current-user": ["Parameter", "s?: Session"],
  deliver: ["TryStatement", "try {\n    await send(m)\n  } catch {\n    await queue(m)\n  }"],
  capture: ["FunctionDeclaration", "function own(this: Labels, x: string) { return this.prefix + x }"],
  fail: ["NeverKeyword", "never"],
};

assert.deepEqual([...Object.keys(checks), ...Object.keys(refusals)].sort(), cases.map(c => c.id).sort());

test("strict equality round trips as === and loose equality is refused at its operator", () => {
  const strict = roundTrip(cases.find(c => c.id === "branches").source);
  assert.match(strict.code, /n === 1/);
  for (const op of ["==", "!="]) {
    const source = `function f(n: number) { return n ${op} 1 }`;
    const r = roundTrip(source);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].kind, op === "==" ? "EqualsEqualsToken" : "ExclamationEqualsToken");
    assert.equal(source.slice(r.errors[0].start, r.errors[0].end), op);
    assert.match(r.errors[0].message, /coerces/);
  }
});
for (const [id, [kind, text]] of Object.entries(refusals)) {
  test("preserve and diagnose " + id, () => {
    const { source } = cases.find(c => c.id === id);
    const r = roundTrip(source);
    assert.equal(r.ok, false);
    assert.equal(r.code, null);
    assert.equal(r.before.ir, null);
    assert.equal(r.before.source, source);
    assert.deepEqual(r.before.diagnostics, baseline[id]);
    const [error] = r.errors;
    assert.equal(error.code, "unsupported");
    assert.equal(error.kind, kind);
    assert.equal(source.slice(error.start, error.end), text);
  });
}
