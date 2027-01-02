// Independent review of mmilad/Lira 351ff36 versus 113996c (Codex, branch
// codex/lira-review-tests). Kept unchanged as a regression suite (LIRA-56).
// From the repository root, after npm ci, run with Node 24 and Python 3:
//   node --test /path/to/lira-review.test.mts
// No checkout changes. Only the fixed examples below are executed.
// A blocking diagnostic is acceptable in the negative tests. The alternative
// is a successful conversion that preserves the observable contract.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import type { convert as Convert, roundTrip as RoundTrip } from "../../api/typescript.mts";
import type { AuthoredDiagnostic } from "../helpers/test-types.mts";
import type ts from "typescript";

const url = (file: string) => pathToFileURL(resolve(file)).href;
const { convert, roundTrip } = await import(url("api/typescript.mts")) as { convert: typeof Convert; roundTrip: typeof RoundTrip };
const { compileUnit } = await import(url("tools/bidirectional/compiler.mjs")) as {
  compileUnit: (source: string) => { diagnostics: AuthoredDiagnostic[]; syntax: AuthoredDiagnostic[] };
};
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

test("control: Lira escaped newline reaches both runtimes", () => {
  pair('define export function main()\n  call print("a\\nb")', "a\nb", true);
});
test("control: omitted TS result stays inferred in Lira", () => {
  const code = file("ts", "function twice(n:number){return n*2}", "lira");
  assert.match(code ?? "", /-> inferred/);
});
test("control: unknown syntax is retained and refuses Python", () => {
  const source = "function f(x: number) { return x ** 2 }";
  assert.ok(roundTrip(source).ok);
  assert.match(file("ts", source, "ts") ?? "", /\*\*/);
  assert.equal(file("ts", source, "py"), null);
});

test("type-only export must not introduce a runtime export", () => {
  const original = "class Person {} export { type Person };";
  const code = file("ts", original, "ts");
  if (code !== null) assert.doesNotMatch(js(code), /export\s*\{\s*Person\b/);
});
test("a deferred namespace import must not become eager", () => {
  const code = file("ts", 'import defer * as foo from "foo"; export function f() { return foo.x; }', "ts");
  if (code !== null) assert.match(code, /import\s+defer\s+\*/);
});
test("a builtin lowering must preserve optional property access", () => {
  const code = file("ts", "function f(xs: number[]): void { xs?.push(5) }", "ts");
  if (code !== null) assert.match(code, /xs\?\.push/);
});
test("v1 saved on main must preserve loose equality or require explicit migration", () => {
  // Captured on 113996c from function same(x: Number) {return x == 0}
  const doc = {"version":1,"ir":{"module":{"op":"module","name":"input","sourceKind":"script"},"body":[{"op":"define","kind":"function","name":"same","modifiers":{},"params":[{"name":"x","type":"Number"}],"returns":null,"body":[{"op":"return","value":{"kind":"binary","op":"==","left":{"kind":"ref","name":"x"},"right":{"kind":"literal","type":"number","value":0}}}]}]}};
  const code = file("json", JSON.stringify(doc), "ts");
  if (code !== null) assert.equal(node(code + "\nconsole.log(same(new Number(0)));"), "true");
});
test("the Python formatting helper must not call user code", () => {
  pair('define function _lira_str(n: number) -> string\n  return "oops"\ndefine export function main()\n  call print(42)', "42");
});
test("the Python division helper must not call user code", () => {
  pair("define function _lira_div(x: number, y: number) -> number\n  return 42\ndefine export function main()\n  call print(5 / 2)", "2.5");
});
test("an async application entry must actually run", () => {
  pair('define export async function main()\n  call print("hi")', "hi");
});
test("module initializer calling a later declaration", () => {
  pair("define constant cost = twice(10)\ndefine function twice(x: number) -> number\n  return x * 2\ndefine export function main()\n  call print(cost)", "20");
});

for (const [name, body] of Object.entries({
  "array of nullable numbers": "define function f(xs: list[number?]) -> number?\n  return xs[0]",
  "else write invalidates narrowing": "define function f(x: number?) -> number\n  if x == null\n    return 0\n  else\n    assign x = null\n  return x",
  "string index is read only": 'define function f(x: string)\n  set x[0] = "y"',
  "heterogeneous list cannot initialize list[number]": 'define function f()\n  define variable xs: list[number] = list(1, "b")',
  "mixed boolean operation result": 'define function f() -> number\n  return true and "bad"',
})) {
  test("accepted output must type-check: " + name, () => {
    const code = file("lira", "module m\n" + body, "ts");
    if (code === null) return;
    const { diagnostics, syntax } = compileUnit(code);
    assert.deepEqual([...syntax, ...diagnostics].map(d => "TS" + d.code + " " + d.message), []);
  });
}
