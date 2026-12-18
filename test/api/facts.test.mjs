// LIRA-87: facts version 2 carry checked expression types and forward events.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";

const facts = source => {
  const r = convert({ from: "ts", source }, { target: ["facts"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  return JSON.parse(r.files.find(f => f.target === "facts").code);
};
const forwards = f => f.operations.filter(o => o.action === "forward").map(o => [o.name, o.at, o.scope]);

test("facts report the checked type of each expression by IR path", () => {
  const f = facts("function greet(name: string, n: number): string {\n  const a = \"hi \" + name\n  const b = n + 1\n  const twice = (x: number) => x * 2\n  return a + twice(b)\n}\n");
  assert.equal(f.version, 2);
  assert.equal(f.types["/body/0/body/0/init"], "string");
  assert.equal(f.types["/body/0/body/0/init/right"], "string");
  assert.equal(f.types["/body/0/body/1/init"], "number");
  assert.equal(f.types["/body/0/body/2/init"], "function(number) -> number");
  assert.equal(f.types["/body/0/body/3/value/right"], "number");
  // Every recorded type is a known Lira type; nothing is guessed.
  for (const type of Object.values(f.types)) assert.doesNotMatch(type, /unknown$/);
});

test("expressions the checker cannot type are absent rather than guessed", () => {
  const f = facts("declare const external: any\nfunction g(): void { const v = external }\n");
  assert.equal(f.types["/body/1/body/0/init"], undefined);
});

test("parameter and receiver arguments produce forward events", () => {
  const f = facts([
    "declare function log(x: unknown): void",
    "function show(name: string, n: number): void { log(name); log(n + 1); log(\"x\") }",
    "function pass(g: (x: number) => number, v: number): number { return g(v) }",
    "const relay = (y: number) => Math.abs(y)",
    "class K { k: number = 1; run(): void { log(this.k) } }",
  ].join("\n") + "\n");
  assert.deepEqual(forwards(f), [
    ["name", "/body/1/body/0/args/0", "/body/1"],
    ["v", "/body/2/body/0/value/args/0", "/body/2"],
    ["y", "/body/3/init/expression/args/0", "/body/3/init"],
    ["this.k", "/body/4/members/1/body/0/args/0", "/body/4/members/1"],
  ]);
});

test("a local that shadows a parameter is never reported as forwarded", () => {
  const f = facts("declare function log(x: unknown): void\nfunction f(a: number): void {\n  if (a > 0) { const a = 2; log(a) }\n}\n");
  assert.deepEqual(forwards(f), []);
});
