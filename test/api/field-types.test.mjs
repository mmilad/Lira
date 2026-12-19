// LIRA-88: an untyped property has the type of its initializer.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const facts = r => JSON.parse(code(r, "facts"));

test("text field plus a number is text in facts and formatted in Python", () => {
  const source = "export class T { prefix = \"Chapter \"; heading(n: number) { return this.prefix + n } }\n";
  const r = convert({ from: "ts", source }, { target: ["py", "facts"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.equal(facts(r).types["/body/0/members/1/body/0/value"], "string");
  assert.match(code(r, "py"), /return \(self\.prefix \+ _lira_str\(n\)\)/);
});

test("a wrong declared return type over a field is refused instead of emitted", () => {
  const source = "module m\ndefine class T\n  define property prefix = \"Chapter \"\n  define method heading(n: number) -> number\n    return this.prefix + n\n";
  const r = fromLira({ from: "lira", source }, { target: "py" });
  assert.ok(r.issues.some(i => i.blocking && /Expected number, got string/.test(i.message)));
});

test("template parts read typed fields, and writes are checked against them", () => {
  const ok = convert({ from: "ts", source: "class Team { name = \"North\"; display = (n: number) => `${this.name} (${n})` }\n" }, { target: "lira" });
  assert.deepEqual(ok.issues.filter(i => i.blocking), []);
  assert.match(code(ok, "lira"), /template\(this\.name, " \(", n, "\)"\)/);
  const bad = fromLira({ from: "lira", source: "module m\ndefine class C\n  define property count = 0\n  define method rename()\n    set this.count = \"x\"\n" }, { target: "ts" });
  assert.ok(bad.issues.some(i => i.blocking));
});

test("fields initialized from other expressions take the checked type", () => {
  const source = "module m\ndefine class C\n  define property size = 2 * 3\n  define method label() -> string\n    return \"n=\" + this.size\n";
  const r = fromLira({ from: "lira", source }, { target: ["py", "facts"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.match(code(r, "py"), /_lira_str\(self\.size\)/);
});

test("a method reads the type of a field declared below it", () => {
  // Codex review of PR 5: inference must not depend on declaration order.
  const source = "class T {\n  heading(n: number) {\n    return this.prefix + n;\n  }\n\n  prefix = \"Ch\" + \"apter \";\n}\n";
  const r = convert({ from: "ts", source }, { target: ["py", "facts"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.equal(facts(r).types["/body/0/members/0/body/0/value"], "string");
  assert.match(code(r, "py"), /return \(self\.prefix \+ _lira_str\(n\)\)/);
  const typed = fromLira({ from: "lira", source: "module m\ndefine class C\n  define method label() -> string\n    return \"n=\" + this.size\n  define property size = 2 * 3\n" }, { target: "py" });
  assert.deepEqual(typed.issues.filter(i => i.blocking), []);
  assert.match(code(typed, "py"), /_lira_str\(self\.size\)/);
});
