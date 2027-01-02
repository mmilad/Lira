// D056 phase 1: every IR node maps to a declared keyword, and a target is
// disabled with one issue per unsupported keyword use.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { convert, parse } from "@mmilad/lira/typescript";
import { keywordsOf, isOpaqueKeyword, SHARED, LANGUAGE_KEYWORDS, WRITERS, PLUGINS, blockers } from "../tools/keywords.mts";
import { parse as parsePython, convert as convertPython } from "@mmilad/lira/python";
import { parseJson } from "./helpers/test-types.mts";
import type { IR } from "../api/index.mts";
import casesJson from "./bidirectional/cases.json" with { type: "json" };

const cases = casesJson as { id: string; source: string }[];

const known = new Set([...SHARED, ...LANGUAGE_KEYWORDS.map(k => k.id)]);
const root = fileURLToPath(new URL("./", import.meta.url));
const parsedIr = (result: { ir: IR | null }, label: string): IR => {
  assert.ok(result.ir, label);
  return result.ir;
};

test("every node of every fixture and TS corpus row has a declared keyword", () => {
  const units: IR[] = [];
  for (const dir of ["lira_scripts/shared", "soundness/accept"]) {
    for (const f of readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".lira"))) {
      units.push(parsedIr(parse({ from: "lira", source: readFileSync(path.join(root, dir, f), "utf8") }), f));
    }
  }
  // D059: every corpus row now imports; unmodeled syntax is opaque.
  for (const c of cases) units.push(parsedIr(parse({ from: "ts", source: c.source }), c.id ?? c.source));
  assert.ok(units.length >= 55);
  for (const ir of units) {
    for (const { keyword, path: at } of keywordsOf(ir) as { keyword: string; path: string }[]) {
      assert.ok(known.has(keyword) || keyword.startsWith("ts.syntax.") && isOpaqueKeyword(keyword), `${keyword} at ${at}`);
    }
  }
  for (const writer of Object.values(WRITERS)) for (const k of writer.supports) assert.ok(known.has(k), k);
});

test("a target lists every blocking keyword with its IR path", () => {
  const source = `class Temp {
  private c: number = 0
  get f(): number { return this.c * 2 }
  scale(k) { return (x: number) => { return x * k } }
}`;
  const result = convert({ from: "ts", source }, { target: ["ts", "py", "lira", "keywords"] });
  assert.deepEqual(result.files.map(f => f.target), ["ts", "keywords"]);
  const blocked = result.issues.filter(i => i.blocking);
  for (const target of ["py", "lira"]) {
    const mine = blocked.filter(i => i.target === target).map(i => [i.keyword, i.path]);
    assert.deepEqual(mine, [
      ["ts.annotation.omitted", "/body/0/members/2/params/0/type"],
      ["ts.lambda", "/body/0/members/2/body/0/value"],
    ]);
    for (const issue of blocked.filter(i => i.target === target)) {
      assert.equal(issue.code, "unsupported-output");
      // The node itself or its nearest enclosing node has a source range.
      assert.ok(issue.path);
      const owner = Object.keys(result.spans).filter(p => issue.path!.startsWith(p)).sort((a, b) => b.length - a.length)[0];
      assert.ok(owner && owner.length > "/body/0".length, issue.path);
    }
  }
  const report = parseJson(result.files[1].code) as { keywords: string[]; targets: { ts: unknown[]; py: unknown[] } };
  assert.ok(report.keywords.includes("ts.lambda") && report.keywords.includes("decl.class") && report.keywords.includes("decl.getter"));
  assert.deepEqual(report.targets.ts, []);
  assert.equal(report.targets.py.length, 2);
});

test("a portable program blocks no target and Python alone refuses namespace imports", () => {
  const ok = convert({ from: "lira", source: "module m\ndefine function f(x: number) -> number\n  return x + 1" }, { target: "keywords" });
  assert.deepEqual((parseJson(ok.files[0].code) as { targets: unknown }).targets, { ts: [], py: [], lira: [] });
  const ns = convert({ from: "lira", source: 'module m\nimport all from "./x" as X' }, { target: ["ts", "py", "lira"] });
  assert.deepEqual(ns.files.map(f => f.target), ["ts", "lira"]);
  assert.equal(ns.issues[0].keyword, "decl.import.namespace");
});

