import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";

const cli = fileURLToPath(new URL("../../tools/lira.mjs", import.meta.url));
const run = (input, ...args) => spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
const source = "module totals\ndefine function twice(x: number) -> number\n  return x * 2";

test("stdin and explicit targets match the library, including JSON profiles and refusals", () => {
  const ts = "function f(x: string): string {return x}";
  const saved = input => convert(input, { target: "json" }).files[0].code;
  for (const [from, text, target] of [
    ["lira", source, "ts"], ["ts", ts, "lira"], ["ts", ts, "py"],
    ["json", saved({ from: "lira", source }), "py"],
    ["json", saved({ from: "ts", source: ts }), "description"],
    ["json", "{", "ts"], ["lira", "module m\nreturn 1", "py"],
  ]) {
    const expected = convert({ from, source: text }, { target });
    const output = run(text, "convert", "-", "--from", from, "--target", target);
    assert.equal(output.status, expected.ok ? 0 : 1, output.stderr);
    assert.equal(output.stdout, expected.files[0]?.code ?? "");
    assert.deepEqual(output.stderr ? JSON.parse(output.stderr) : [], expected.issues);
  }
});

test("compile alias, module name, read errors and argument diagnostics", () => {
  const compiled = run(source, "compile", "-", "--from", "lira", "--target", "py");
  assert.match(compiled.stdout, /def twice/);
  const named = run("function f() {}", "ir", "-", "--from", "ts", "--module", "sample");
  assert.equal(JSON.parse(named.stdout).module.name, "sample");
  for (const args of [["convert", "-"], ["py", "-"], ["ts", "-", "--bad"], ["ir", "missing-file.lira"]]) {
    const result = run("", ...args);
    assert.equal(result.stdout, "");
    assert.equal(result.status, args[0] === "ir" ? 1 : 2);
    assert.ok(JSON.parse(result.stderr)[0].blocking);
  }
});
