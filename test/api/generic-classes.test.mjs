// LIRA-115 (D113): a class may declare plain, constrained and defaulted type
// parameters (TypeScript only), with the exact type nodes of D105-D110.
// Class heritage with type arguments outside the checked local generic-extends
// pilot and class type parameter modifiers remain opaque; LIRA-130 models native generic interfaces.
// In a generic class a constructor
// with parameter properties kept its exact text (D113, and since LIRA-116,
// D114, in every class). D115 models it as written, with ts.parameter_property
// parameters printed back in the constructor signature: still no field or
// write is synthesized, so own-key order and field initializers stay
// TypeScript's under every class-field configuration (see also
// parameter-property-order.test.mjs).
// Sources are authored shapes of the named VS Code classes;
// runtime checks run only these authored sources and their reprints.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { convert, roundTrip } from "@mmilad/lira/typescript";
import { importJSON, importTypeScript, serializeIR, operations } from "../../tools/bidirectional/index.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";
import { nativeClassExtendsReadMode } from "../../tools/bidirectional/native-projections.mjs";
import { gate } from "../../tools/ts_directive_gate.mjs";
import { compileProject } from "../../tools/ts_project_gate.mjs";

const slice = (source, span) => source.slice(span.start, span.end);
const read = source => {
  const r = importTypeScript(source);
  assert.ok(r.ir, JSON.stringify(r.errors));
  return r;
};
const codes = r => r.diagnostics.map(d => d.code).sort((a, b) => a - b);
// The reprint reads back to the same IR, links and diagnostics.
function same(source) {
  const trip = roundTrip(source);
  assert.equal(trip.ok, true, JSON.stringify(trip.errors));
  const [before, after] = [read(source), read(trip.code)];
  assert.deepEqual(after.ir.body, before.ir.body);
  assert.deepEqual(after.links, before.links);
  assert.deepEqual(codes(after), codes(before));
  const json = convert({ from: "ts", source }, { target: "json" }).files[0].code;
  assert.equal(convert({ from: "json", source: json }, { target: "ts" }).files[0].code, trip.code);
  return trip;
}
// Also the same native syntax tree.
function exact(source) {
  const g = gate(source);
  assert.deepEqual([g.roundTrip, g.nativeAst], ["equal", "equal"], JSON.stringify(g.firstNativeAstDifference ?? g.errors));
  return same(source);
}
// Strict NodeNext with verbatimModuleSyntax: the same compiler diagnostics before and after the reprint.
function nodeNext(source) {
  const output = convert({ from: "ts", source }, { target: ["ts"] }).files.find(f => f.target === "ts");
  assert.ok(output, source);
  const check = code => compileProject({ "a.ts": code }, { verbatimModuleSyntax: true }).diagnostics;
  const before = check(source);
  assert.deepEqual(check(output.code).map(d => d.canonical), before.map(d => d.canonical));
  return before.map(d => d.code);
}
// The four class-field configurations: target ES2015 or ES2022, with define or assignment semantics.
const MODES = [
  ["ES2015 define", ts.ScriptTarget.ES2015, true], ["ES2015 assign", ts.ScriptTarget.ES2015, false],
  ["ES2022 assign", ts.ScriptTarget.ES2022, false], ["ES2022 define", ts.ScriptTarget.ES2022, true],
];
// Strict type check of one in-memory file under a mode (no emit, nothing runs).
function diagnose(code, target, define) {
  const options = { strict: true, noEmit: true, skipLibCheck: true, target, module: ts.ModuleKind.ESNext, useDefineForClassFields: define };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (file, version) => file === "a.ts" ? ts.createSourceFile(file, code, version, true) : getSourceFile(file, version);
  host.fileExists = file => file === "a.ts" || ts.sys.fileExists(file);
  host.readFile = file => file === "a.ts" ? code : ts.sys.readFile(file);
  return ts.getPreEmitDiagnostics(ts.createProgram(["a.ts"], options, host)).map(d => d.code);
}
function load(code, names, target = ts.ScriptTarget.ES2022, define = undefined) {
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target, useDefineForClassFields: define } }).outputText;
  return new Function("exports", js + `\nreturn { ${names.join(", ")} };`)({});
}
const shape = members => members.map(m => m.op === "opaque" ? ["opaque", m.syntax] : [m.kind, m.name, Object.keys(m.modifiers ?? {}).sort().join(" ")]);
// No synthesized parameter-property field, write or receiver link.
function noSynthesis(r, cls, names) {
  assert.ok(!cls.members.some(m => m.kind === "property" && names.includes(m.name)), JSON.stringify(shape(cls.members)));
  const text = JSON.stringify(cls);
  for (const name of names) assert.ok(!text.includes(`"op":"set","target":{"kind":"member","parts":["this","${name}"]}`), name);
  // Every link has a path; no write fact names a parameter property.
  assert.ok(r.links.every(l => typeof l.at === "string"));
  assert.deepEqual(operations(r.ir).filter(e => names.includes(e.name) && e.action !== "read"), []);
}
// D115: the constructor is modeled; each parameter property keeps its exact
// declaration span (modifiers included) and its modifiers in source order.
function properties(source, r, path) {
  const [classAt, memberAt] = path.match(/\d+/g).map(Number);
  const ctor = r.ir.body[classAt].members[memberAt];
  assert.deepEqual([ctor.op, ctor.kind], ["define", "constructor"], path);
  return ctor.params.flatMap((p, i) => p.kind === "ts.parameter_property"
    ? [[p.name, p.modifiers, slice(source, r.spans[`${path}/params/${i}`])]] : []);
}

