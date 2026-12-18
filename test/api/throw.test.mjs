// LIRA-32: throw with any string message.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("Error(m) and new Error(m) with computed messages reach Lira and Python", () => {
  const source = "function check(n: number): number {\n  if (n < 0) throw Error(`Invalid: ${n}`)\n  if (n > 9) { throw new Error(\"High\") }\n  return n\n}\nfunction fail(message: string): void { throw Error(message) }\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.match(code(r, "lira"), /throw template\("Invalid: ", n\)/);
  assert.match(code(r, "py"), /raise Exception\(message\)/);
  assert.match(code(r, "ts"), /throw new Error\(`Invalid: \$\{n\}`\);/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("thrown messages are the same in both runtimes", () => {
  const source = "module t\ndefine function check(n: number) -> number\n  if n < 0\n    throw template(\"Invalid: \", n)\n  return n\ndefine export function main()\n  call print(call check(2))\n  call check(0 - 1.5)\n";
  const r = fromLira({ from: "lira", source }, { target: ["ts", "py"], entry: true });
  assert.deepEqual(r.issues, []);
  const dir = mkdtempSync(path.join(tmpdir(), "lira-throw-"));
  try {
    writeFileSync(path.join(dir, "main.ts"), code(r, "ts"));
    writeFileSync(path.join(dir, "main.py"), code(r, "py"));
    const js = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", path.join(dir, "main.ts")], { encoding: "utf8" });
    const py = spawnSync("python3", ["-I", "-B", "-X", "utf8", path.join(dir, "main.py")], { encoding: "utf8" });
    assert.equal(js.stdout, "2\n");
    assert.equal(py.stdout.replace(/\r\n/g, "\n"), "2\n");
    assert.notEqual(js.status, 0);
    assert.notEqual(py.status, 0);
    assert.match(js.stderr, /Error: Invalid: -1\.5/);
    assert.match(py.stderr, /Exception: Invalid: -1\.5/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("non-string and unknown messages, and other thrown values, are refused", () => {
  const issues = text => fromLira({ from: "lira", source: text }, { target: ["ts"] }).issues.filter(i => i.blocking).map(i => i.code);
  assert.deepEqual(issues("module m\ndefine function f(n: number)\n  throw n\n"), ["throw-type-mismatch"]);
  assert.deepEqual(issues("module m\ndefine function f(s: string?)\n  throw s\n"), ["throw-type-mismatch"]);
  assert.deepEqual(issues("module m\nexternal value why\ndefine function f()\n  throw why\n"), ["throw-type-mismatch"]);
  for (const line of ["throw \"x\"", "throw new TypeError(\"x\")", "throw new Error()", "throw new Error(\"a\", { cause: 1 })"]) {
    const r = convert({ from: "ts", source: `function f(): void { ${line} }\n` }, { target: ["ts", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts"], line);
  }
});
