// Soundness corpus (D053). Every accepted program must compile in strict
// TypeScript with no diagnostics and print the same output in both runtimes.
// Every rejected program must fail validation with its stated issue code.
// Only the fixed files in test/soundness execute. Never add user submissions.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { convert } from "@mmilad/lira";

const root = fileURLToPath(new URL("./soundness/", import.meta.url));
const files = (dir: string) => readdirSync(path.join(root, dir)).filter(f => f.endsWith(".lira")).sort();

function run(bin: string, args: string[]): string {
  const result = spawnSync(bin, args, { encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

for (const name of files("accept")) {
  test(`accepted ${name} compiles strictly and behaves the same in both targets`, () => {
    const source = readFileSync(path.join(root, "accept", name), "utf8");
    const result = convert({ from: "lira", source }, { target: ["ts", "py"], entry: true });
    assert.deepEqual(result.issues, []);
    const [tsCode, pyCode] = result.files.map(f => f.code);
    const dir = mkdtempSync(path.join(tmpdir(), "lira-sound-"));
    try {
      const file = path.join(dir, "main.ts");
      writeFileSync(file, tsCode);
      const program = ts.createProgram([file], {
        strict: true, noEmit: false, outDir: dir, skipLibCheck: true, types: [],
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
        lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
      });
      const diagnostics = ts.getPreEmitDiagnostics(program)
        .map(d => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`);
      assert.deepEqual(diagnostics, []);
      program.emit();
      writeFileSync(path.join(dir, "main.py"), pyCode);
      const fromTs = run(process.execPath, [path.join(dir, "main.js")]);
      // Disable platform newline translation, not CR characters in the output.
      const fromPy = run("python3", ["-I", "-B", "-X", "utf8", "-c",
        'import runpy, sys; sys.stdout.reconfigure(newline=chr(10)); runpy.run_path(sys.argv[1], run_name="__main__")',
        path.join(dir, "main.py")]);
      assert.ok(fromTs.length > 0, "the program should print something");
      assert.equal(fromPy, fromTs);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

for (const name of files("reject")) {
  test(`rejected ${name} reports its specific issue`, () => {
    const source = readFileSync(path.join(root, "reject", name), "utf8");
    const expected = /^# expect: ([\w-]+)/.exec(source)?.[1];
    assert.ok(expected, "each reject case starts with # expect: <code>");
    const result = convert({ from: "lira", source }, { target: ["ts", "py"] });
    assert.equal(result.ok, false);
    assert.deepEqual(result.files, []);
    const codes = result.issues.filter(i => i.blocking).map(i => i.code);
    assert.ok(codes.includes(expected), `expected ${expected}, got ${codes.join(", ")}`);
    for (const issue of result.issues) {
      assert.ok(issue.line !== undefined && issue.line >= 1, `issue ${issue.code} should carry a line`);
    }
  });
}

test("Python output binds exported aliases and maps relative import specifiers", () => {
  const source = `module m
import Thing from "../shared/thing"
import Other from "pkg/sub"
define function inner() -> number
  return 1
export inner as outer`;
  const result = convert({ from: "lira", source }, { target: "py" });
  assert.deepEqual(result.issues, []);
  const code = result.files[0].code;
  assert.match(code, /^from \.\.shared\.thing import Thing$/m);
  assert.match(code, /^from pkg\.sub import Other$/m);
  assert.match(code, /^outer = inner$/m);
  const invalid = convert({ from: "lira", source: 'module m\nimport A from "some-pkg"' }, { target: ["ts", "py"] });
  assert.deepEqual(invalid.files.map(f => f.target), ["ts"]);
  assert.equal(invalid.issues[0].target, "py");
  assert.match(invalid.issues[0].message, /some-pkg/);
});
