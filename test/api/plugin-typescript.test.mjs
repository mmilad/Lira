// LIRA-207 (issue 108): TypeScript source for external writers.
import test from "node:test";
import assert from "node:assert/strict";
import { createLira, defineWriter, portableV1, portableV1R2, portableV1R3, portableV1R4, preparePortableV1 } from "../../api/plugin.mjs";
import { typescript, convert } from "../../api/typescript.mjs";

const revisions = { r1: portableV1, r2: portableV1R2, r3: portableV1R3, r4: portableV1R4 };
function host() {
  const seen = {};
  const writers = Object.entries(revisions).map(([id, accepts]) => defineWriter({ id, accepts, supports: accepts.features,
    emit(context) { seen[id] = context; return { files: [{ name: id + ".txt", code: context.ir.body.map(f => f.name).join() }] }; } }));
  return { seen, lira: createLira({ plugins: [typescript, ...writers] }) };
}
const input = source => ({ from: "ts", source });
const program = [
  "export function clamp(n: number, strict: boolean): number {", "  // a comment", "  if (small(n) && strict) {", "    return -1;",
  "  } else if (n > 1e3) {", "    return 1000;", "  }", "  let twice: number = n * 2;", "  twice = twice - 1;", "  return twice;", "}",
  "function small(n: number): boolean { return n < 0; }",
].join("\n");
const withoutIds = value => JSON.parse(JSON.stringify(value, (key, child) => key === "id" ? undefined : child));

test("a writer receives the portable program with original TypeScript ranges", () => {
  const { lira, seen } = host();
  const result = lira.convert(input(program), { target: ["r4", "lira", "ts"] });
  assert.deepEqual([result.ok, result.issues], [true, []]);
  assert.deepEqual(result.files.map(f => f.target), ["r4", "lira", "ts"]);
  assert.deepEqual(result.files.slice(1), convert(input(program), { target: ["lira", "ts"] }).files);

  // The same data that the built-in Lira output of this program gives.
  const { document, provenance, contract, ir } = seen.r4;
  const portable = preparePortableV1({ from: "lira", source: result.files[1].code }, { contractRevision: portableV1R4.revision });
  assert.deepEqual(document, portable.snapshot.document);
  assert.deepEqual([contract, "sourceKind" in ir.module], [portableV1R4, false]);
  assert.deepEqual(ir.body[0].body[0].then[0].value, { kind: "literal", type: "number", value: -1 });

  assert.deepEqual([provenance.input, provenance.language, provenance.text], ["source", "typescript", program]);
  assert.deepEqual([provenance.spans, provenance.links], [result.spans, result.links]);
  const at = path => program.slice(provenance.spans[path].start, provenance.spans[path].end);
  assert.equal(at("/body/0/body/0/condition/left"), "small(n)");
  assert.equal(at("/body/0/body/2"), "twice = twice - 1;");
  assert.equal(at("/body/1"), "function small(n: number): boolean { return n < 0; }");
  assert.ok(Object.isFrozen(provenance.spans) && Object.isFrozen(ir.body[0]));
});

test("writer issues point at the TypeScript source", () => {
  const writer = defineWriter({ id: "picky", accepts: portableV1R4, supports: portableV1R4.features,
    check: () => [{ code: "no-product", message: "No products.", path: "/body/0/body/1/init" }], emit: () => ({}) });
  const result = createLira({ plugins: [typescript, writer] }).convert(input(program), { target: "picky" });
  const [found] = result.issues;
  assert.deepEqual([result.ok, found.line, found.column, program.slice(found.start, found.end)], [false, 8, 23, "n * 2"]);
});

test("each writer is admitted on its own and refusals name the TypeScript place", () => {
  const { lira, seen } = host();
  const result = lira.convert(input(program), { target: ["r1", "r2", "r3", "r4"] });
  assert.deepEqual(result.files.map(f => f.target), ["r4"]);
  assert.deepEqual(Object.keys(seen), ["r4"]);
  assert.deepEqual(result.issues.filter(i => i.target === "r3").map(i => [i.keyword, i.path, i.line, i.message]),
    [["expr.call", "/body/0/body/0/condition/left", 3, "Contract lira.portable.v1.r3 does not include expr.call. Contract lira.portable.v1.r4 does."]]);
  assert.deepEqual(result.issues.filter(i => i.target === "r2").map(i => i.keyword), ["expr.call", "decl.variable", "stmt.assign"]);
  assert.equal(lira.convert(input("export function f(a: number): number { return a; }"), { target: ["r1", "r2", "r3", "r4"] }).ok, true);
});

