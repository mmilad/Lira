// D056 phase 1: every IR node maps to a declared keyword, and a target is
// disabled with one issue per unsupported keyword use.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { convert, parse } from "@mmilad/lira/typescript";
import { keywordsOf, SHARED, LANGUAGE_KEYWORDS, WRITERS } from "../tools/keywords.mjs";
import cases from "./bidirectional/cases.json" with { type: "json" };

const known = new Set([...SHARED, ...LANGUAGE_KEYWORDS.map(k => k.id)]);
const root = fileURLToPath(new URL("./", import.meta.url));

test("every node of every fixture and TS corpus row has a declared keyword", () => {
  const units = [];
  for (const dir of ["lira_scripts/shared", "soundness/accept"]) {
    for (const f of readdirSync(path.join(root, dir), { recursive: true }).filter(f => String(f).endsWith(".lira"))) {
      units.push(parse({ from: "lira", source: readFileSync(path.join(root, dir, String(f)), "utf8") }).ir);
    }
  }
  for (const c of cases) {
    const r = parse({ from: "ts", source: c.source });
    if (r.ir) units.push(r.ir);
  }
  assert.ok(units.length >= 55);
  for (const ir of units) {
    for (const { keyword, path: at } of keywordsOf(ir)) assert.ok(known.has(keyword), `${keyword} at ${at}`);
  }
  for (const writer of Object.values(WRITERS)) for (const k of writer.supports) assert.ok(known.has(k), k);
});

test("a target lists every blocking keyword with its IR path", () => {
  const source = `class Temp {
  private c: number = 0
  get f(): number { return this.c * 2 }
  scale(k) { return (x: number) => x * k }
}`;
  const result = convert({ from: "ts", source }, { target: ["ts", "py", "lira", "keywords"] });
  assert.deepEqual(result.files.map(f => f.target), ["ts", "keywords"]);
  const blocked = result.issues.filter(i => i.blocking);
  for (const target of ["py", "lira"]) {
    const mine = blocked.filter(i => i.target === target).map(i => [i.keyword, i.path]);
    assert.deepEqual(mine, [
      ["ts.getter", "/body/0/members/1"],
      ["ts.annotation.omitted", "/body/0/members/2/params/0/type"],
      ["ts.annotation.omitted", "/body/0/members/2/returns"],
      ["ts.lambda", "/body/0/members/2/body/0/value"],
      ["ts.annotation.omitted", "/body/0/members/2/body/0/value/returns"],
    ]);
    for (const issue of blocked.filter(i => i.target === target)) {
      assert.equal(issue.code, "unsupported-output");
      // The node itself or its nearest enclosing node has a source range.
      const owner = Object.keys(result.spans).filter(p => issue.path.startsWith(p)).sort((a, b) => b.length - a.length)[0];
      assert.ok(owner && owner.length > "/body/0".length, issue.path);
    }
  }
  const report = JSON.parse(result.files[1].code);
  assert.ok(report.keywords.includes("ts.lambda") && report.keywords.includes("decl.class"));
  assert.deepEqual(report.targets.ts, []);
  assert.equal(report.targets.py.length, 5);
});

test("a portable program blocks no target and Python alone refuses namespace imports", () => {
  const ok = convert({ from: "lira", source: "module m\ndefine function f(x: number) -> number\n  return x + 1" }, { target: "keywords" });
  assert.deepEqual(JSON.parse(ok.files[0].code).targets, { ts: [], py: [], lira: [] });
  const ns = convert({ from: "lira", source: 'module m\nimport all from "./x" as X' }, { target: ["ts", "py", "lira"] });
  assert.deepEqual(ns.files.map(f => f.target), ["ts", "lira"]);
  assert.equal(ns.issues[0].keyword, "decl.import.namespace");
});
