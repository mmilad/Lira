import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip, emit } from "../../tools/bidirectional/index.mts";
import { fingerprint } from "../../tools/bidirectional/compiler.mjs";
import casesJson from "./cases.json" with { type: "json" };
import baselineJson from "./diagnostics.json" with { type: "json" };
import type { AuthoredDiagnostic } from "../helpers/test-types.mts";

const cases = casesJson as { id: string; source: string; target: string }[];
const baseline = baselineJson as Record<string, AuthoredDiagnostic[]>;

type IrNode = {
  name?: string;
  returns?: unknown;
  body?: IrNode[];
  members?: IrNode[];
  params?: IrNode[];
  value?: IrNode;
  op?: string;
  right?: IrNode;
  left?: IrNode;
  callee?: IrNode;
  parts?: string[];
  args?: IrNode[];
  type?: unknown;
  modifiers?: { static?: boolean; async?: boolean };
  kind?: string;
  target?: IrNode;
  init?: IrNode;
  expression?: IrNode;
  receiver?: unknown;
  then?: IrNode[];
  catch?: IrNode;
  finally?: unknown;
  segments?: IrNode[];
  base?: IrNode;
  optional?: boolean;
  segment?: string;
};

type Link = { at: string; name: string; binding: string; capture: boolean };

// Independent expectations on the FIRST parse. A stable lossy adapter would
// also pass a plain round trip.
const checks: Record<string, (f: IrNode, links: Link[]) => boolean> = {
  numeric: f => f.returns === null && f.body?.[0].value?.op === "+",
  predicate: f => f.body?.[0].value?.op === ">=" && (f.body[0].value?.right as unknown as { value: number }).value === 18,
  discount: f => f.body?.[0].value?.op === "*" && f.body[0].value?.right?.op === "-",
  within: f => f.body?.[0].value?.op === "and" && f.body[0].value?.right?.op === "<=",
  currency: f => f.body?.[0].value?.left?.callee?.parts?.join(".") === "n.toFixed" &&
    (f.body[0].value?.left?.args?.[0] as unknown as { value: number }).value === 2 && (f.body[0].value?.right as unknown as { value: string }).value === " €",
  reader: f => f.members?.[1].body?.[0].value?.parts?.join(".") === "this.name",
  balance: f => f.members?.[2].body?.[0].value?.op === "-" && !f.members[2].modifiers?.static,
  "default-user": f => Boolean(f.members?.[0].modifiers?.static) && f.members?.[0].body?.[0].value?.type === "Account",
  mutation: f => f.body?.[0].op === "set" && f.body[0].target?.parts?.join(".") === "user.name",
  "reset-and-read": f => (f.body?.[0].value as unknown as { value: boolean }).value === false && f.body?.[1].value?.parts?.join(".") === "s.id",
  publish: f => f.body?.map(s => s.callee?.name).join() === "save,notify",
  route: f => f.body?.[0].then?.[0].value?.callee?.name === "handleLocal" && f.body[1].value?.callee?.name === "handleRemote",
  opaque: f => Boolean(f.params?.every(p => p.type === null) && f.body?.[0].value?.op === "+"),
  unresolved: (f, links) => links[0].binding === "unresolved" && f.body?.[0].value?.callee?.parts?.[1] === "format",
  async: f => Boolean(f.modifiers?.async && f.returns === null),
  getter: f => f.members?.[1].kind === "getter" && f.members[1].params?.length === 0,
  setter: f => f.members?.[1].kind === "setter" && f.members[1].body?.[0].target?.parts?.[1] === "raw",
  "make-adder": (f, links) => f.init?.expression?.receiver === "lexical" &&
    links.filter(l => l.capture).map(l => l.binding).join() === "/body/0/init/params/0",
  "to-names": (f, links) => f.init?.expression?.callee?.parts?.[1] === "map" &&
    links[1].binding === "/body/0/init/expression/args/0/params/0" && !links[1].capture,
  clamp: f => f.init?.expression?.callee?.parts?.[1] === "min" &&
    f.init?.expression?.args?.[1].callee?.parts?.[1] === "max",
  // D082: await on a direct call is modeled; store stays an unresolved name.
  "read-async": f => Boolean(f.modifiers?.async && f.body?.[0].value?.kind === "await" &&
    (f.body[0].value as IrNode & { expr?: IrNode }).expr?.callee?.parts?.join(".") === "store.read"),
  // D087: a method on a call result is an invoke node.
  canonical: f => f.init?.expression?.kind === "invoke" && f.init.expression.name === "toLowerCase" &&
    (f.init.expression.receiver as IrNode).callee?.parts?.join(".") === "key.trim",
  // D090: try with a catch is modeled; send and queue stay unresolved names.
  deliver: f => Boolean(f.modifiers?.async && f.body?.[0].op === "try" && f.body[0].catch?.name === null &&
    f.body[0].catch?.body?.[0].value?.callee?.name === "queue" && f.body[0].finally === null),
  fail: f => (f.returns as { kind?: string } | null)?.kind === "ts.never" && f.body?.[0].op === "throw",
  // D054: strict equality is Lira equality. Loose equality stays refused below.
  branches: f => (f.body?.[0] as IrNode & { condition?: IrNode }).condition?.op === "==" && ((f.body?.[0] as IrNode & { condition?: IrNode }).condition?.right as unknown as { value: number }).value === 1,
  // LIRA-108 (D106): the optional parameter is modeled. LIRA-118 (D117): so
  // is the optional access, as a TypeScript-only chain (refused below).
  "current-user": (f, links) => f.init?.expression?.kind === "ts.chain" && f.init.params?.[0].optional === true &&
    f.init.expression.base?.name === "s" && f.init.expression.segments?.length === 1 &&
    f.init.expression.segments[0].segment === "property" && f.init.expression.segments[0].name === "user" &&
    f.init.expression.segments[0].optional === true && links[0].binding === "/body/0/init/params/0",
};

