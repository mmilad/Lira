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
  fail: f => f.returns.kind === "ts.never" && f.body[0].op === "throw",
  // D054: strict equality is Lira equality. Loose equality stays refused below.
  branches: f => f.body[0].condition.op === "==" && f.body[0].condition.right.value === 1,
  // LIRA-108 (D106): the optional parameter is modeled. LIRA-118 (D117): so
  // is the optional access, as a TypeScript-only chain (refused below).
  "current-user": (f, links) => f.init.expression.kind === "ts.chain" && f.init.params[0].optional === true &&
    f.init.expression.base.name === "s" && f.init.expression.segments.length === 1 &&
    f.init.expression.segments[0].segment === "property" && f.init.expression.segments[0].name === "user" &&
    f.init.expression.segments[0].optional === true && links[0].binding === "/body/0/init/params/0",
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
  capture: ["Parameter", "this: Labels"],
};

assert.deepEqual([...Object.keys(checks), ...Object.keys(opaque)].sort(), cases.map(c => c.id).sort());

function opaqueNodes(value, path = "", out = []) {
  if (!value || typeof value !== "object") return out;
  if (value.kind === "opaque" || value.op === "opaque") out.push({ path, node: value });
  else for (const [key, child] of Object.entries(value)) opaqueNodes(child, path + "/" + key, out);
  return out;
}

test("strict equality round trips as === and loose equality is native only", () => {
  const strict = roundTrip(cases.find(c => c.id === "branches").source);
  assert.match(strict.code, /n === 1/);
  for (const [op, token] of [["==", "EqualsEqualsToken"], ["!=", "ExclamationEqualsToken"]]) {
    const source = `function f(n: number): boolean { return n ${op} 1 }`;
    const r = roundTrip(source);
    assert.ok(r.ok);
    assert.match(r.code, new RegExp(`n ${op} 1`));
    const path = "/body/0/body/0/value", node = r.before.ir.body[0].body[0].value;
    assert.equal(node.kind,"ts.binary_operator"); assert.equal(node.operator,op); assert.equal(node.text,`n ${op} 1`);
    const refusal = emit(r.before.ir, "py").errors.find(e => e.path === path);
    assert.match(refusal.message, /coerces/);
  }
});
// LIRA-118 (D117): the current-user row's optional access was opaque; it is
// now a ts.chain with the same exact span, and DSL and Python still refuse it there.
test("current-user keeps its optional access as a TypeScript-only chain that other targets refuse", () => {
  const { source } = cases.find(c => c.id === "current-user");
  const r = roundTrip(source);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(opaqueNodes(r.before.ir), []);
  const path = "/body/0/init/expression";
  assert.equal(source.slice(r.before.spans[path].start, r.before.spans[path].end), "s?.user");
  assert.match(r.code, /s\?\.user/);
  for (const target of ["dsl", "py"]) {
    const refused = emit(r.before.ir, target);
    assert.equal(refused.code, null);
    assert.ok(refused.errors.some(e => e.keyword === "ts.chain" && e.path === path), target);
  }
});
test("fail preserves the never annotation and refuses portable lowering",()=>{
  const {source}=cases.find(c=>c.id==="fail");const r=roundTrip(source);assert.ok(r.ok);
  assert.deepEqual(opaqueNodes(r.before.ir),[]);const p="/body/0/returns";assert.equal(source.slice(r.before.spans[p].start,r.before.spans[p].end),"never");
  for(const target of ["dsl","py"]) assert.ok(emit(r.before.ir,target).errors.some(e=>e.keyword==="ts.type.never"&&e.path===p));
});
// LIRA-139: the formerly opaque ordinary function is now an exact native
// declaration; its explicitly typed receiver remains an opaque parameter.
// Keep the contrasting arrow and ordinary receiver identities, not merely
// the existing roundtrip and portable refusal checks below.
test("capture preserves the ordinary nested function and distinct lexical and own receivers", () => {
  const {source}=cases.find(c=>c.id==="capture");const r=roundTrip(source);
  assert.ok(r.ok,JSON.stringify(r.errors));assert.deepEqual(r.before.diagnostics,baseline.capture);
  const method="/body/0/members/1",own=method+"/body/1",lexical=method+"/body/0";
  const n=r.before.ir.body[0].members[1].body[1];
  assert.equal(n.op,"ts.nested_function");assert.equal(n.name,"own");
  assert.equal(n.text,"function own(this: Labels, x: string) { return this.prefix + x }");
  const span=r.before.spans[own];assert.equal(source.slice(span.start,span.end),n.text);
  assert.deepEqual(opaqueNodes(r.before.ir),[{path:own+"/params/0",node:{kind:"opaque",language:"ts",syntax:"Parameter",text:"this: Labels"}}]);
  assert.deepEqual(r.before.links.filter(l=>l.name==="this"),[
    {at:lexical+"/init/expression/left",name:"this",binding:method,capture:true},
    {at:own+"/body/0/value/left",name:"this",binding:own,capture:false},
  ]);
  assert.deepEqual(r.before.links.find(l=>l.name==="own"),{at:method+"/body/2/value/elements/1",name:"own",binding:own,capture:false});
  assert.deepEqual(r.before.links.find(l=>l.at===own+"/body/0/value/right"),{at:own+"/body/0/value/right",name:"x",binding:own+"/params/1",capture:false});
  for(const target of ["dsl","py"]){const refused=emit(r.before.ir,target);assert.equal(refused.code,null);assert.ok(refused.errors.some(e=>e.keyword==="ts.nested_function"&&e.path===own));}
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
