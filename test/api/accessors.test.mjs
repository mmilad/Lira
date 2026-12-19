// LIRA-26 part 2 (D088): getters and setters. Behavior in both runtimes is
// compared by test/soundness/accept/accessors.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);
const codes = r => blocking(r).map(i => i.code);

test("Recognizer accessors reach Lira and Python and round-trip", () => {
  const source = [
    "class Item {",
    "  id = 42",
    "  raw = \"\"",
    "  get caption() { return \"#\" + this.id }",
    "  set value(v: string) { this.raw = v }",
    "  get value(): string { return this.raw }",
    "}",
    "class Box {",
    "  raw = \"\"",
    "  set only(v: string) { this.raw = v }",
    "}",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts"] });
  assert.deepEqual(blocking(r), []);
  const lira = code(r, "lira");
  assert.match(lira, /define getter caption\(\) -> inferred/);
  assert.match(lira, /define setter value\(v: string\)\n    set this\.raw = v\n  define getter value\(\) -> string/);
  const py = code(r, "py");
  assert.match(py, /@property\n    def caption\(self\):/);
  // The setter comes first, so it creates the property and the getter extends it.
  assert.match(py, /value = property\(\)\n\n    @value\.setter\n    def value\(self, v: str\) -> None:/);
  assert.match(py, /@value\.getter\n    def value\(self\) -> str:/);
  assert.match(py, /only = property\(\)\n\n    @only\.setter/);
  assert.match(code(r, "ts"), /get caption\(\) \{/);
  const back = fromLira({ from: "lira", source: lira }, { target: ["ir"] });
  assert.deepEqual(blocking(back), []);
  const strip = v => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" && typeof x === "string") || k === "sourceKind" || k === "name" && x === "input" ? undefined : x));
  assert.deepEqual(strip(back.ir.body).map(c => c.members.map(m => m.kind)), [["property", "property", "getter", "setter", "getter"], ["property", "setter"]]);
});

test("accessor misuse is refused with a precise message", () => {
  // TypeScript input reaches the checker through its Lira output.
  const refuse = (source, pattern) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => pattern.test(i.message)), source + JSON.stringify(r.issues));
  };
  // Python's property() has no static form; abstract accessors stay opaque.
  refuse("class A { static get z() { return 0 } }\n", /static on getter/);
  const abstract = convert({ from: "ts", source: "abstract class A { abstract get z(): number }\n" }, { target: ["lira"] });
  assert.ok(blocking(abstract).some(i => i.keyword === "ts.syntax.GetAccessor"));
  refuse("class A { n = 1\n get d() { return this.n }\n}\nfunction f(a: A) { a.d = 2 }\n", /getter but no setter/);
  refuse("class A { n = 1\n set d(v: number) { this.n = v }\n}\nconst f = (a: A) => a.d\n", /setter but no getter/);
  refuse("class A { get d(): string { return \"\" }\n set d(v: number) {}\n}\n", /Use one type for both/);
  refuse("class A { private get d(): number { return 1 }\n set d(v: number) {}\n}\n", /same access level/);
  refuse("class A { d = 1 }\nclass B extends A { get d() { return 2 } }\n", /Keep the same kind of member/);
  refuse("class A { get d() { return 2 } }\nclass B extends A { d = 1 }\n", /Keep the same kind of member/);
  refuse("class A { x = this.d\n y = 1\n get d() { return this.y } }\n", /initializer of x calls this\.d/);
  refuse("class A { get d() { return 2 } }\nconst f = (a: A) => a.d()\n", /is a getter, not a method/);
});

test("interface accessors are refused", () => {
  const source = "module m\ndefine interface Named\n  define getter name() -> string\n";
  assert.ok(codes(fromLira({ from: "lira", source }, { target: ["ts"] })).includes("unsupported-accessor"));
});

test("a getter used in the constructor waits until every field is assigned", () => {
  const source = [
    "module m",
    "define class A",
    "  define property n: number",
    "  define getter twice() -> number",
    "    return this.n * 2",
    "  define constructor()",
    "    call print(this.twice)",
    "    set this.n = 1",
  ].join("\n") + "\n";
  assert.ok(codes(fromLira({ from: "lira", source }, { target: ["ts"] })).includes("unassigned-read"));
});
