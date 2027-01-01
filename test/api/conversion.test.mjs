import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as api from "@mmilad/lira";
import * as full from "@mmilad/lira/typescript";
import cases from "../bidirectional/cases.json" with { type: "json" };
import baseline from "../bidirectional/diagnostics.json" with { type: "json" };
import { emitPackage } from "../../tools/emit-package.mjs";

test("published usage example type-checks in strict mode and executes as ESM", () => {
  const doc = readFileSync(new URL("../../docs/conversion-api.md", import.meta.url), "utf8");
  const source = doc.split("\x60\x60\x60ts\n")[1].split("\n\x60\x60\x60")[0];
  const pack = emitPackage();
  const options = { strict: true, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, noEmit: true, types: [] };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  host.readFile = file => file.endsWith("usage.mts") ? source : read(file);
  const resolve = host.resolveModuleNames?.bind(host);
  host.resolveModuleNames = (names, containingFile, reused, redirected, opts) => names.map(name => {
    if (name === "@mmilad/lira" || name.startsWith("@mmilad/lira/")) {
      const sub = name === "@mmilad/lira" ? "index" : name.slice("@mmilad/lira/".length);
      return { resolvedFileName: join(pack, "api", sub + ".d.mts"), extension: ts.Extension.Dmts };
    }
    return resolve ? resolve([name], containingFile, reused, redirected, opts)[0] : ts.resolveModuleName(name, containingFile, opts, host).resolvedModule;
  });
  const program = ts.createProgram(["usage.mts"], options, host);
  assert.deepEqual(ts.getPreEmitDiagnostics(program).map(d => d.messageText), []);
  const run = spawnSync(process.execPath, ["--input-type=module-typescript"], { input: source, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /math\.ts/);
  assert.match(run.stdout, /math\.py/);
  assert.match(run.stdout, /unsupported-output py/);
});

test("portable conversion never resolves the TS compiler or the analysis platform", () => {
  const input = [
    'import { registerHooks } from "node:module";',
    'registerHooks({resolve(name, context, next) {',
    '  if (name === "typescript" || name.endsWith("platform.mjs")) throw Error(name);',
    '  return next(name, context);',
    '}});',
    'const {convert} = await import("@mmilad/lira");',
    'console.log(convert({from:"lira",source:"module m"},{target:["ts","py"]}).ok);',
  ].join("\n");
  const run = spawnSync(process.execPath, ["--input-type=module"], { input, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "true");
});

test("both entries agree with 28 Lira and JSON fixtures and the code goldens", () => {
  const scripts = new URL("../lira_scripts/shared/", import.meta.url);
  const paths = readdirSync(scripts, { recursive: true }).filter(f => f.endsWith(".lira"));
  assert.equal(paths.length, 28);
  for (const path of paths) {
    const name = path.replaceAll("\\", "/").slice(0, -5);
    const input = { from: "lira", source: readFileSync(new URL(name + ".lira", scripts), "utf8") };
    const options = { target: ["ts", "py"], entry: name.endsWith("/main") };
    const result = api.convert(input, options);
    assert.ok(result.ok, name);
    assert.deepEqual(full.convert(input, options), result);
    assert.deepEqual(api.compile(result.ir, options).files, result.files);
    const json = api.convert(input, { target: "json" }).files[0].code;
    assert.deepEqual(api.convert({ from: "json", source: json }, options).files, result.files);
    for (const { target, code } of result.files) {
      const golden = new URL("../lira_output/" + target + "/" + name + "." + target, import.meta.url);
      assert.equal(code.trimEnd(), readFileSync(golden, "utf8").trimEnd(), name);
    }
  }
});

test("TS units retain diagnostics, analysis and independent target outcomes", () => {
  for (const { id, source } of cases) {
    const r = full.convert({ from: "ts", source }, { target: ["ts", "facts", "description"] });
    assert.deepEqual(r.issues.filter(d => !d.blocking).map(d => d.tsCode), baseline[id].map(d => d.code));
    assert.equal(r.files.length, r.ok ? 3 : 0);
    if (!r.ok) continue;
    const facts = JSON.parse(r.files[1].code);
    assert.deepEqual(facts.links, r.links);
    assert.deepEqual(facts.spans, r.spans);
    assert.ok(facts.operations.length);
    if (id === "make-adder") assert.match(r.files[2].code, /Captures n/);
    assert.equal(api.validate(r.ir).issues[0].code, "requires-typescript");
    assert.deepEqual(full.validate(r.ir).links, r.links);
  }
  // Lira can spell a namespace import; Python has no mapping for it yet (D041).
  const input = { from: "ts", moduleName: "custom", source: 'import * as M from "./m";\nexport function greet(s: string): string {return s}' };
  const r = full.convert(input, { target: ["lira", "py"] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.files.map(f => f.name), ["custom.lira"]);
  const refusal = r.issues.find(i => i.blocking);
  assert.equal(refusal.target, "py");
  assert.match(refusal.message, /namespace/);
  assert.equal(api.parse(input).issues[0].code, "requires-typescript");
  assert.ok(full.roundTrip(input.source).ok);
});

test("reject malformed inputs, bad options and non-JSON IR without leaking source", () => {
  for (const input of [
    {}, null, { from: "ts", moduleName: "0oops", source: "" }, { from: "json", source: "{" },
    { from: "lira", source: "module m\ndefine constant x = 1.2.3" },
    { from: "lira", source: "module m\ndefine constant x = -0" },
  ]) {
    const r = full.convert(input, { target: "ts" });
    assert.equal(r.ok, false);
    assert.deepEqual(r.files, []);
    assert.ok(r.issues[0].blocking);
  }
  const { ir } = api.parse({ from: "lira", source: "module m" });
  for (const target of [[], ["ts", "ts"], "toString", undefined, "php"]) {
    assert.equal(api.compile(ir, { target }).issues[0].code, "invalid-request");
  }
  ir.body.push(ir);
  assert.equal(api.validate(ir).ok, false);
});