test("native nullish TypeScript is written only by the TypeScript writer", () => {
  const source = "export function f(xs: number[]): number {\n  return xs.reduce((a, b) => a + b, 0) ?? 0\n}";
  const result = convert({ from: "ts", source }, { target: ["ts", "py", "lira", "keywords"] });
  assert.deepEqual(result.files.map(f => f.target), ["ts", "keywords"]);
  assert.match(result.files[0].code, /xs\.reduce.*\?\? 0/);
  const report = parseJson(result.files[1].code) as { targets: { ts: unknown[] } };
  assert.deepEqual(report.targets.ts, []);
  for (const target of ["py", "lira"]) {
    const [issue] = result.issues.filter(i => i.target === target);
    assert.deepEqual([issue.keyword, issue.path, issue.line], ["ts.nullish", "/body/0/body/0/value", 2]);
    assert.match(issue.message, /no shared keyword/);
  }
  assert.equal(isOpaqueKeyword("ts.syntax.WhileStatement"), true);
  assert.equal(isOpaqueKeyword("ts.lambda"), false);
});

// LIRA-52: the plugin contract in tools/keywords.mts (PLUGINS).
test("plugin contract: each plugin owns its prefix, declares its keywords and writes only shared or own keywords", () => {
  const ids = Object.keys(PLUGINS);
  assert.deepEqual(ids.sort(), Object.keys(WRITERS).sort());
  const languageIds = LANGUAGE_KEYWORDS.map(k => k.id);
  assert.equal(new Set(languageIds).size, languageIds.length, "language keyword ids are unique");
  for (const k of LANGUAGE_KEYWORDS) {
    assert.ok(ids.includes(k.id.split(".")[0]), `${k.id} belongs to a plugin`);
    assert.ok(k.description?.length > 10, `${k.id} has a description`);
  }
  for (const [id, plugin] of Object.entries(PLUGINS) as [string, { id: string; version: string; keywords: { id: string }[]; writes: Set<string> }][]) {
    assert.equal(plugin.id, id);
    assert.match(plugin.version, /^\d+$/);
    assert.ok(plugin.keywords.every(k => k.id.startsWith(id + ".")), id);
    assert.equal(plugin.writes, WRITERS[id as keyof typeof WRITERS].supports);
    for (const k of plugin.writes) assert.ok(SHARED.has(k) || k.startsWith(id + "."), `${id} writes ${k}`);
  }
});

test("plugin contract: Python sources read into shared, py.* or opaque py.syntax keywords only", () => {
  const dir = path.join(root, "lira_output/py");
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".py"));
  assert.ok(files.length >= 28);
  for (const f of files) {
    const r = parsePython({ from: "py", source: readFileSync(path.join(dir, f), "utf8"), moduleName: "m" });
    assert.ok(r.ir, f);
    for (const { keyword, path: at } of keywordsOf(r.ir) as { keyword: string; path: string }[]) {
      assert.ok(SHARED.has(keyword) || keyword.startsWith("py.") && (known.has(keyword) || isOpaqueKeyword(keyword)), `${f}: ${keyword} at ${at}`);
    }
  }
});

test("plugin contract: every refusal of a language keyword states a reason", () => {
  for (const { id } of LANGUAGE_KEYWORDS) {
    // py.str.order is found by the type checker, see test/api/string-order.test.mjs.
    if (id === "py.str.order") continue;
    const owner = id.split(".")[0];
    for (const target of Object.keys(WRITERS).filter(t => t !== owner && !WRITERS[t as keyof typeof WRITERS].supports.has(id))) {
      for (const b of blockersFor(id, target)) {
        assert.match(b.message, new RegExp(`^${target} cannot express ${id.replaceAll(".", "\\.")}\\. \\S`), b.message);
      }
    }
  }
});

