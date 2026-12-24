// LIRA-31 (D082): await on one direct call inside async callables. Ordering
// in both runtimes is compared by test/soundness/accept/await.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer await snippets reach Lira with externals and round-trip", () => {
  const source = [
    "async function checkout(cart: Cart) {",
    "  const hold = await reserve(cart)",
    "  return await pay(hold)",
    "}",
    "async function register(data: Input) {",
    "  const u = await createUser(data)",
    "  await invite(u)",
    "  return u",
    "}",
    "async function sync(id: string) {",
    "  const row = await (remote.get(id))",
    "  return local.put(row)",
    "}",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source, externals: true }, { target: ["lira", "ts", "ir", "facts"] });
  assert.deepEqual(blocking(r), []);
  const lira = code(r, "lira");
  assert.match(lira, /define constant hold = await call reserve\(cart\)/);
  assert.match(lira, /\n  await call invite\(u\)\n/);
  assert.match(lira, /return await call pay\(hold\)/);
  assert.deepEqual(r.ir.body[1].body[1], { op: "await", value: { kind: "call", callee: { kind: "ref", name: "invite" }, args: [{ kind: "ref", name: "u" }] } });
  const facts = JSON.parse(code(r, "facts"));
  assert.deepEqual(facts.operations.filter(o => o.action === "await").map(o => o.name), ["reserve", "pay", "createUser", "invite", "remote.get"]);
  const again = fromLira({ from: "lira", source: lira }, { target: "ts" });
  assert.deepEqual(blocking(again), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts"), externals: true }, { target: "ir" }).ir.body, r.ir.body);
});

test("await is refused where TypeScript and Python would differ or fail", () => {
  const codes = (body, header = "define async function f() -> number") => blocking(fromLira({ from: "lira", source:
    `module m\ndefine async function load(x: number) -> number\n  return x\ndefine function plain() -> number\n  return 1\n${header}\n  ${body}\n  return 1\n` }, { target: ["ts", "py"] })).map(i => i.code);
  assert.deepEqual(codes("define constant a = await call load(1)"), []);
  assert.deepEqual(codes("define constant a = await call plain()"), ["invalid-await"]);
  assert.deepEqual(codes("define constant a = await call Math.max(1, 2)"), ["invalid-await"]);
  assert.deepEqual(codes("define constant a = await call load(1)", "define function f() -> number"), ["invalid-await"]);
  assert.deepEqual(codes("define constant g = lambda(x: number) -> inferred: await call load(x)"), ["invalid-await"]);
  // An async call inside the awaited call's arguments is still not awaited.
  assert.ok(codes("define constant a = await call load(call load(1))").includes("unsupported-async-call"));
  assert.deepEqual(codes("define constant a = await call load(await call load(1))"), []);
  // The DSL only accepts await directly before a call.
  const parsed = fromLira({ from: "lira", source: "module m\ndefine async function f() -> number\n  return await 1\n" }, { target: "ts" });
  assert.match(blocking(parsed)[0].message, /await needs a call/);
  // TypeScript input retains the same general await as exact native syntax,
  // but the portable refusal remains; its operand has a real lexical link.
  const source = "async function f(p: Promise<number>) { return await p }\n";
  const native = convert({ from: "ts", source }, { target: ["ts","lira","py"] });
  assert.deepEqual(native.files.map(f=>f.target),["ts"]);
  assert.equal(native.ir.body[0].body[0].value.kind,"ts.await");
  const path="/body/0/body/0/value/expr",span=native.spans[path];
  assert.equal(source.slice(span.start,span.end),"p");
  assert.ok(native.links.some(l=>l.at===path&&l.binding==="/body/0/params/0"));
  for(const target of ["lira","py"])assert.ok(blocking(native).some(i => i.keyword === "ts.await"&&i.target===target));
});

test("a rejected await stops both runtimes after the same output", () => {
  const source = [
    "module m",
    "define async function check(n: number) -> number",
    "  if n > 1",
    "    throw \"too big\"",
    "  return n",
    "define export async function main()",
    "  call print(await call check(1))",
    "  call print(await call check(2))",
    "  call print(\"unreachable\")",
  ].join("\n") + "\n";
  const r = fromLira({ from: "lira", source }, { target: ["ts", "py"], entry: true });
  assert.deepEqual(r.issues, []);
  const dir = mkdtempSync(path.join(tmpdir(), "lira-await-"));
  try {
    writeFileSync(path.join(dir, "main.js"), ts.transpileModule(code(r, "ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText);
    writeFileSync(path.join(dir, "main.py"), code(r, "py"));
    const node = spawnSync(process.execPath, [path.join(dir, "main.js")], { encoding: "utf8" });
    const py = spawnSync("python3", ["-I", "-B", path.join(dir, "main.py")], { encoding: "utf8" });
    assert.equal(node.stdout, "1\n");
    assert.equal(py.stdout.replace(/\r\n/g, "\n"), "1\n");
    assert.notEqual(node.status, 0);
    assert.notEqual(py.status, 0);
    assert.match(node.stderr, /too big/);
    assert.match(py.stderr, /too big/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
