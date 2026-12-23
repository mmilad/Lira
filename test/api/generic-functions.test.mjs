// D091: generic functions with plain type parameters. Behavior in both
// runtimes is compared by test/soundness/accept/generic-functions.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer generic functions reach Lira and Python and round-trip", () => {
  const source = [
    "function first<T>(items: T[]) {",
    "  return items[0]",
    "}",
    "function identityFn<T>(x: T) {",
    "  return x",
    "}",
    "function pair<A, B>(a: A, b: B, f: (x: A, y: B) => string): string { return f(a, b) }",
    "function use(): number {",
    "  const s: string = identityFn(\"hi\")",
    "  return first([1, 2]) + s.length",
    "}",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir", "keywords"] });
  assert.deepEqual(blocking(r), []);
  assert.deepEqual(r.ir.body[0].typeParams, ["T"]);
  assert.deepEqual(r.ir.body[0].params[0].type, { kind: "list", element: "T" });
  const lira = code(r, "lira");
  assert.match(lira, /define function first\[T\]\(items: list\[T\]\) -> inferred/);
  assert.match(lira, /define function pair\[A, B\]\(a: A, b: B, f: function\(A, B\) -> string\) -> string/);
  const py = code(r, "py");
  assert.match(py, /from typing import TypeVar\nT = TypeVar\("T"\)\nA = TypeVar\("A"\)\nB = TypeVar\("B"\)/);
  assert.match(py, /def first\(items: list\[T\]\):/);
  assert.match(code(r, "ts"), /function pair<A, B>\(a: A, b: B/);
  assert.ok(JSON.parse(code(r, "keywords")).keywords.includes("decl.type_parameter"));
  const back = fromLira({ from: "lira", source: lira }, { target: ["ts"] });
  assert.deepEqual(blocking(back), []);
  const again = convert({ from: "ts", source: code(back, "ts") }, { target: ["lira"] });
  assert.equal(code(again, "lira"), lira);
});

test("generic forms Lira cannot keep portable are refused or stay opaque", () => {
  const opaque = (source, syntax) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => i.keyword === "ts.syntax." + syntax), source + JSON.stringify(r.issues));
  };
  // LIRA-109 (D107): constraints and defaults are modeled and refused as TypeScript-only bounds.
  const bound = (source, keyword, path) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => i.keyword === keyword && i.path === path), source + JSON.stringify(r.issues));
  };
  bound("function f<T extends string>(x: T) { return x }\n", "ts.type_parameter.constraint", "/body/0/typeBounds/0/constraint");
  bound("function f<T = number>(x: T) { return x }\n", "ts.type_parameter.default", "/body/0/typeBounds/0/default");
  opaque("function f<const T>(x: T) { return x }\n", "FunctionDeclaration");
  bound("function f<T>(x: T) { return x }\nconst y = f<number>(1)\n", "ts.chain", "/body/1/init");
  // LIRA-108 (D106): a plain generic method is modeled, with a TypeScript-only type parameter.
  const method = convert({ from: "ts", source: "class A { m<T>(x: T) { return x } }\n" }, { target: ["lira"] });
  assert.ok(blocking(method).some(i => i.keyword === "ts.type_parameter" && i.path === "/body/0/members/0/typeParams/0"), JSON.stringify(method.issues));
  bound("class A { m<T extends string>(x: T) { return x } }\n", "ts.type_parameter.constraint", "/body/0/members/0/typeBounds/0/constraint");
  // LIRA-115 (D113): a class type parameter is modeled and refused as TypeScript only.
  const generic = convert({ from: "ts", source: "class A<T> { m(x: T) { return x } }\n" }, { target: ["lira"] });
  assert.ok(blocking(generic).some(i => i.keyword === "ts.type_parameter" && i.path === "/body/0/typeParams/0"), JSON.stringify(generic.issues));
  opaque("class A<const T> { m(x: T) { return x } }\n", "ClassDeclaration");
  const refuse = (source, pattern) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => pattern.test(i.message)), source + JSON.stringify(r.issues));
  };
  refuse("function h<T>(a: T, b: T): T { return a }\nconst z = h(1, \"a\")\n", /T would be both number and string/);
  refuse("function f<T>(a: T, b: T) { return a === b }\n", /type parameter could compare lists or records/);
  refuse("function f<T>(x: T): string { return x.name }\n", /members are unknown/);
  refuse("function make<T>(): T[] { return [] }\n", /must take T from a parameter/);
});
