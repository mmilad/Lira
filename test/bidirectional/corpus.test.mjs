import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip, emit } from "../../tools/bidirectional/index.mjs";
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
  // D082: await on a direct call is modeled; store stays an unresolved name.
  "read-async": f => f.modifiers.async && f.body[0].value.kind === "await" &&
    f.body[0].value.expr.callee.parts.join(".") === "store.read",
  // D087: a method on a call result is an invoke node.
  canonical: f => f.init.expression.kind === "invoke" && f.init.expression.name === "toLowerCase" &&
    f.init.expression.receiver.callee.parts.join(".") === "key.trim",
  // D090: try with a catch is modeled; send and queue stay unresolved names.
  deliver: f => f.modifiers.async && f.body[0].op === "try" && f.body[0].catch.name === null &&
    f.body[0].catch.body[0].value.callee.name === "queue" && f.body[0].finally === null,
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

// D059: rows with constructs outside the modeled subset still round-trip to
// TypeScript. The smallest unmodeled node is kept as opaque text, and every
// other target is refused with its ts.syntax keyword at that path.
const opaque = {
  shadow: ["Block", '{ const x = "local"; log(x) }'],
  // LIRA-108 (D106): the optional parameter is modeled; optional access stays opaque.
  "current-user": ["PropertyAccessExpression.QuestionDotToken", "s?.user"],
  capture: ["FunctionDeclaration", "function own(this: Labels, x: string) { return this.prefix + x }"],
  fail: ["NeverKeyword", "never"],
};

assert.deepEqual([...Object.keys(checks), ...Object.keys(opaque)].sort(), cases.map(c => c.id).sort());

function opaqueNodes(value, path = "", out = []) {
  if (!value || typeof value !== "object") return out;
  if (value.kind === "opaque" || value.op === "opaque") out.push({ path, node: value });
  else for (const [key, child] of Object.entries(value)) opaqueNodes(child, path + "/" + key, out);
  return out;
}

test("strict equality round trips as === and loose equality stays opaque at its operator", () => {
  const strict = roundTrip(cases.find(c => c.id === "branches").source);
  assert.match(strict.code, /n === 1/);
  for (const [op, token] of [["==", "EqualsEqualsToken"], ["!=", "ExclamationEqualsToken"]]) {
    const source = `function f(n: number): boolean { return n ${op} 1 }`;
    const r = roundTrip(source);
    assert.ok(r.ok);
    assert.match(r.code, new RegExp(`n ${op} 1`));
    const [{ path, node }] = opaqueNodes(r.before.ir);
    assert.deepEqual([path, node.syntax, node.text], ["/body/0/body/0/value", "BinaryExpression." + token, `n ${op} 1`]);
    const refusal = emit(r.before.ir, "py").errors.find(e => e.path === path);
    assert.match(refusal.message, /coerces/);
  }
});
for (const [id, [syntax, text]] of Object.entries(opaque)) {
  test("preserve opaque " + id, () => {
    const { source } = cases.find(c => c.id === id);
    const r = roundTrip(source);
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.deepEqual(r.before.diagnostics, baseline[id]);
    const found = opaqueNodes(r.before.ir).filter(o => o.node.syntax === syntax && o.node.text === text);
    assert.equal(found.length, 1, JSON.stringify(opaqueNodes(r.before.ir)));
    const [{ path }] = found;
    const span = r.before.spans[path];
    assert.equal(source.slice(span.start, span.end), text);
    for (const target of ["dsl", "py"]) {
      const refused = emit(r.before.ir, target);
      assert.equal(refused.code, null);
      assert.ok(refused.errors.some(e => e.keyword === "ts.syntax." + syntax && e.path === path));
    }
  });
}
