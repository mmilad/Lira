import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import cases from "./cases.json" with { type: "json" };
import { describe, operations, importDSL, importTypeScript, emit } from "../../tools/bidirectional/index.mjs";

const sample = id => importTypeScript(cases.find(c => c.id === id).source);
const text = id => {
  const unit = sample(id);
  return describe(unit.ir, unit.links);
};

test("all legacy goldens print and reparse, including imports and control flow", () => {
  const dir = fileURLToPath(new URL("../lira_dsl/", import.meta.url));
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".json"));
  assert.equal(files.length, 28);
  for (const file of files) {
    const ir = JSON.parse(fs.readFileSync(path.join(dir, file)));
    const output = emit(ir, "dsl");
    assert.ok(output.code, file + JSON.stringify(output.errors));
    const again = importDSL(output.code);
    assert.deepEqual(again.errors, []);
    assert.equal(emit(again.ir, "dsl").code, output.code);
    assert.ok(describe(again.ir));
    assert.ok(operations(again.ir).length);
  }
});

test("shared typed input can target TS, Lira and Python without stored source", () => {
  const dsl = "module math_demo\ndefine function sum(x: number, y: number) -> number\n  return x + y";
  const { ir } = importDSL(dsl);
  const ts = emit(ir, "ts");
  assert.deepEqual(ts.errors, []);
  const imported = importTypeScript(ts.code, "math_demo").ir;
  assert.equal(imported.module.sourceKind, "script");
  // Compare structure independently of DSL IDs and TS-only module metadata.
  const portable = JSON.parse(JSON.stringify(ir, (k, v) => k === "id" ? undefined : v));
  assert.deepEqual(imported.body, portable.body);
  assert.equal(imported.module.name, portable.module.name);
  assert.deepEqual(importDSL(emit(ir, "dsl").code).ir, ir);
  const py = emit(ir, "py");
  assert.equal(py.strength, "compatible");
  const run = spawnSync("python3", ["-c", py.code + "\nprint(sum(8,3))"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "11");
  assert.ok(importDSL("define class Broken").errors.length);
  assert.ok(emit(ir, "unknown").errors.length);
});

test("summaries preserve ambiguity and describe nested code separately", () => {
  assert.equal(text("opaque"), "Defines function combine(a, b).\n  Returns (a + b).");
  assert.equal(text("reset-and-read"), "Defines function resetAndRead(s).\n  Writes false to s.dirty.\n  Returns s.id.");
  assert.match(text("getter"), /Defines getter caption\(\)/);
  assert.match(text("make-adder"), /Captures n\.\n    When called \(x\), returns \(x \+ n\)/);
  const facts = operations(sample("to-names").ir);
  assert.deepEqual(facts.filter(f => f.action === "call").map(f => f.name), ["people.map"]);
  const read = facts.find(f => f.name === "p.name" && f.action === "read");
  assert.equal(read.scope, "/body/0/init/expression/args/0");
  assert.deepEqual(operations(sample("clamp").ir).filter(f => f.action === "call").map(f => f.name),
    ["Math.max", "Math.min"]);
});

test("target support is independent and unsupported input never silently degrades", () => {
  // D060: rows whose only gap was an omitted result type now reach Lira and
  // Python, and TS -> Lira -> TS keeps the omission. The others stay refused
  // (unresolved names, block lambdas, mixed + operands).
  // D071: make-adder, a lambda returning an expression lambda, converts too.
  // D081: currency (toFixed) and clamp (Math.min, Math.max) convert through Python helpers.
  // D088: getter and setter convert through a Python property().
  const convertible = ["numeric", "predicate", "discount", "within", "reader", "balance", "default-user", "async", "make-adder", "branches", "currency", "clamp", "getter", "setter"];
  for (const { id } of cases.slice(0,20)) {
    const { ir, links } = sample(id);
    assert.ok(describe(ir, links));
    assert.ok(operations(ir).length);
    for (const target of ["dsl", "py"]) {
      const result = emit(ir, target);
      if (convertible.includes(id)) {
        assert.ok(result.code, id + " " + target);
        continue;
      }
      assert.equal(result.code, null, id);
      assert.equal(result.errors[0].target, target);
    }
    if (!convertible.includes(id)) continue;
    const lira = emit(ir, "dsl").code;
    if (id !== "setter") assert.match(lira, /-> inferred/, id);
    const back = importTypeScript(emit(importDSL(lira).ir, "ts").code).ir;
    assert.deepEqual(back.body, ir.body, id);
  }
  const { ir } = importTypeScript("function hello(name: string): string {return name}");
  assert.ok(emit(ir, "dsl").code);
  assert.match(emit(ir, "py").code, /def hello\(name: str\) -> str:/);
  const untyped = importTypeScript("function hello(name) {return name}").ir;
  assert.equal(emit(untyped, "py").code, null);
});