test("ArrayQueue<T>: the parameter-property constructor is modeled as written; TS2729 only under ES2022 define", () => {
  const source = "export class ArrayQueue<T> {\n  private firstIdx = 0\n  private lastIdx = this.items.length\n" +
    "  constructor(private readonly items: readonly T[]) {\n  }\n" +
    "  get length(): number {\n    return this.lastIdx\n  }\n" +
    "  peek(): readonly T[] {\n    return this.items\n  }\n}\n";
  const r = read(source);
  const cls = r.ir.body[0];
  assert.deepEqual([cls.kind, cls.name, cls.typeParams, cls.typeBounds], ["class", "ArrayQueue", ["T"], undefined]);
  assert.deepEqual(shape(cls.members), [
    ["property", "firstIdx", "private"], ["property", "lastIdx", "private"], ["constructor", "constructor", ""],
    ["getter", "length", ""], ["method", "peek", ""],
  ]);
  assert.deepEqual(properties(source, r, "/body/0/members/2"), [["items", ["private", "readonly"], "private readonly items: readonly T[]"]]);
  assert.deepEqual(cls.members[2].body, []);
  assert.deepEqual(cls.members[1].init, { kind: "member", parts: ["this", "items", "length"] });
  noSynthesis(r, cls, ["items"]);
  // `this` binds to the class or the method; `this.items` is an unproven member read, so `items` has no link.
  assert.deepEqual(r.links.filter(l => l.name === "items"), []);
  assert.deepEqual(r.links.filter(l => l.at.startsWith("/body/0/members/1/")).map(l => [l.name, l.binding]), [["this", "/body/0"]]);
  // The reader pins ES2022 with define semantics.
  assert.deepEqual(codes(r), [2729]);
  const trip = exact(source);
  assert.ok(trip.code.includes("export class ArrayQueue<T> {"), trip.code);
  assert.deepEqual(nodeNext(source), [2729]);
  for (const [label, target, define] of MODES) {
    const failing = label === "ES2022 define";
    for (const code of [source, trip.code]) {
      assert.deepEqual(diagnose(code, target, define), failing ? [2729] : [], label);
      const { ArrayQueue } = load(code, ["ArrayQueue"], target, define);
      if (failing) assert.throws(() => new ArrayQueue([1, 2]), TypeError, label);
      else assert.deepEqual([new ArrayQueue([1, 2]).length, new ArrayQueue([1, 2]).peek()], [2, [1, 2]], label);
    }
  }
});

