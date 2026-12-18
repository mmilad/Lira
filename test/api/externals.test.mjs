// LIRA-85: names the environment provides, declared explicitly.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const source = "function fullName(user: User): string {\n  return user.firstName + \" \" + parse(user.lastName)\n}\nconst repo = repository.find(1)\n";

test("TypeScript names Lira cannot see become externals only on request", () => {
  const plain = convert({ from: "ts", source }, { target: ["lira"] });
  assert.equal(plain.ir.module.externals, undefined);
  assert.deepEqual(plain.files, []);
  const r = convert({ from: "ts", source, externals: true }, { target: ["ts", "lira", "py", "facts"] });
  assert.deepEqual(r.ir.module.externals, [{ kind: "type", name: "User" }, { kind: "value", name: "parse" }, { kind: "value", name: "repository" }]);
  assert.deepEqual(r.files.map(f => f.target), ["ts", "lira", "facts"]);
  // TypeScript output adds no declarations: the environment provides the names.
  assert.doesNotMatch(code(r, "ts"), /declare/);
  assert.match(code(r, "ts"), /function fullName\(user: User\): string/);
  assert.match(code(r, "lira"), /^module input\nexternal type User\nexternal value parse\nexternal value repository\n/);
  const py = r.issues.filter(i => i.target === "py");
  assert.ok(py.length && py.every(i => i.keyword === "decl.external" && i.blocking), "Python is refused per external");
  const facts = JSON.parse(code(r, "facts"));
  assert.deepEqual(facts.operations.filter(o => o.external).map(o => o.action + " " + o.name),
    ["read parse", "call parse", "read repository.find", "call repository.find"]);
  // The Lira text reads back to the same externals and prints TypeScript that
  // re-imports to the same IR when externals are assumed again.
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: ["lira", "ts"] });
  assert.deepEqual(again.issues.filter(i => i.blocking), []);
  assert.equal(code(again, "lira"), code(r, "lira"));
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts"), externals: true }, { target: "ir" }).ir.module.externals, r.ir.module.externals);
});

test("externals are unknown, read-only and declared once at the top", () => {
  const issues = text => fromLira({ from: "lira", source: text }, { target: ["ts"] }).issues.filter(i => i.blocking).map(i => i.code ?? i.message);
  assert.deepEqual(issues("module m\nexternal value count\ndefine function f()\n  assign count = 1\n"), ["immutable-binding"]);
  assert.deepEqual(issues("module m\nexternal value f\ndefine function f()\n  return\n"), ["duplicate-name"]);
  assert.equal(issues("module m\ndefine function f()\n  external value x\n").length, 1);
  assert.equal(issues("module m\nexternal thing x\n").length, 1);
  assert.equal(issues("module m\nexternal value x\nexternal type x\n").length, 1);
  // Unknown members and results are never guessed: the type stays unknown.
  const r = fromLira({ from: "lira", source: "module m\nexternal value api\ndefine function f() -> number\n  define constant v = call api.load()\n  return 1\n" }, { target: ["facts"] });
  assert.equal(JSON.parse(code(r, "facts")).types["/body/0/body/0/init"], undefined);
  assert.equal(convert({ from: "lira", source: "module m\n", externals: true }, { target: ["ir"] }).issues[0].code, "invalid-request");
});
