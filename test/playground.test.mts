import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { once } from "node:events";
import ts from "typescript";
import { spawnSync } from "node:child_process";
import { examples } from "../playground/examples.mts";
import { wordIssues, rejectedEdit, usedKeywords } from "../playground/editor.mts";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import casesJson from "./bidirectional/cases.json" with { type: "json" };
import baselineJson from "./bidirectional/diagnostics.json" with { type: "json" };
import { previewTypeScript } from "../playground/typescript.mts";
import { preview, previewJSON, type PreviewState } from "../playground/preview.mts";
import { playgroundServer } from "../tools/serve.mts";
import { parseJson } from "./helpers/test-types.mts";
import type { AddressInfo } from "node:net";

const cases = casesJson as { id: string; source: string }[];
const baseline = baselineJson as Record<string, unknown>;
const outputsOf = (state: PreviewState) => {
  assert.ok(state.outputs);
  return state.outputs;
};

test("every example can be typed and generates all four outputs", () => {
  for (const [name, source] of Object.entries(examples)) {
    for (let i = 1; i <= source.length; i++) {
      const bad = rejectedEdit(source.slice(0, i - 1), source.slice(0, i), i, true);
      assert.ok(!bad, name + " " + source.slice(0, i) + " " + bad?.message);
    }
    const { outputs, issues } = preview(source);
    assert.deepEqual(issues, [], name);
    assert.ok(outputs?.json.code && outputs.lira.code && outputs.ts.code);
    assert.ok((parseJson(outputs.json.code) as { module: { name: string } }).module.name);
    assert.deepEqual(preview(outputs.lira.code).outputs, outputs, name);
    assert.deepEqual(previewJSON(outputs.json.code, previewTypeScript).outputs, outputs, name);
    const parsed = ts.createSourceFile("example.ts", outputs.ts.code, ts.ScriptTarget.ES2022, true);
    assert.deepEqual((parsed as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics, []);
    assert.ok(outputs.py.code);
    const py = spawnSync("python3", ["-c", 'import ast,sys; ast.parse(sys.stdin.read())'],
      { input: outputs.py.code, encoding: "utf8" });
    assert.equal(py.status, 0, py.stderr);
  }
});

test("restricted words allow active prefixes, quoted text and names but reject foreign input", () => {
  assert.ok(!rejectedEdit("defi", "defin", 5, true));
  assert.ok(rejectedEdit("defi", "defix", 5, true));
  assert.ok(rejectedEdit("defi", "defi ", 5, true));
  const start = "module shop\n";
  for (const text of [
    "def add(a,b):", "while flag", "define private bananas thing",
    "const fee = 1", "define variable fee = surprise", "module name other",
    "define function x()\n  return missing", "define class User {", "define function x()\n  return 3;",
  ]) {
    assert.ok(rejectedEdit(start, start + text, start.length + text.length), text);
    assert.ok(preview(start + text).issues.length, text);
  }
  assert.deepEqual(wordIssues(start + 'define function f(order: Order) -> string\n  return "not a keyword" + order.id'), []);
  // D060 and LIRA-30: inferred results and while loops are Lira words.
  assert.deepEqual(wordIssues(start + "define function f(n: number) -> inferred\n  while n > 0\n    assign n = n - 1\n  return n"), []);
  assert.ok(!rejectedEdit(start, "", 0));
  assert.ok(rejectedEdit("", "a".repeat(20001), 20001));
});

test("syntax and unsupported target errors are distinct", () => {
  const invalid = preview("module example\nreturn 1");
  assert.equal(invalid.issues[0].line, 2);
  assert.equal(invalid.outputs, undefined);
  const namespace = preview('module example\nimport all from "./models" as M');
  const namespaceOut = outputsOf(namespace);
  assert.ok(namespaceOut.py.error && namespaceOut.ts.code && namespaceOut.json.code);
  assert.match(namespaceOut.py.error, /namespace/);
  assert.match(namespaceOut.ts.code, /import \* as M/);
  assert.equal((parseJson(namespaceOut.json.code) as { body: { alias: string }[] }).body[0].alias, "M");
});

test("all DSL examples match the normalized JSON and backend goldens", () => {
  const scripts = new URL("./lira_scripts/shared/", import.meta.url);
  const files = fs.readdirSync(scripts, {recursive:true, encoding:"utf8"}).filter(file => file.endsWith(".lira"));
  assert.equal(files.length, 28);
  for (const file of files) {
    const path = file.replaceAll("\\", "/").slice(0, -5);
    const { issues, outputs } = preview(fs.readFileSync(new URL(file, scripts), "utf8"));
    assert.deepEqual(issues, [], file);
    assert.ok(outputs?.json.code);
    const expected = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), "utf8").trimEnd();
    assert.equal(outputs.json.code, expected("./lira_dsl/" + path + ".json"));
    for (const lang of ["ts", "py"] as const) {
      // Only the app harness bootstraps modules named main.
      const golden = expected("./lira_output/" + lang + "/" + path + "." + lang);
      const body = path.endsWith("/main") ? golden.replace(/\n(?:main\(\);|if __name__ == "__main__":\n    main\(\))$/, "").trimEnd() : golden;
      assert.equal(outputs[lang].code, body, file + " " + lang);
    }
  }
});

