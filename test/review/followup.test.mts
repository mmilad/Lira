// Run from the repository root with Node 24, Python 3 and TypeScript installed.
// Explicit refusal is safe. Accepted output must preserve observable behavior.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import type { convert as Convert } from "../../api/typescript.mts";
import type ts from "typescript";

const url = (file: string) => pathToFileURL(resolve(file)).href;
const { convert } = await import(url("api/typescript.mts")) as { convert: typeof Convert };
const compiler = createRequire(url("package.json"))("typescript") as typeof ts;

function file(from: "lira" | "ts" | "json", source: string, target: "ts" | "py" | "lira", entry = false): string | null {
  const r = convert({ from, source }, { target, entry });
  if (!r.ok) {
    assert.ok(r.issues.some(i => i.blocking), "a refusal must report the reason");
    assert.equal(r.files.length, 0);
    return null;
  }
  assert.equal(r.files.length, 1);
  return r.files[0].code;
}
function js(source: string): string {
  return compiler.transpile(source, { target: compiler.ScriptTarget.ESNext, module: compiler.ModuleKind.ESNext, verbatimModuleSyntax: true });
}
function execute(bin: string, args: string[]): string {
  const r = spawnSync(bin, args, { timeout: 5000, encoding: "utf8" });
  assert.equal(r.status, 0, String(r.stderr));
  // Python's text stdout writes CRLF on Windows (LIRA-72).
  return r.stdout.replaceAll("\r\n", "\n").trimEnd();
}
const node = (code: string) => execute(process.execPath, ["--input-type=module", "-e", js(code)]);
function pair(body: string, expected: string, requireBoth = false): void {
  const source = "module review\n" + body;
  for (const target of ["ts", "py"] as const) {
    const code = file("lira", source, target, true);
    if (code === null && !requireBoth) continue;
    assert.ok(code, target);
    const out = target === "ts" ? node(code) : execute("python3", ["-I", "-B", "-X", "utf8", "-c", code]);
    assert.equal(out, expected, target + " changed the output");
  }
}
test("a block-local name must not hide a module read outside the block", () => {
  pair(`define constant a: number = call read()
define function read() -> number
  if false
    define constant b = 1
  return b
define constant b: number = 2
define export function main()
  call print(a)`, "2");
});

for (const op of ["/", "*"]) {
  test("negative zero from " + op + " must keep its sign as a divisor", () => {
    pair(`define export function main()
  call print(1 / (0 ${op} (0 - 1)))`, "-Infinity");
  });
}