test("the keywords report is shape-only: checker refusals such as py.str.order are issues, not report entries", () => {
  // Documented scope (docs/conversion-api.md, language-plugins.md): the report
  // lists node-shape keywords; py.str.order comes from the type checker (D068).
  const source = "def f(s: str, t: str) -> bool:\n    return s < t\n";
  const r = convertPython({ from: "py", source, moduleName: "m" }, { target: ["ts", "lira", "keywords"] });
  assert.deepEqual(r.files.map(f => f.target), ["keywords"]);
  assert.deepEqual(r.issues.filter(i => i.keyword === "py.str.order").map(i => i.target), ["ts", "lira"]);
  const report = parseJson(r.files[0].code) as { keywords: string[]; targets: { ts: unknown[]; lira: unknown[] } };
  assert.ok(!report.keywords.includes("py.str.order"));
  assert.deepEqual([report.targets.ts, report.targets.lira], [[], []]);
});

function blockersFor(keyword: string, target: string) {
  // Smallest IR that uses each language keyword.
  const fn = (params: unknown[], returns: unknown) => ({ op: "define", kind: "function", name: "f", modifiers: {}, params, returns, body: [] });
  const structural = () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{op:"ts.interface",name:"I",modifiers:{},heritage:[{name:"Base",args:["number"]}],members:[
    {kind:"ts.property_signature",name:"x",type:"number",readonly:true,optional:true},
    {kind:"ts.method_signature",name:"m",params:[],returns:"number"},
    {kind:"ts.index_signature",parameter:{name:"k",type:"string"},type:{kind:"ts.any"}},
    {kind:"ts.call_signature",params:[],returns:"number"},
    {kind:"ts.construct_signature",params:[],returns:{kind:"ts.type_literal",members:[]}},
  ]}]});
  const ir = {
    "ts.interface": structural,
    "ts.type.interface.heritage": structural,
    "ts.type.type_literal": structural,
    "ts.type.conditional": () => parse({from:"ts",source:"type C<T> = T extends string ? T : never;"}).ir,
    "ts.type.infer": () => parse({from:"ts",source:"type C<T> = T extends infer X ? X : never;"}).ir,
    "ts.type.computation_binder": () => parse({from:"ts",source:"type M<T> = {[K in keyof T]: T[K]};"}).ir,
    "ts.type.mapped": () => parse({from:"ts",source:"type M<T> = {[K in keyof T]: T[K]};"}).ir,
    "ts.type.mapped.readonly": () => parse({from:"ts",source:"type M<T> = {readonly [K in keyof T]: T[K]};"}).ir,
    "ts.type.mapped.optional": () => parse({from:"ts",source:"type M<T> = {[K in keyof T]?: T[K]};"}).ir,
    "ts.type.mapped.remap": () => parse({from:"ts",source:"type M<T> = {[K in keyof T as K extends string ? K : never]: T[K]};"}).ir,
    "ts.type.property_signature": structural,
    "ts.type.computed_property_signature": () => parse({from:"ts",source:"const key=Symbol(); interface I { [key]: number; }"}).ir,
    "ts.type.computed_key": () => parse({from:"ts",source:"const key=Symbol(); interface I { [key]: number; }"}).ir,
    "ts.type.method_signature": structural,
    "ts.type.index_signature": structural,
    "ts.type.call_signature": structural,
    "ts.type.construct_signature": structural,
    "ts.type.member.readonly": structural,
    "ts.type.member.optional": structural,
    "py.type.int": () => ({ module: { op: "module", name: "m", sourceKind: "python", gaps: ["", ""] }, body: [fn([{ name: "x", type: "py.int" }], "void")] }),
    "py.type.self": () => ({ module: { op: "module", name: "m", sourceKind: "python", gaps: ["", ""] }, body: [fn([{ name: "self", type: "py.self" }], "void")] }),
    "py.class": () => ({ module: { op: "module", name: "m", sourceKind: "python", gaps: ["", ""] }, body: [{ op: "define", kind: "class", name: "C", modifiers: {}, extends: null, implements: [], members: [] }] }),
    "ts.annotation.omitted": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: null }], "void")] }),
    "ts.lambda": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "define", kind: "constant", name: "g", modifiers: {}, type: null, init: { kind: "lambda", params: [], returns: "number", body: [{ op: "return", value: { kind: "literal", type: "number", value: 1 } }] } }] }),
    "ts.call.ordinary": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "call", callee: { kind: "ref", name: "print", ordinary: true }, args: [] }] }),
    "ts.import.type": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "import", source: "./a.js", style: "named", typeOnly: true, items: [{ name: "T", alias: null }] }] }),
    "ts.export.type": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "define", kind: "interface", name: "T", modifiers: {}, extends: null, implements: [], members: [] }, { op: "export", typeOnly: true, items: [{ name: "T", alias: null }] }] }),
    "ts.export.star": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "export", source: "./a.js", style: "star", items: [] }] }),
    "ts.export.from": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "export", source: "./a.js", items: [{ name: "f", alias: null }] }] }),
    "ts.type.any": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.any" } }], "void")] }),
    "ts.type.unknown": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.unknown" } }], "void")] }),
    "ts.type.generic": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.generic", name: "Box", args: ["number"] } }], "void")] }),
    "ts.type.object": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.object"}}],"void")]}),
    "ts.type.never": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.never"}}],"void")]}),
    "ts.type.symbol": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.symbol"}}],"void")]}),
    "ts.type.bigint": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.bigint"}}],"void")]}),
    "ts.type.literal": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.literal",form:"number",text:"1"}}],"void")]}),
    "ts.type.intersection": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.intersection",types:["A","B"]}}],"void")]}),
    "ts.type.tuple": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.tuple",elements:[{type:"number"}]}}],"void")]}),
    "ts.type.tuple.label": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.tuple",elements:[{label:"x",type:"number"}]}}],"void")]}),
    "ts.type.tuple.optional": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.tuple",elements:[{optional:true,type:"number"}]}}],"void")]}),
    "ts.type.tuple.rest": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.tuple",elements:[{rest:true,type:{kind:"list",element:"number"}}]}}],"void")]}),
    "ts.type.readonly_tuple": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"x",type:{kind:"ts.readonly_tuple",type:{kind:"ts.tuple",elements:[{type:"number"}]}}}],"void")]}),
    "ts.type.union": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.union", types: ["string", "number"] } }], "void")] }),
    "ts.type.readonly": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.readonly", element: "number" } }], "void")] }),
    "ts.type.paren": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.paren", type: "number" } }], "void")] }),
    "ts.side_effect_import": () => parse({from:"ts", source:'import "./init.mjs";'}).ir,
    "ts.import.default": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "import", source: "./a.js", style: "default", typeOnly: true, items: [{ name: "default", alias: "D" }] }] }),
    "ts.export.namespace": () => ({ module: { op: "module", name: "m", sourceKind: "module" }, body: [{ op: "export", source: "./a.js", style: "namespace", namespace: { name: "ns" }, items: [] }] }),
    "ts.type.undefined": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.undefined" } }], "void")] }),
    "ts.param.optional": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: "number", optional: true }], "void")] }),
    "ts.param.default": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: "number", default: { kind: "literal", type: "number", value: 1 } }], "void")] }),
    "ts.param.rest": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "xs", type: { kind: "list", element: "number" }, rest: true }], "void")] }),
    "ts.param.this": () => parse({from:"ts", source:"interface R {x:number} function f(this:R,n:number){return n}"}).ir,
    "ts.param.property": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "define", kind: "class", name: "C", modifiers: {}, extends: null, implements: [],
      members: [{ op: "define", kind: "constructor", name: "constructor", modifiers: {}, params: [{ kind: "ts.parameter_property", name: "x", type: "number", modifiers: ["private"] }], body: [] }] }] }),
    "ts.type_parameter": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "define", kind: "constant", name: "id", modifiers: {}, type: null,
      init: { kind: "lambda", receiver: "lexical", typeParams: ["T"], params: [{ name: "x", type: "T" }], returns: "T", expression: { kind: "ref", name: "x" } } }] }),
    "ts.type.keyof": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.keyof", type: "Box" } }], "void")] }),
    "ts.type.indexed": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.indexed", object: "Box", index: "K" } }], "void")] }),
    "ts.type_alias": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{op:"ts.type_alias",name:"A",modifiers:{},type:"number"}]}),
    "ts.type.function": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.type.function.parameter": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.type.function.optional": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.type.function.rest": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.type.function.this": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.type.parameter": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[fn([{name:"cb",type:{kind:"ts.function",typeParameters:[{name:"T"}],params:[{name:"this",type:"T"},{name:"x",type:"number",optional:true},{name:"rest",type:{kind:"list",element:"number"},rest:true}],returns:"void"}}],"void")]}),
    "ts.signature": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "ts.signature", name: "f", modifiers: {}, params: [{ name: "x", type: "number" }], returns: "void" }, fn([{ name: "x", type: "number" }], "void")] }),
    "ts.declare": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ op: "ts.signature", name: "g", modifiers: { declare: true }, params: [], returns: "void" }] }),
    "ts.binding_parameter": () => ({ module: { op: "module", name: "m", sourceKind: "script" },
      body: [fn([{ kind: "ts.binding_parameter", pattern: { kind: "ts.object_pattern", elements: [] }, type: null }], "void")] }),
    "ts.expression": () => ({ module: { op: "module", name: "m", sourceKind: "script" },
      body: [{ ...fn([], "void"), body: [{ op: "ts.expression", value: { kind: "invoke", receiver: { kind: "ref", name: "x" }, name: "run", args: [] } }] }] }),
    "ts.for_of": () => ({ module: { op: "module", name: "m", sourceKind: "script" },
      body: [{ ...fn([], "void"), body: [{ op: "ts.for_of", mode: "const", pattern: { kind: "ts.array_pattern", elements: [] }, iterable: { kind: "ref", name: "xs" }, body: [] }] }] }),
    "ts.for": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([], "void"),
      body: [{ op: "ts.for", init: [], condition: null, update: [], body: [{ op: "break" }] }] }] }),
    "ts.type_parameter.constraint": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "T" }], "void"), typeParams: ["T"], typeBounds: [{ constraint: "string" }] }] }),
    "ts.type_parameter.default": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "T" }], "void"), typeParams: ["T"], typeBounds: [{ default: "number" }] }] }),
    "ts.type.predicate": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.unknown" } }], { kind: "ts.predicate", parameter: "x", type: "string" })] }),
    "ts.type.asserts": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [fn([{ name: "x", type: { kind: "ts.unknown" } }], { kind: "ts.predicate", parameter: "x", asserts: true })] }),
    "ts.chain": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null),
      body: [{ op: "return", value: { kind: "ts.chain", base: { kind: "ref", name: "x" }, segments: [{ segment: "property", name: "length", optional: true }] } }] }] }),
    "ts.as": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null), body: [{ op: "return", value: { kind: "ts.as", expr: { kind: "ref", name: "x" }, annotation: {type:"string"} } }] }] }),
    "ts.angle": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null), body: [{ op: "return", value: { kind: "ts.angle", expr: { kind: "ref", name: "x" }, annotation: {type:"string"} } }] }] }),
    "ts.satisfies": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null), body: [{ op: "return", value: { kind: "ts.satisfies", expr: { kind: "ref", name: "x" }, annotation: {type:"string"} } }] }] }),
    "ts.non_null": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null), body: [{ op: "return", value: { kind: "ts.non_null", expr: { kind: "ref", name: "x" } } }] }] }),
    "ts.new": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null), body: [{ op: "return", value: { kind: "ts.new", target: { kind: "ref", name: "Set" }, typeArgs: [{type:"string"}], args: [], parens:true } }] }] }),
    "ts.typeof": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: "string" }], null),
      body: [{ op: "return", value: { kind: "ts.typeof", expr: { kind: "ref", name: "x" } } }] }] }),
    "ts.in": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"ts.in",left:{kind:"ref",name:"x"},right:{kind:"ref",name:"y"}}}]}]}),
    "ts.nullish": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"ts.nullish",left:{kind:"ref",name:"x"},right:{kind:"ref",name:"y"}}}]}]}),
    "ts.signed_number_literal": () => parse({from:"ts",source:"const x=-0;"}).ir,
    "ts.signed_bigint_literal": () => parse({from:"ts",source:"const x=-1n;"}).ir,
    "ts.grouped_binary": () => parse({from:"ts",source:"function f(a:number,b:number){return a+b}",sourceTrivia:"preserve"}).ir,
    "ts.grouped_unary": () => parse({from:"ts",source:"function f(a:number){return -a}",sourceTrivia:"preserve"}).ir,
    "ts.grouped_conditional": () => parse({from:"ts",source:"function f(a:boolean){return a?1:2}",sourceTrivia:"preserve"}).ir,
    "ts.expression_group": () => parse({from:"ts",source:"function f(a:number){return (a)}",sourceTrivia:"preserve"}).ir,
    "ts.binary_operator": () => parse({from:"ts",source:"function f(a:number,b:number){return a==b}"}).ir,
    "ts.bitwise_not": () => parse({from:"ts",source:"function f(a:number){return ~a}"}).ir,
    "ts.catch_pattern": () => parse({from:"ts",source:"function f(value:any){try{throw value;}catch({message}:any){return message;}}"}).ir,
    "ts.bigint_literal": () => parse({from:"ts",source:"function f(){return 1n;}"}).ir,
    "ts.regex_literal": () => parse({from:"ts",source:"export const r=/a/;"}).ir,
    "ts.comma": () => parse({from:"ts",source:"function bump(n:number){return 0;}function f(n:number){return (bump(n),n);}"}).ir,
    "ts.void": () => parse({from:"ts",source:"function f(n:number){return void n;}"}).ir,
    "ts.unary_plus": () => parse({from:"ts",source:"function f(a:number){return +a}"}).ir,
    "ts.template": () => parse({from:"ts",source:'function f(){return `a${"x"}b`}'}).ir,
    "ts.assignment_expression": () => parse({from:"ts",source:"function f(a:number,b:number){return a=b}"}).ir,
    "ts.update_expression": () => parse({from:"ts",source:"function f(a:number){return a++}"}).ir,
    "ts.delete": () => parse({from:"ts",source:"function f(a:any){return delete a.x}"}).ir,
    "ts.operator_statement": () => parse({from:"ts",source:"function f(a:any){delete a.x;}"}).ir,
    "ts.throw": () => parse({from:"ts",source:"function f(a:any){throw a;}"}).ir,
    "ts.variable_group": () => parse({from:"ts",source:"let a=1,b=a+1;"}).ir,
    "ts.do_while": () => parse({from:"ts",source:"function f(work:()=>void,again:()=>boolean){do{work();}while(again());}"}).ir,
    "ts.for_await_of": () => parse({from:"ts",source:"type Sink=(n:number)=>void; export async function run(items:AsyncIterable<number>,hit:Sink):Promise<number> {for await(const n of items){hit(n);}return 42;}"}).ir,
    "ts.destructuring_assign": () => parse({from:"ts",source:"function swap(a:number,b:number){let x=a;let y=b;[x,y]=[y,x];return [x,y];}"}).ir,
    "ts.for_in": () => parse({from:"ts",source:"function f(obj:object,hit:(key:string)=>void){for(const key in obj){hit(key);}}"}).ir,
    "ts.switch": () => parse({from:"ts",source:"function f(x:number){switch(x){case 0:case 1:break;default:return;}}"}).ir,
    "ts.switch_break": () => parse({from:"ts",source:"function f(x:number){switch(x){case 0:case 1:break;default:return;}}"}).ir,
    "ts.lexical_block": () => parse({from:"ts",source:"export function f(){ { return 1; } }",sourceTrivia:"preserve"}).ir,
    "ts.nested_function": () => parse({from:"ts",source:"function f(){function h(){return 1}return h();}"}).ir,
    "ts.native_callable": () => parse({from:"ts",source:"const f=async()=>1;"}).ir,
    "ts.iife": () => parse({from:"ts",source:"const p=(async()=>1)();"}).ir,
    "ts.iife_chain": () => parse({from:"ts",source:"const p=(async()=>1)().then(f);"}).ir,
    "ts.source_trivia": () => parse({from:"ts",source:"// head\nconst x=1;",sourceTrivia:"preserve"}).ir,
    "ts.namespace": () => parse({from:"ts",source:"namespace N {export const x=1;}"}).ir,
    "ts.type.const_parameter": () => parse({from:"ts",source:"export function keep<const T>(x:T):T{return x;}"}).ir,
    "ts.export.default": () => parse({from:"ts",source:"export default function identity(x:number):number{return x;}"}).ir,
    "ts.generator": () => parse({from:"ts",source:"function* g(){}"}).ir,
    "ts.generator_expression": () => parse({from:"ts",source:"const g=function*(){};"}).ir,
    "ts.yield": () => parse({from:"ts",source:"function* g(){yield 1;}"}).ir,
    "ts.instantiation": () => parse({from:"ts",source:"function id<T>(x:T):T{return x;} const f=id<number>;"}).ir,
    "ts.await": () => parse({from:"ts",source:"async function f(){return await 1;}"}).ir,
    "ts.native_expression_statement": () => parse({from:"ts",source:"async function f(){await 1;}"}).ir,
    "ts.computed_member": () => parse({from:"ts",source:"const key='m';class C{[key](){return 1;}}"}).ir,
    "ts.spread": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"list",elements:[{kind:"ts.spread",expr:{kind:"ref",name:"x"}}]}}]}]}),
    "ts.array_hole": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"list",elements:[{kind:"ts.spread",expr:{kind:"ref",name:"x"}},{kind:"ts.array_hole"}]}}]}]}),
    "ts.object": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"ts.object",properties:[{property:"spread",value:{kind:"ref",name:"x"}},{property:"computed",key:{kind:"ref",name:"x"},value:{kind:"ref",name:"y"}}]}}]}]}),
    "ts.object.spread": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"ts.object",properties:[{property:"spread",value:{kind:"ref",name:"x"}},{property:"computed",key:{kind:"ref",name:"x"},value:{kind:"ref",name:"y"}}]}}]}]}),
    "ts.object.computed": () => ({module:{op:"module",name:"m",sourceKind:"script"},body:[{...fn([],null),body:[{op:"return",value:{kind:"ts.object",properties:[{property:"spread",value:{kind:"ref",name:"x"}},{property:"computed",key:{kind:"ref",name:"x"},value:{kind:"ref",name:"y"}}]}}]}]}),
    "ts.instanceof": () => ({ module: { op: "module", name: "m", sourceKind: "script" }, body: [{ ...fn([{ name: "x", type: { kind: "ts.unknown" } }], null),
      body: [{ op: "return", value: { kind: "ts.instanceof", left: { kind: "ref", name: "x" }, right: { kind: "ref", name: "Map" } } }] }] }),
  }[keyword];
  assert.ok(ir, `add a minimal IR for ${keyword}`);
  const sample = ir();
  assert.ok(sample, `add a minimal IR for ${keyword}`);
  const found = (blockers(sample, target) as { keyword: string; message: string }[]).filter(b => b.keyword === keyword);
  if(keyword==="ts.generator"){
    const asyncIr=parsedIr(parse({from:"ts",source:"export async function* values(n:number):AsyncGenerator<number,void,unknown>{yield n;}"}), "async generator");
    assert.ok("nativeAsyncGeneratorText" in asyncIr.body[0] && asyncIr.body[0].nativeAsyncGeneratorText);
    assert.ok((blockers(asyncIr,target) as { keyword: string }[]).some(b=>b.keyword===keyword));
  }
  if(keyword==="ts.export.default"){
    const cls=parsedIr(parse({from:"ts",source:"export default class Service {value:number;constructor(x:number){this.value=x;}read():number{return this.value;}}"}), "default class");
    assert.ok((blockers(cls,target) as { keyword: string }[]).some(b=>b.keyword===keyword));
  }
  assert.ok(found.length, `${keyword} is blocked for ${target}`);
  return found;
}

test("corpus report reads directories without executing code and hides paths unless asked", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = (...args: string[]) => spawnSync(process.execPath, ["tools/corpus_report.mts", ...args], { cwd: path.join(root, ".."), encoding: "utf8" });
  const dir = path.join(root, "lira_output/py/notes_app");
  const hidden = run(dir);
  assert.equal(hidden.status, 0, hidden.stderr);
  assert.match(hidden.stdout, /^Files: 5 /);
  assert.match(hidden.stdout, /\| py\.syntax\.\w+ \| \d+ \|/);
  assert.doesNotMatch(hidden.stdout, /memory_store/);
  assert.match(run("--paths", dir).stdout, /\| memory_store\.py \|/);
});