test("loopback server serves the application and only its static dependencies", async t => {
  const server = playgroundServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  const base = "http://127.0.0.1:" + address.port;
  const html = await fetch(base);
  assert.equal(html.status, 200);
  const csp = html.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(fs.readFileSync(new URL("./browser/playground.browser.test.mts", import.meta.url), "utf8"), /page\.waitForFunction/);
  const markup = await html.text();
  assert.equal(markup.match(/type="radio"/g)?.length, 4);
  assert.match(markup, /<textarea/);
  const ids = [...markup.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const language of ["lira", "ts", "py", "json"]) assert.ok(markup.includes('<option value="' + language + '">'));
  assert.ok(markup.includes('name="target" value="lira"'));
  const dir = fs.mkdtempSync(join(tmpdir(), "lira-worker-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const seen = new Set();
  async function check(url: string): Promise<void> {
    if (seen.has(url)) return;
    seen.add(url);
    const res = await fetch(url);
    assert.equal(res.status, 200, url);
    const text = await res.text();
    const file = join(dir, new URL(url).pathname);
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    for (const [, ref] of text.matchAll(/(?:from |await import\()"([^"]+\.m[jt]s)"/g)) {
      await check(new URL(ref, url).href);
    }
  }
  for (const [, ref] of markup.matchAll(/(?:href|src)="(\/playground\/[^"]+)"/g)) await check(base + ref);
  await check(base + "/playground/worker.mjs");
  assert.ok(seen.has(base + "/tools/lira_parser.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-helpers.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-types.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-profile.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-expressions.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-statements.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-declarations.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-finish.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-nested-binders.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-helpers.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-expressions.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-primitive-sites.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-returned-arrows.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-block-arrows.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-call-arrows.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-callback-arrows.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-guards.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-loops.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-else-children.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-list-grouping.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-overloads.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-predicates.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-strict-overload-sites.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-projections.mjs"));
  assert.ok(seen.has(base + "/tools/bidirectional/reader-bindings.mjs"));
  assert.equal((await fetch(base + "/tools/bidirectional/missing-reader.mjs")).status, 404);
  const servedImport = await (await fetch(base + "/tools/bidirectional/import.mjs")).text();
  assert.match(servedImport, /from ["']\.\/reader-helpers\.mjs["']/);
  const servedBindings = await (await fetch(base + "/tools/bidirectional/reader-bindings.mjs")).text();
  assert.match(servedBindings, /from ["']\.\/reader-types\.mjs["']/);
  assert.equal(servedBindings.includes(": any"), false);
  assert.match(servedImport, /from ["']\.\/reader-expressions\.mjs["']/);
  assert.match(servedImport, /from ["']\.\/reader-statements\.mjs["']/);
  assert.match(servedImport, /from ["']\.\/reader-declarations\.mjs["']/);
  assert.match(servedImport, /from ["']\.\/reader-strict\.mjs["']/);
  assert.match(servedImport, /from ["']\.\/reader-projections\.mjs["']/);
  assert.match(servedImport, /from ["']\.\/reader-bindings\.mjs["']/);
  assert.doesNotMatch(servedImport, /native-projections/);
  assert.doesNotMatch(servedImport, /reader-(helpers|types|expressions|statements|declarations|strict|projections|bindings)\.mts/);
  assert.equal(servedImport.includes(": string"), false);
  const servedHelpers = await (await fetch(base + "/tools/bidirectional/reader-helpers.mjs")).text();
  assert.match(servedHelpers, /export function syntaxOf/);
  assert.equal(servedHelpers.includes(": Node"), false);
  // Execute the actual served modules in isolation from node_modules.
  const served = (path: string) => import(pathToFileURL(join(dir, path)).href);
  const { convert: readPython } = await served("api/python.mjs") as { convert: typeof import("../api/python.mts").convert };
  const converted = readPython({ from: "py", source: "def ok(x: bool) -> bool: return x" }, { target: "ts" });
  assert.match(converted.files[0].code, /function ok/);
  const { compileUnit } = await served("tools/bidirectional/compiler.mjs") as {
    compileUnit: (source: string) => { diagnostics: unknown; syntax: unknown };
  };
  for (const { id, source } of cases) {
    const { diagnostics, syntax } = compileUnit(source);
    assert.deepEqual(syntax, [], id);
    assert.deepEqual(diagnostics, baseline[id], id);
  }
  const browser = await served("playground/typescript.mjs") as { previewTypeScript: typeof previewTypeScript };
  const shipping = outputsOf(preview(examples["Shipping rates"]));
  assert.ok(shipping.ts.code);
  const source = shipping.ts.code;
  assert.deepEqual(browser.previewTypeScript(source), previewTypeScript(source));
  assert.equal((await fetch(base + "/package.json")).status, 404);
  assert.equal((await fetch(base, { method: "POST" })).status, 404);
  const probe = await fetch(base + "/playground/mts-probe.mjs");
  assert.equal(probe.status, 200);
  assert.match(probe.headers.get("content-type") ?? "", /text\/javascript/);
  const probeJs = await probe.text();
  assert.match(probeJs, /export const n = 1/);
  assert.equal(probeJs.includes(": number"), false);
});

test("TypeScript and both JSON profiles round-trip through real Lira words", () => {
  const typed = previewTypeScript("function sum(x: number, y: number): number { return x + y }");
  assert.deepEqual(typed.issues, []);
  const typedOut = outputsOf(typed);
  assert.ok(typedOut.lira.code && typedOut.py.code && typedOut.ts.code && typedOut.json.code);
  assert.match(typedOut.lira.code, /define function sum.*\n  return \(x \+ y\)/);
  assert.match(typedOut.py.code, /def sum/);
  const legacy = preview(typedOut.lira.code);
  const legacyOut = outputsOf(legacy);
  assert.equal(legacyOut.ts.code, typedOut.ts.code);
  for (const result of [typed, legacy]) {
    const resultOut = outputsOf(result);
    assert.ok(resultOut.json.code);
    const json = resultOut.json.code;
    assert.deepEqual(previewJSON(json, previewTypeScript).outputs, result.outputs);
    const ir = parseJson(json) as { body: Record<string, unknown>[] };
    ir.body[0].extra = true;
    assert.ok(previewJSON(JSON.stringify(ir), previewTypeScript).issues.length);
  }
  for (const bad of ["{", "null", "[]", '{"module":{"op":"module","name":"x"},"body":[{}]}']) {
    assert.ok(previewJSON(bad, previewTypeScript).issues.length);
  }
});

test("input diagnostics and independent target limits are visible", () => {
  const shipping = outputsOf(preview(examples["Shipping rates"]));
  assert.ok(shipping.ts.code && shipping.lira.code && shipping.py.code);
  const imported = previewTypeScript(shipping.ts.code);
  const importedOut = outputsOf(imported);
  assert.equal(importedOut.lira.code, shipping.lira.code);
  assert.ok(importedOut.lira.code);
  assert.match(importedOut.lira.code, /call shippingCost/);
  // Shipping rates is typed Lira, so its TS also reaches Python via Lira (LIRA-51).
  assert.equal(importedOut.py.code, shipping.py.code);
  const incomplete = previewTypeScript("function f() { return missing }");
  assert.ok(incomplete.diagnostics?.[0]);
  assert.match(incomplete.diagnostics[0].message, /TS2304/);
  const incompleteOut = outputsOf(incomplete);
  assert.ok(incompleteOut.lira.error);
  assert.match(incompleteOut.lira.error, /Undeclared name missing/);
  const untyped = outputsOf(previewTypeScript("function f(x) { return x }"));
  assert.ok(untyped.lira.error);
  assert.match(untyped.lira.error, /explicit parameter and field types/);
  assert.ok(incompleteOut.ts.code);
  assert.ok(incompleteOut.json.code);
  assert.match(previewTypeScript("function {").issues[0].message, /TS\d+/);
  // LIRA-51: the TS backend's own for-of and throw now read back as the same Lira.
  for (const name of ["List total", "Input validation"] as const) {
    const lira = outputsOf(preview(examples[name]));
    assert.ok(lira.ts.code && lira.lira.code);
    assert.equal(outputsOf(previewTypeScript(lira.ts.code)).lira.code, lira.lira.code);
  }
  const unsupported = previewTypeScript("function f(xs: number[]): number {\n  let total = 0\n  do total = total + 1; while (total < 3)\n  return total\n}");
  // D059: the loop stays opaque. TypeScript keeps it; Lira and Python are
  // refused at the loop's own source range.
  assert.deepEqual(unsupported.issues, []);
  const unsupportedOut = outputsOf(unsupported);
  assert.ok(unsupportedOut.ts.code);
  assert.match(unsupportedOut.ts.code, /\n  do total = total \+ 1; while \(total < 3\)\n/);
  for (const target of ["lira", "py"] as const) {
    const refusal = unsupportedOut[target].issues?.find(i => "keyword" in i && i.keyword === "ts.syntax.DoStatement") as { line?: number; column?: number; path?: string } | undefined;
    assert.ok(refusal);
    assert.equal(refusal.line, 3);
    assert.equal(refusal.column, 3);
    assert.equal(refusal.path, "/body/0/body/1");
  }
});


test("the vocabulary strip lists distinct Lira words in reading order", () => {
  const text = 'module demo\n# throw\ndefine function greet() -> string\n  return "if else return"';
  assert.deepEqual(usedKeywords(text), ["module", "define", "function", "string", "return"]);
  const shippingLira = outputsOf(preview(examples["Shipping rates"])).lira.code;
  assert.ok(shippingLira);
  assert.ok(usedKeywords(shippingLira).includes("call"));
});

test("playground summaries, generated files and target issues match CLI output", () => {
  const additionJson = outputsOf(preview(examples.Addition)).json.code;
  assert.ok(additionJson);
  const rows: [string, string, string][] = [
    ["lira", examples.Addition, "ts"],
    ["ts", "function greet(s) {return s}", "py"],
    ["ts", "function greet(s: string): string {return s}", "py-ok"],
    ["ts", "function greet(s: string) {return s}", "py-ok"],
    ["json", additionJson, "description"],
  ];
  for (const [from, input, target] of rows) {
    const ui = from === "ts" ? previewTypeScript(input)
      : from === "json" ? previewJSON(input, previewTypeScript) : preview(input);
    const uiOut = outputsOf(ui);
    const run = spawnSync(process.execPath, ["tools/lira.mts", "convert", "-", "--from", from, "--target", target.slice(0, 2) === "py" ? "py" : target],
      { input, encoding: "utf8" });
    if (target === "py-ok") {
      assert.equal(run.status, 0, run.stderr);
      assert.ok(uiOut.py.code);
      assert.equal(run.stdout.trimEnd(), uiOut.py.code.trimEnd());
    } else if (target === "py") {
      assert.equal(run.status, 1);
      const reported = parseJson(run.stderr) as { blocking: boolean; tsCode?: number }[];
      assert.deepEqual(reported.filter(i => i.blocking), uiOut.py.issues);
      assert.deepEqual(reported.filter(i => !i.blocking).map(i => i.tsCode), [7006]);
      assert.equal(run.stdout, "");
    } else {
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout.trimEnd(), target === "description" ? ui.description : uiOut[target].code);
    }
  }
});

test("the page itself never loads an optional parser", () => {
  const seen = new Set<string>();
  (function visit(url: URL) {
    if (seen.has(url.pathname)) return;
    seen.add(url.pathname);
    // Static imports only: the worker loads its parser with import().
    const { statements } = ts.createSourceFile(url.pathname, fs.readFileSync(url, "utf8"), ts.ScriptTarget.Latest);
    for (const statement of statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const moduleSpecifier = statement.moduleSpecifier;
      if (!moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) continue;
      const ref = moduleSpecifier.text;
      assert.match(ref, /^\.{1,2}\//, url.pathname + " imports " + ref);
      visit(new URL(ref, url));
    }
  })(new URL("../playground/app.mts", import.meta.url));
  const loaded = (name: string) => [...seen].some(path => path.endsWith(name));
  assert.ok(loaded("/api/plugin-host.mts") || loaded("/api/plugin-host.mjs"));
  for (const name of ["/api/typescript.mjs", "/api/python.mts", "/bidirectional/import.mjs", "/bidirectional/python.mts", "/bidirectional/platform.mts"]) assert.equal(loaded(name), false, name);
});