test("Box<T>: own-key order stays TypeScript's in all four modes; no field or write is synthesized", () => {
  const source = "export class Box<T> {\n  a = 1\n  b = 2\n  constructor(public value: T) {\n  }\n  get(): T {\n    return this.value\n  }\n}\n" +
    "export function run() {\n  return Object.keys(new Box(3))\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  const cls = r.ir.body[0];
  assert.deepEqual(shape(cls.members), [["property", "a", ""], ["property", "b", ""], ["constructor", "constructor", ""], ["method", "get", ""]]);
  assert.deepEqual(cls.members[2].params, [{ kind: "ts.parameter_property", name: "value", type: "T", modifiers: ["public"] }]);
  assert.deepEqual(properties(source, r, "/body/0/members/2"), [["value", ["public"], "public value: T"]]);
  noSynthesis(r, cls, ["value"]);
  // A read of this.value stays an unproven member access: only the receiver links.
  assert.deepEqual(r.links.filter(l => l.at.startsWith("/body/0/members/3/")).map(l => [l.name, l.binding]), [["this", "/body/0/members/3"]]);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), []);
  for (const [label, target, define] of MODES) {
    for (const code of [source, trip.code]) {
      assert.deepEqual(diagnose(code, target, define), [], label);
      const { Box, run } = load(code, ["Box", "run"], target, define);
      assert.deepEqual(run(), ["value", "a", "b"], label);
      assert.equal(new Box(3).get(), 3, label);
    }
  }
});

test("a generic subclass keeps super order and its parameter properties as written; the plain base keeps its members", () => {
  const source = "export class Base {\n  order: string[] = []\n  constructor(tag: string) {\n    this.order.push(tag)\n  }\n}\n" +
    "export class Child<T> extends Base {\n  extra = 1\n  constructor(public value: T) {\n    super(\"base\")\n    this.order.push(\"child\")\n  }\n}\n" +
    "export function run(): string[] {\n  return Object.keys(new Child(5))\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  assert.deepEqual([r.ir.body[1].extends, r.ir.body[1].typeParams], ["Base", ["T"]]);
  assert.deepEqual(shape(r.ir.body[1].members), [["property", "extra", ""], ["constructor", "constructor", ""]]);
  assert.deepEqual(properties(source, r, "/body/1/members/1"), [["value", ["public"], "public value: T"]]);
  // The authored body: super("base"), then the push; no write of value.
  assert.deepEqual(r.ir.body[1].members[1].body.map(s => s.op), ["super", "call"]);
  noSynthesis(r, r.ir.body[1], ["value"]);
  const trip = same(source);
  assert.deepEqual(nodeNext(source), []);
  for (const [label, target, define] of MODES) {
    const keys = [];
    for (const code of [source, trip.code]) {
      const { Child, run } = load(code, ["Child", "run"], target, define);
      const child = new Child(5);
      assert.deepEqual([child.order, child.value, child.extra], [["base", "child"], 5, 1], label);
      keys.push(run());
    }
    assert.deepEqual(keys[1], keys[0], label);
  }
});

