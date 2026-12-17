import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { once } from "node:events";
import ts from "typescript";
import { spawnSync } from "node:child_process";
import { examples } from "../playground/examples.mjs";
import { wordIssues, rejectedEdit } from "../playground/editor.mjs";
import { preview } from "../playground/preview.mjs";
import { playgroundServer } from "../tools/serve.mjs";

test("every example can be typed and generates all three outputs", () => {
  for (const [name, source] of Object.entries(examples)) {
    for (let i = 1; i <= source.length; i++) {
      const bad = rejectedEdit(source.slice(0, i - 1), source.slice(0, i), i, true);
      assert.ok(!bad, name + " " + source.slice(0, i) + " " + bad?.message);
    }
    const { outputs, issues } = preview(source);
    assert.deepEqual(issues, [], name);
    assert.ok(JSON.parse(outputs.json.code).module.name);
    const parsed = ts.createSourceFile("example.ts", outputs.ts.code, ts.ScriptTarget.ES2022, true);
    assert.deepEqual(parsed.parseDiagnostics, []);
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
  assert.ok(!rejectedEdit(start, "", 0));
  assert.ok(rejectedEdit("", "a".repeat(20001), 20001));
});

test("syntax and unsupported target errors are distinct", () => {
  const invalid = preview("module example\nreturn 1");
  assert.equal(invalid.issues[0].line, 2);
  assert.equal(invalid.outputs, undefined);
  const namespace = preview('module example\nimport all from "./models" as M');
  assert.match(namespace.outputs.py.error, /namespace/);
  assert.match(namespace.outputs.ts.code, /import \* as M/);
  assert.equal(JSON.parse(namespace.outputs.json.code).body[0].alias, "M");
});

test("all DSL examples match the normalized JSON and backend goldens", () => {
  const scripts = new URL("./lira_scripts/shared/", import.meta.url);
  const files = fs.readdirSync(scripts, {recursive:true}).filter(file => file.endsWith(".lira"));
  assert.equal(files.length, 28);
  for (const file of files) {
    const path = file.replaceAll("\\", "/").slice(0, -5);
    const { issues, outputs } = preview(fs.readFileSync(new URL(file, scripts), "utf8"));
    assert.deepEqual(issues, [], file);
    const expected = rel => fs.readFileSync(new URL(rel, import.meta.url), "utf8").trimEnd();
    assert.equal(outputs.json.code, expected("./lira_dsl/" + path + ".json"));
    for (const lang of ["ts", "py"]) {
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
  const base = "http://127.0.0.1:" + server.address().port;
  const html = await fetch(base);
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-security-policy"), /connect-src 'none'/);
  const markup = await html.text();
  assert.equal(markup.match(/type="radio"/g).length, 3);
  assert.match(markup, /<textarea/);
  const seen = new Set();
  async function check(url) {
    if (seen.has(url)) return;
    seen.add(url);
    const res = await fetch(url);
    assert.equal(res.status, 200, url);
    const text = await res.text();
    for (const [, ref] of text.matchAll(/from "([^"]+\.mjs)"/g)) {
      await check(new URL(ref, url).href);
    }
  }
  for (const [, ref] of markup.matchAll(/(?:href|src)="(\/playground\/[^"]+)"/g)) await check(base + ref);
  assert.ok(seen.has(base + "/tools/lira_parser.mjs"));
  assert.equal((await fetch(base + "/package.json")).status, 404);
  assert.equal((await fetch(base, { method: "POST" })).status, 404);
});