test("TypeScript outside the contract is refused with its place and never reaches a writer", () => {
  const { lira, seen } = host();
  const f = body => `function f(a: number, b: boolean): number {\n  ${body}\n}`;
  for (const [source, keyword, path, text] of [
    [f("return a % 2;"), "ts.binary_operator", "/body/0/body/0/value", "a % 2"],
    [f("a += 1; return a;"), "stmt.update", "/body/0/body/0", "a += 1;"],
    [f("return b ? 1 : a;"), "expr.conditional", "/body/0/body/0/value", "b ? 1 : a"],
    [f("return -a;"), "expr.unary.-", "/body/0/body/0/value", "-a"],
    ["function f(a: number): boolean { return a === 1; }", "expr.binary.==", "/body/0/body/0/value", "a === 1"],
    ["const one = 1;", undefined, "/body/0", "const one = 1;"],
    ["class Box {}", "decl.class", "/body/0", "class Box {}"],
    ["function f(a: number) { return a; }", "type.inferred", "/body/0/returns", "function f(a: number) { return a; }"],
    ["function f(a: number): number { return Math.abs(a); }", "expr.member", "/body/0/body/0/value/callee", "Math.abs"],
    ["function f(a: number): number { do { return a; } while (true); }", "ts.syntax.DoStatement", "/body/0/body/0", "do { return a; } while (true);"],
  ]) {
    const result = lira.convert(input(source), { target: ["r1", "r4", "ts"] });
    const found = result.issues.find(i => i.target === "r4" && i.keyword === keyword);
    assert.ok(found, keyword + " " + JSON.stringify(result.issues));
    assert.deepEqual([found.blocking, found.path, source.slice(found.start, found.end)], [true, path, text], keyword);
    assert.deepEqual(result.files.map(x => x.target), ["ts"], keyword);
  }
  const strict = lira.convert({ ...input("function f(a: number): number { return a; }"), sourceTrivia: "preserve" }, { target: ["r4", "ts"] });
  assert.deepEqual(strict.files.map(x => x.target), ["ts"]);
  assert.ok(strict.issues.some(i => i.target === "r4" && i.keyword === "ts.source_trivia"));
  assert.deepEqual(seen, {});
});

test("a program with a TypeScript error is refused even where Lira accepts it", () => {
  const { lira, seen } = host();
  for (const [source, code, line] of [
    ["function g(a: number): number { return a; }\nfunction f(a: number): number {\n  return g;\n}", 2322, 3],
    ["function f(a: number): string {\n  return a;\n}", 2322, 2],
    ["function f(a: number): number { return a; }\nfunction g(a: number): number {\n  return f(a, a);\n}", 2554, 3],
  ]) {
    const result = lira.convert(input(source), { target: ["r1", "r4", "ts"] });
    assert.deepEqual(result.files.map(x => x.target), ["ts"], source);
    for (const target of ["r1", "r4"]) assert.ok(result.issues.some(i => i.target === target && i.blocking), target + source);
    assert.ok(result.issues.some(i => i.tsCode === code && i.line === line && !i.blocking), source);
  }
  const [refused] = lira.convert(input("function g(a: number): number { return a; }\nfunction f(a: number): number { return g; }"), { target: "r1" }).issues.filter(i => i.target === "r1");
  assert.match(refused.message, /requires a type-correct program\. TS2322/);
  assert.equal(lira.convert(input("function f( {"), { target: "r4" }).files.length, 0);
  assert.deepEqual(seen, {});
});

test("saved TypeScript JSON is admitted without invented ranges", () => {
  const { lira, seen } = host();
  const saved = lira.convert(input(program), { target: "json" }).files[0].code;
  const result = lira.convert({ from: "json", source: saved }, { target: ["r3", "r4"] });
  assert.deepEqual(result.files.map(f => f.target), ["r4"]);
  const { provenance, ir } = seen.r4;
  assert.deepEqual([provenance.input, provenance.language, provenance.text, provenance.spans], ["json", "typescript", saved, {}]);
  const [refused] = result.issues.filter(i => i.target === "r3");
  assert.deepEqual([refused.keyword, refused.path, "start" in refused, "line" in refused], ["expr.call", "/body/0/body/0/condition/left", false, false]);
  lira.convert(input(program), { target: "r4" });
  assert.deepEqual(withoutIds(ir), withoutIds(seen.r4.ir));
});

test("negotiation, missing readers and other languages behave as before", () => {
  const { lira, seen } = host();
  const simple = input("export function f(a: number): number { return a; }");
  assert.equal(lira.convert(simple, { target: "r4", contractRevision: portableV1R4.revision, documentVersion: 1 }).ok, true);
  for (const options of [{ contractRevision: portableV1.revision }, { documentVersion: 2 }, { sourceMap: true }, { entry: true }])
    assert.deepEqual([lira.convert(simple, { target: "r4", ...options }).ok, lira.convert(simple, { target: "r4", ...options }).files], [false, []]);
  const writer = defineWriter({ id: "alone", accepts: portableV1, supports: portableV1.features, emit: () => ({ files: [{ name: "a", code: "a" }] }) });
  assert.equal(createLira({ plugins: [writer] }).convert(simple, { target: "alone" }).issues[0].code, "requires-typescript");
  assert.equal(preparePortableV1(simple).ok, false);
  lira.convert({ from: "lira", source: "module m\ndefine function f(a: number) -> number\n  return a" }, { target: "r1" });
  assert.deepEqual([seen.r1.provenance.input, seen.r1.provenance.language], ["source", "lira"]);
});