test("CallbackIterable<T>: static and instance members keep their order, scope and receiver links", () => {
  const source = "export class CallbackIterable<T> {\n" +
    "  public static readonly empty = new CallbackIterable<never>(_callback => {\n  })\n" +
    "  constructor(public readonly iterate: (callback: (item: T) => boolean) => void) {\n  }\n" +
    "  forEach(handler: (item: T) => void): void {\n    this.iterate(item => {\n      handler(item)\n      return true\n    })\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  const cls = r.ir.body[0];
  assert.deepEqual(cls.typeParams, ["T"]);
  assert.deepEqual(shape(cls.members), [["property", "empty", "public readonly static"], ["constructor", "constructor", ""], ["method", "forEach", ""]]);
  assert.deepEqual(properties(source, r, "/body/0/members/1"),
    [["iterate", ["public", "readonly"], "public readonly iterate: (callback: (item: T) => boolean) => void"]]);
  // LIRA-122: construction with type arguments uses native structured syntax.
  assert.equal(cls.members[0].init.kind, "ts.new");
  assert.equal(cls.members[0].init.typeArgs.length, 1);
  noSynthesis(r, cls, ["iterate"]);
  const forEach = "/body/0/members/2";
  assert.deepEqual(r.links.filter(l => l.at.startsWith(forEach + "/")).map(l => [l.name, l.binding]), [
    ["this", forEach], ["handler", forEach + "/params/0"], ["item", forEach + "/body/0/args/0/params/0"],
  ]);
  const trip = same(source);
  assert.deepEqual(nodeNext(source), []);
  for (const code of [source, trip.code]) {
    const { CallbackIterable } = load(code, ["CallbackIterable"]);
    const seen = [];
    new CallbackIterable(cb => { cb(1); cb(2); }).forEach(x => seen.push(x));
    assert.deepEqual(seen, [1, 2]);
    assert.ok(CallbackIterable.empty instanceof CallbackIterable);
  }
});

test("MonotonousArray<T>: a static read binds to the class, instance writes to the method's receiver", () => {
  const source = "export class MonotonousArray<T> {\n  public static assertInvariants: boolean = false\n" +
    "  private _findLastMonotonousLastIdx = 0\n  private _prevFindLastPredicate: ((item: T) => boolean) | undefined\n" +
    "  constructor(private readonly _array: readonly T[]) {\n  }\n" +
    "  findLastMonotonous(predicate: (item: T) => boolean): T | undefined {\n" +
    "    if (MonotonousArray.assertInvariants) {\n      this._prevFindLastPredicate = predicate\n    }\n    return undefined\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  const cls = r.ir.body[0];
  assert.deepEqual(shape(cls.members), [
    ["property", "assertInvariants", "public static"], ["property", "_findLastMonotonousLastIdx", "private"],
    ["property", "_prevFindLastPredicate", "private"], ["constructor", "constructor", ""], ["method", "findLastMonotonous", ""],
  ]);
  assert.deepEqual(properties(source, r, "/body/0/members/3"), [["_array", ["private", "readonly"], "private readonly _array: readonly T[]"]]);
  noSynthesis(r, cls, ["_array"]);
  // LIRA-128: the grouped native callback preserves its binder name and span.
  const paren = cls.members[2].type.types[0];
  assert.deepEqual(paren,{kind:"ts.paren",type:{kind:"ts.function",params:[{name:"item",type:"T"}],returns:"boolean"}});
  const method = "/body/0/members/4";
  assert.deepEqual(r.links.filter(l => l.name === "MonotonousArray").map(l => l.binding), ["/body/0"]);
  assert.deepEqual(r.links.filter(l => l.at.startsWith(method + "/") && l.name === "this").map(l => l.binding), [method]);
  same(source);
  assert.deepEqual(nodeNext(source), []);
});

test("constrained and defaulted class type parameters keep their exact bounds; a constructor without parameter properties stays modeled", () => {
  const source = "export class Pair<K extends string, V = number> {\n  constructor() {\n  }\n" +
    "  first(k: K): V | undefined {\n    return undefined\n  }\n}\n" +
    "export class Keyed<T extends object, K extends keyof T = keyof T> {\n  pick(k: K): T[K] | undefined {\n    return undefined\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(codes(r), []);
  assert.deepEqual([r.ir.body[0].typeParams, r.ir.body[0].typeBounds], [["K", "V"], [{ constraint: "string" }, { default: "number" }]]);
  assert.deepEqual(shape(r.ir.body[0].members), [["constructor", "constructor", ""], ["method", "first", ""]]);
  assert.deepEqual(r.ir.body[1].typeBounds[1], { constraint: { kind: "ts.keyof", type: "T" }, default: { kind: "ts.keyof", type: "T" } });
  assert.deepEqual(["/body/0/typeBounds/0", "/body/0/typeBounds/1", "/body/1/typeBounds/1"].map(p => slice(source, r.spans[p])),
    ["K extends string", "V = number", "K extends keyof T = keyof T"]);
  const trip = exact(source);
  assert.ok(trip.code.includes("export class Keyed<T extends object, K extends keyof T = keyof T> {"), trip.code);
  assert.deepEqual(nodeNext(source), []);
});

