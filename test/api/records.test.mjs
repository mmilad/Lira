// LIRA-84: record literals and record types across targets.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("TypeScript object literals and type literals reach Lira and Python and read back", () => {
  const source = [
    "class Account { id: number = 1; username: string = \"a\" }",
    "function toPublic(row: Account) { return { id: row.id, handle: row.username } }",
    "const newPoint = (x: number, y: number) => ({ x, y })",
    "function emptyCart(): { items: string[]; total: number } { return { items: [], total: 0 } }",
    "function handle(a: Account): string { const p = toPublic(a); p.handle = p.handle + \"!\"; return p.handle }",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.deepEqual(r.ir.body[2].init.expression, { kind: "record", fields: [
    { name: "x", value: { kind: "ref", name: "x" }, shorthand: true },
    { name: "y", value: { kind: "ref", name: "y" }, shorthand: true }] });
  assert.deepEqual(r.ir.body[3].returns, { kind: "record", fields: [
    { name: "items", type: { kind: "list", element: "string" } }, { name: "total", type: "number" }] });
  assert.match(code(r, "lira"), /record\(id: row\.id, handle: row\.username\)/);
  assert.match(code(r, "lira"), /record\(x, y\)/);
  assert.match(code(r, "lira"), /-> record\[items: list\[string\], total: number\]/);
  assert.match(code(r, "py"), /return \{"id": row\.id, "handle": row\.username\}/);
  assert.match(code(r, "py"), /p\["handle"\] = \(p\["handle"\] \+ "!"\)/);
  assert.match(code(r, "py"), /def emptyCart\(\) -> dict\[str, object\]:/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(again.issues.filter(i => i.blocking), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("object literal forms outside plain fields stay TypeScript-only", () => {
  for (const value of ["{ ...r, status: 1 }", "{ [k]: 1 }", "{ \"quoted\": 1 }", "{ run() { return 1 } }", "{ get v() { return 1 } }"]) {
    const r = convert({ from: "ts", source: `function f(r: { a: number }, k: string) { return ${value} }\n` }, { target: ["ts", "lira", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts"], value);
  }
  for (const type of ["{ a?: number }", "{ readonly a: number }", "{ [k: string]: number }", "{ m(): void }"]) {
    const r = convert({ from: "ts", source: `function f(r: ${type}): void {}\n` }, { target: ["ts", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts"], type);
  }
});

test("facts and keywords see record fields", () => {
  const r = convert({ from: "ts", source: "function f(n: number) { return { total: n * 2, label: `n=${n}` } }\n" }, { target: ["facts", "keywords"] });
  const facts = JSON.parse(code(r, "facts"));
  assert.ok(facts.operations.some(o => o.action === "read" && o.name === "n" && o.at === "/body/0/body/0/value/fields/0/value/left"));
  assert.equal(facts.types["/body/0/body/0/value"], "record[total: number, label: string]");
  assert.match(code(r, "keywords"), /expr\.record/);
});

test("named record types read from TypeScript, print in every target and stay structural", () => {
  const source = "export type User = { firstName: string, lastName: string }\nfunction full(user: User): string { return `${user.firstName} ${user.lastName}` }\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.deepEqual(r.ir.body[0], { op: "define", kind: "type", name: "User", modifiers: { export: true },
    type: { kind: "record", fields: [{ name: "firstName", type: "string" }, { name: "lastName", type: "string" }] } });
  assert.match(code(r, "lira"), /^define export type User = record\[firstName: string, lastName: string\]$/m);
  assert.match(code(r, "py"), /^User = _lira_builtins\.dict\[_lira_builtins\.str, _lira_builtins\.object\]$/m);
  assert.match(code(r, "py"), /user\["firstName"\]/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
  for (const other of ["type Id = string", "type Box<T> = { value: T }", "type Maybe = { a: number } | null"]) {
    const o = convert({ from: "ts", source: other + "\n" }, { target: ["ts", "lira"] });
    assert.deepEqual(o.files.map(f => f.target), ["ts"], other);
  }
  const lira = text => fromLira({ from: "lira", source: text }, { target: ["ts"] }).issues.filter(i => i.blocking).length;
  assert.equal(lira("module m\ndefine type Id = string\n"), 1);
  assert.equal(lira("module m\ndefine class User\ndefine type User = record[a: number]\n"), 1);
});

test("record aliases use builtins even when user code defines those names", async () => {
  const { execFileSync } = await import("node:child_process");
  const source = [
    "function dict(): number { return 7 }",
    "function str(): number { return 8 }",
    "function object(): number { return 9 }",
    "type User = { score: number }",
    "function score(u: User): number { return u.score + dict() + str() + object() }",
  ].join("\n");
  const r = convert({ from: "ts", source }, { target: ["ts", "py"] });
  assert.deepEqual(r.issues, []);
  const emitted = code(r, "py");
  assert.match(emitted, /^import builtins as _lira_builtins$/m);
  execFileSync("python3", ["-I", "-B", "-X", "utf8", "-c",
    emitted + "\nassert score({\"score\": 1}) == 25\n"]);
});