for (const [id, check] of Object.entries(checks)) {
  test("round trip " + id, () => {
    const found = cases.find(c => c.id === id);
    assert.ok(found);
    const { source, target } = found;
    const result = roundTrip(source, undefined) as {
      ok: boolean; errors: unknown;
      before: { ir: { body: IrNode[] }; links: Link[]; diagnostics: AuthoredDiagnostic[]; spans: Record<string, { start: number; end: number }> };
      after: { diagnostics: AuthoredDiagnostic[] };
      code: string;
    };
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

function opaqueNodes(value: unknown, path = "", out: { path: string; node: { kind?: string; op?: string; syntax?: string; text?: string } }[] = []) {
  if (!value || typeof value !== "object") return out;
  const node = value as { kind?: string; op?: string; syntax?: string; text?: string };
  if (node.kind === "opaque" || node.op === "opaque") out.push({ path, node });
  else for (const [key, child] of Object.entries(value)) opaqueNodes(child, path + "/" + key, out);
  return out;
}

test("strict equality round trips as === and loose equality is native only", () => {
  const branches = cases.find(c => c.id === "branches");
  assert.ok(branches);
  const strict = roundTrip(branches.source, undefined) as { code: string };
  assert.match(strict.code, /n === 1/);
  for (const [op] of [["==", "EqualsEqualsToken"], ["!=", "ExclamationEqualsToken"]]) {
    const source = `function f(n: number): boolean { return n ${op} 1 }`;
    const r = roundTrip(source, undefined) as { ok: boolean; code: string; before: { ir: { body: { body: { value: { kind: string; operator: string; text: string } }[] }[] } } };
    assert.ok(r.ok);
    assert.match(r.code, new RegExp(`n ${op} 1`));
    const path = "/body/0/body/0/value", node = r.before.ir.body[0].body[0].value;
    assert.equal(node.kind,"ts.binary_operator"); assert.equal(node.operator,op); assert.equal(node.text,`n ${op} 1`);
    const refusal = (emit(r.before.ir, "py") as { errors: { path: string; message: string }[] }).errors.find(e => e.path === path);
    assert.ok(refusal);
    assert.match(refusal.message, /coerces/);
  }
});
// LIRA-118 (D117): the current-user row's optional access was opaque; it is
// now a ts.chain with the same exact span, and DSL and Python still refuse it there.
test("current-user keeps its optional access as a TypeScript-only chain that other targets refuse", () => {
  const current = cases.find(c => c.id === "current-user");
  assert.ok(current);
  const { source } = current;
  const r = roundTrip(source, undefined) as { ok: boolean; errors: unknown; code: string; before: { ir: unknown; spans: Record<string, { start: number; end: number }> } };
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(opaqueNodes(r.before.ir), []);
  const path = "/body/0/init/expression";
  assert.equal(source.slice(r.before.spans[path].start, r.before.spans[path].end), "s?.user");
  assert.match(r.code, /s\?\.user/);
  for (const target of ["dsl", "py"]) {
    const refused = emit(r.before.ir, target) as { code: string | null; errors: { keyword?: string; path: string }[] };
    assert.equal(refused.code, null);
    assert.ok(refused.errors.some(e => e.keyword === "ts.chain" && e.path === path), target);
  }
});
test("fail preserves the never annotation and refuses portable lowering",()=>{
  const fail = cases.find(c=>c.id==="fail");
  assert.ok(fail);
  const {source}=fail;
  const r=roundTrip(source, undefined) as { ok: boolean; before: { ir: unknown; spans: Record<string, { start: number; end: number }> } };
  assert.ok(r.ok);
  assert.deepEqual(opaqueNodes(r.before.ir),[]);const p="/body/0/returns";assert.equal(source.slice(r.before.spans[p].start,r.before.spans[p].end),"never");
  for(const target of ["dsl","py"]) assert.ok((emit(r.before.ir,target) as { errors: { keyword?: string; path: string }[] }).errors.some(e=>e.keyword==="ts.type.never"&&e.path===p));
});
// LIRA-139: the formerly opaque ordinary function is now an exact native
// declaration; its explicitly typed receiver remains an opaque parameter.
// Keep the contrasting arrow and ordinary receiver identities, not merely
// the existing roundtrip and portable refusal checks below.
test("capture preserves the ordinary nested function and distinct lexical and own receivers", () => {
  const capture = cases.find(c=>c.id==="capture");
  assert.ok(capture);
  const {source}=capture;
  const r=roundTrip(source, undefined) as {
    ok: boolean; errors: unknown;
    before: {
      diagnostics: AuthoredDiagnostic[];
      ir: { body: { members: { body: { op: string; name: string; text: string }[] }[] }[] };
      spans: Record<string, { start: number; end: number }>;
      links: Link[];
    };
  };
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
  for(const target of ["dsl","py"]){const refused=emit(r.before.ir,target) as { code: string | null; errors: { keyword?: string; path: string }[] };assert.equal(refused.code,null);assert.ok(refused.errors.some(e=>e.keyword==="ts.nested_function"&&e.path===own));}
});

for (const [id, [syntax, text]] of Object.entries(opaque)) {
  test("preserve opaque " + id, () => {
    const row = cases.find(c => c.id === id);
    assert.ok(row);
    const { source } = row;
    const r = roundTrip(source, undefined) as { ok: boolean; errors: unknown; before: { ir: unknown; diagnostics: AuthoredDiagnostic[]; spans: Record<string, { start: number; end: number }> } };
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.deepEqual(r.before.diagnostics, baseline[id]);
    const found = opaqueNodes(r.before.ir).filter(o => o.node.syntax === syntax && o.node.text === text);
    assert.equal(found.length, 1, JSON.stringify(opaqueNodes(r.before.ir)));
    const [{ path }] = found;
    const span = r.before.spans[path];
    assert.equal(source.slice(span.start, span.end), text);
    for (const target of ["dsl", "py"]) {
      const refused = emit(r.before.ir, target) as { code: string | null; errors: { keyword?: string; path: string }[] };
      assert.equal(refused.code, null);
      assert.ok(refused.errors.some(e => e.keyword === "ts.syntax." + syntax && e.path === path));
    }
  });
}