test("class generic heritage and class type parameter modifiers keep the declaration opaque", () => {
  for (const [label, source, at] of [
    ["generic implements", "export interface Face<T> {\n  v: T\n}\nexport class Impl<T> implements Face<T> {\n  v!: T\n}\n", 1],
    ["const type parameter", "export class C<const T> {\n}\n", 0],
    ["variance modifier", "export class V<out T> {\n}\n", 0],
  ]) {
    const r = read(source);
    assert.deepEqual([r.ir.body[at].op, r.ir.body[at].syntax], ["opaque", "ClassDeclaration"], label);
    exact(source);
    nodeNext(source);
  }
  // LIRA-279: this former opaque empty generic-extends case is eligible now;
  // the previous checked reader still preserves its exact old declaration.
  const genericBase="export class Base<T> {\n}\nexport class Derived<T> extends Base<T> {\n}\n";
  assert.deepEqual(read(genericBase).ir.body[1].nativeExtends,{kind:"ts.generic",name:"Base",args:["T"]});
  exact(genericBase);assert.deepEqual(nodeNext(genericBase),[]);
  const previous=roundTrip(genericBase,undefined,{[nativeClassExtendsReadMode]:false});
  assert.equal(previous.ok,true);assert.equal(previous.before.ir.body[1].op,"opaque");
  assert.equal(previous.before.ir.body[1].text,"export class Derived<T> extends Base<T> {\n}");
  // A generic class may extend a plain base; its runtime base is the named class.
  const plainBase = "export class Base {\n}\nexport class Derived<T> extends Base {\n  keep(x: T): T {\n    return x\n  }\n}\n";
  const r = read(plainBase);
  assert.deepEqual([r.ir.body[1].extends, r.ir.body[1].typeParams], ["Base", ["T"]]);
  exact(plainBase);
  assert.deepEqual(nodeNext(plainBase), []);
});

// LIRA-116 (D114) split the former non-generic control: natively every
// parameter-property constructor kept its text and Lira and Python refuse
// it with a reason; the portable path is the explicit form in the source.
// D115 models the native form as written; the refusal is ts.param.property.
test("non-generic native: initialized fields above the modeled constructor keep their own-key order", () => {
  const source = "export class Plain {\n  prefix: number = 1\n  copy: number = this.prefix\n  constructor(public x: number) {\n  }\n}\n";
  const r = read(source);
  const cls = r.ir.body[0];
  assert.deepEqual(shape(cls.members), [["property", "prefix", ""], ["property", "copy", ""], ["constructor", "constructor", ""]]);
  assert.deepEqual(properties(source, r, "/body/0/members/2"), [["x", ["public"], "public x: number"]]);
  noSynthesis(r, cls, ["x"]);
  const trip = exact(source);
  assert.deepEqual(nodeNext(source), []);
  for (const [label, target, define] of MODES) {
    for (const code of [source, trip.code]) {
      assert.deepEqual(diagnose(code, target, define), [], label);
      const { Plain } = load(code, ["Plain"], target, define);
      const p = new Plain(5);
      assert.deepEqual([Object.keys(p), p.copy], [["x", "prefix", "copy"], 1], label);
    }
  }
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking && i.keyword === "ts.param.property");
    assert.deepEqual(found.map(i => i.path), ["/body/0/members/2/params/0"], target);
    assert.match(found[0].message, /D115/, target);
  }
});

