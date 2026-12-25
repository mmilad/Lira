import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as python } from "@mmilad/lira/python";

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

test("an unknown target still reads the input and reports a bad request", () => {
  for (const [from, text] of [["lira", source], ["ts", "missing()"], ["py", "def f(x: float) -> float:\n    return x\n"], ["lira", "module m\nreturn 1"]]) {
    const api = from === "py" ? python : convert;
    const expected = api({ from, source: text }, { target: "nope" });
    const output = run(text, "convert", "-", "--from", from, "--target", "nope");
    assert.equal(output.stdout, "");
    assert.deepEqual(JSON.parse(output.stderr), expected.issues);
    assert.equal(output.status, expected.issues.some(i => i.code === "invalid-request") ? 2 : 1);
  }
});

test("optional parsers load only for input that needs them", () => {
  // Resolving either parser fails here, as in an install without it.
  const hook = "data:text/javascript," + encodeURIComponent(`import { registerHooks } from "node:module";
    registerHooks({ resolve(name, context, next) {
      if (name === "typescript" || name.startsWith("@lezer/")) throw Error("not installed: " + name);
      return next(name, context);
    } });`);
  const bare = (input, ...args) => spawnSync(process.execPath, ["--import", hook, cli, ...args], { input, encoding: "utf8" });
  const ts = "function f(x: number): number {return x}", py = "def f(x: float) -> float:\n    return x\n";
  for (const target of ["ts", "py", "lira", "json", "facts"]) {
    const output = bare(source, "convert", "-", "--from", "lira", "--target", target);
    assert.equal(output.status, 0, output.stderr);
    assert.equal(output.stdout, convert({ from: "lira", source }, { target }).files[0].code);
  }
  const saved = (api, input) => api(input, { target: "json" }).files[0].code;
  for (const [from, text, message] of [
    ["ts", ts, /^Source analysis requires TypeScript 5\.9\.3\. not installed: typescript$/],
    ["json", saved(convert, { from: "ts", source: ts }), /^Source analysis requires TypeScript 5\.9\.3\. not installed: typescript$/],
    ["py", py, /^not installed: @lezer\/python$/],
    ["json", saved(python, { from: "py", source: py }), /^not installed: @lezer\/python$/],
  ]) {
    const output = bare(text, "convert", "-", "--from", from, "--target", "ts");
    assert.equal(output.status, 1);
    assert.equal(output.stdout, "");
    const [issue] = JSON.parse(output.stderr);
    assert.equal(issue.code, "analysis-failed");
    assert.match(issue.message, message);
  }
});