test("non-generic native: a class whose state is only its parameter properties is modeled too", () => {
  const source = "export class Plain {\n  constructor(public x: number) {\n  }\n  twice(): number {\n    return this.x * 2\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[0].members), [["constructor", "constructor", ""], ["method", "twice", ""]]);
  noSynthesis(r, r.ir.body[0], ["x"]);
  assert.deepEqual(properties(source, r, "/body/0/members/0"), [["x", ["public"], "public x: number"]]);
  assert.equal(slice(source, r.spans["/body/0/members/0"]), "constructor(public x: number) {\n  }");
  // same(), not exact(): the writer parenthesizes the modeled `this.x * 2`
  // (a known printer normalization), so only the raw AST of that return differs.
  const trip = same(source);
  assert.ok(trip.code.includes("  constructor(public x: number) {\n"), trip.code);
  for (const [label, target, define] of MODES) {
    for (const code of [source, trip.code]) {
      const { Plain } = load(code, ["Plain"], target, define);
      assert.deepEqual([Object.keys(new Plain(3)), new Plain(3).twice()], [["x"], 6], label);
    }
  }
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
});

test("non-generic portable: the explicit form written in the source reaches Lira and Python", () => {
  const source = "export class Plain {\n  x: number\n  constructor(x: number) {\n    this.x = x\n  }\n  twice(): number {\n    return this.x * 2\n  }\n}\n";
  const r = read(source);
  assert.deepEqual(shape(r.ir.body[0].members), [["property", "x", ""], ["constructor", "constructor", ""], ["method", "twice", ""]]);
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target).sort(), ["lira", "py", "ts"]);
  assert.deepEqual(out.issues.filter(i => i.blocking), []);
  const trip = same(source);
  for (const [label, target, define] of MODES) {
    for (const code of [source, trip.code]) {
      const { Plain } = load(code, ["Plain"], target, define);
      assert.deepEqual([Object.keys(new Plain(3)), new Plain(3).twice()], [["x"], 6], label);
    }
  }
});

test("Lira and Python refuse class type parameters; version 2; non-generic classes stay version 1", () => {
  const source = "export class Pair<K extends string, V> {\n  constructor() {\n  }\n}\n";
  const out = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["lira", "py"]) {
    const found = out.issues.filter(i => i.target === target && i.blocking).map(i => [i.keyword, i.path]);
    for (const expected of [["ts.type_parameter", "/body/0/typeParams/0"], ["ts.type_parameter", "/body/0/typeParams/1"], ["ts.type_parameter.constraint", "/body/0/typeBounds/0/constraint"]])
      assert.ok(found.some(([k, p]) => k === expected[0] && p === expected[1]), target + " " + expected + JSON.stringify(found));
    assert.ok(out.issues.some(i => i.target === target && /LIRA-115/.test(i.message)), target);
  }
  const r = read(source);
  assert.deepEqual(keywordsOf(r.ir).filter(k => k.path.startsWith("/body/0/type")).map(k => k.keyword),
    ["ts.type_parameter", "ts.type_parameter", "ts.type_parameter.constraint", "type.string"]);
  assert.equal(JSON.parse(serializeIR(r.ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: r.ir })).errors[0].code, "unsupported-ir-version");
  // D115: a non-generic parameter-property constructor is modeled with a
  // ts.parameter_property (version 2, refused by Lira); the explicit form
  // stays version 1 and portable.
  const kept = read("export class P {\n  constructor(private x: number) {\n  }\n}\n");
  assert.equal(JSON.parse(serializeIR(kept.ir).code).version, 2);
  assert.equal(importJSON(JSON.stringify({ version: 1, ir: kept.ir })).errors[0].code, "unsupported-ir-version");
  assert.ok(convert({ from: "ts", source: "class P {\n  constructor(private x: number) {\n  }\n}\n" }, { target: ["lira"] }).issues.some(i => i.blocking && i.keyword === "ts.param.property"));
  const explicit = "class P {\n  private x: number\n  constructor(x: number) {\n    this.x = x\n  }\n}\n";
  assert.equal(JSON.parse(serializeIR(read(explicit).ir).code).version, 1);
  assert.deepEqual(convert({ from: "ts", source: explicit }, { target: ["lira"] }).issues.filter(i => i.blocking), []);
});
