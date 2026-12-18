// LIRA-36: generated ranges map back to IR paths and, where the input recorded
// them, to source ranges. Maps are provenance only; they never take part in
// semantic comparison.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { convert, parse } from "@mmilad/lira/typescript";
import cases from "../bidirectional/cases.json" with { type: "json" };

const root = fileURLToPath(new URL("../", import.meta.url));
const at = (ir, p) => p.split("/").slice(1).reduce((value, key) => value?.[key], ir);
const slice = (text, range) => text.slice(range.start, range.end);

function inputs() {
  const out = [];
  for (const dir of ["lira_scripts/shared", "soundness/accept"]) {
    for (const f of readdirSync(path.join(root, dir), { recursive: true }).filter(f => String(f).endsWith(".lira"))) {
      out.push({ from: "lira", source: readFileSync(path.join(root, dir, String(f)), "utf8"), name: String(f) });
    }
  }
  for (const c of cases) out.push({ from: "ts", source: c.source, name: c.id });
  return out;
}

function checkMap(file, ir, source, name) {
  const label = `${name} ${file.target}`;
  assert.ok(Array.isArray(file.map) && file.map.length, label);
  let previous = null;
  const open = [];
  for (const entry of file.map) {
    assert.ok(0 <= entry.start && entry.start < entry.end && entry.end <= file.code.length, label);
    const text = slice(file.code, entry);
    assert.equal(text, text.trim(), label);
    assert.notEqual(at(ir, entry.path), undefined, `${label} ${entry.path}`);
    // Ranges are sorted and nest: each one is inside or after the enclosing ones.
    if (previous) assert.ok(entry.start >= previous.start, label);
    while (open.length && open.at(-1).end <= entry.start) open.pop();
    if (open.length) {
      assert.ok(entry.end <= open.at(-1).end, `${label} ${entry.path} crosses ${open.at(-1).path}`);
      // Python moves field defaults into __init__, so only TypeScript nests by path.
      if (file.target === "ts") assert.ok(entry.path.startsWith(open.at(-1).path + "/"), `${label} ${entry.path} inside ${open.at(-1).path}`);
    }
    open.push(entry);
    previous = entry;
    if (entry.source) {
      assert.ok(entry.path === entry.source.path || entry.path.startsWith(entry.source.path + "/"), label);
      assert.ok(0 <= entry.source.start && entry.source.start < entry.source.end && entry.source.end <= source.length, label);
    }
  }
}

test("every generated TypeScript and Python file maps back to IR paths and source ranges", () => {
  let files = 0;
  for (const { from, source, name } of inputs()) {
    const plain = convert({ from, source }, { target: ["ts", "py"] });
    const mapped = convert({ from, source }, { target: ["ts", "py"], sourceMap: true });
    assert.deepEqual(mapped.files.map(f => f.code), plain.files.map(f => f.code), name);
    assert.deepEqual(mapped.issues, plain.issues, name);
    for (const file of mapped.files) {
      checkMap(file, mapped.ir, source, name);
      assert.ok(file.map.some(e => e.source), name);
      files++;
    }
  }
  assert.ok(files >= 80, String(files));
});

test("declarations and nested expressions map to exact UTF-16 source ranges", () => {
  const source = 'export function f(name: string): string {\r\n  const greeting = "héllo 🙂 " + name;\r\n  return greeting;\r\n}';
  const result = convert({ from: "ts", source }, { target: ["ts", "py"], sourceMap: true });
  for (const file of result.files) {
    const find = p => file.map.find(e => e.path === p);
    const name = find("/body/0/body/0/init/right");
    assert.equal(slice(file.code, name), "name");
    assert.equal(slice(source, name.source), "name");
    assert.equal(name.source.start, source.indexOf("+ name") + 2);
    const literal = find("/body/0/body/0/init/left");
    assert.equal(slice(file.code, literal), '"héllo 🙂 "');
    assert.equal(slice(source, literal.source), '"héllo 🙂 "');
    assert.equal(slice(source, find("/body/0/body/1").source), "return greeting;");
  }
  // Lira input records declarations and statements; expressions inherit the line.
  const lira = 'module m\r\ndefine function f(x: number) -> number\r\n  return x + 1';
  const py = convert({ from: "lira", source: lira }, { target: "py", sourceMap: true }).files[0];
  const left = py.map.find(e => e.path === "/body/0/body/0/value/left");
  assert.equal(slice(py.code, left), "x");
  assert.deepEqual([left.source.path, slice(lira, left.source)], ["/body/0/body/0", "return x + 1"]);
  assert.equal(slice(lira, py.map.find(e => e.path === "/body/0").source), "define function f(x: number) -> number");
});

test("synthetic output has no entry and marker characters disable only the map", () => {
  const source = 'module m\ndefine export function main()\n  call print(10 / 4)';
  const py = convert({ from: "lira", source }, { target: "py", sourceMap: true, entry: true }).files[0];
  for (const synthetic of ["def _lira_div", "def _lira_str", "from __future__", 'if __name__ == "__main__":']) {
    const offset = py.code.indexOf(synthetic);
    assert.ok(offset >= 0, synthetic);
    assert.ok(!py.map.some(e => e.start <= offset && offset < e.end), synthetic);
  }
  // A field default moved into Python's __init__ still maps to its property.
  const cls = 'module m\ndefine class A\n  define public property n: number = 41\n  define constructor(k: number)\n    set this.n = k';
  const moved = convert({ from: "lira", source: cls }, { target: "py", sourceMap: true }).files[0];
  const init = moved.map.find(e => e.path === "/body/0/members/0/init");
  const ctor = moved.map.find(e => e.path === "/body/0/members/1");
  assert.equal(slice(moved.code, init), "41.0"); // D066: Python numbers are floats
  assert.ok(ctor.start < init.start && init.end < ctor.end);
  assert.equal(slice(cls, init.source), "define public property n: number = 41");
  const call = py.map.find(e => e.path === "/body/0/body/0/args/0");
  assert.equal(slice(py.code, call), "_lira_div(10.0, 4.0)");
  const marked = convert({ from: "lira", source: 'module m\ndefine function f() -> string\n  return "\\ue000"' },
    { target: ["ts", "py"], sourceMap: true });
  assert.equal(marked.ok, true);
  assert.deepEqual(marked.files.map(f => "map" in f), [false, false]);
  assert.deepEqual(marked.issues.map(i => [i.code, i.blocking, i.target]),
    [["source-map-unavailable", false, "ts"], ["source-map-unavailable", false, "py"]]);
  assert.equal(convert({ from: "lira", source }, { target: "py", sourceMap: "yes" }).issues[0].code, "invalid-request");
});

test("paths identify nodes within one revision only, and formatting never changes semantics", () => {
  const before = "export function f(x: number): number {\n  return x * 2;\n}";
  const edited = "export function f(x: number): number {\n  const y = x;\n  return y * 2;\n}";
  const a = convert({ from: "ts", source: before }, { target: "ts", sourceMap: true });
  const b = convert({ from: "ts", source: edited }, { target: "ts", sourceMap: true });
  const target = (r, p) => slice(r.files[0].code, r.files[0].map.find(e => e.path === p));
  // The same path names a different statement after the edit; the map follows the new tree.
  assert.equal(target(a, "/body/0/body/0"), "return (x * 2);");
  assert.equal(target(b, "/body/0/body/0"), "const y = x;");
  assert.equal(target(b, "/body/0/body/1"), "return (y * 2);");
  // Reformatting changes source ranges but not IR, links, output or output ranges.
  const spaced = "export   function f( x : number ) : number\n{\n\n    return x*2\n}";
  const c = convert({ from: "ts", source: spaced }, { target: "ts", sourceMap: true });
  assert.deepEqual([c.ir, c.links], [a.ir, a.links]);
  assert.equal(c.files[0].code, a.files[0].code);
  assert.deepEqual(c.files[0].map.map(({ start, end, path }) => [start, end, path]),
    a.files[0].map.map(({ start, end, path }) => [start, end, path]));
  assert.notDeepEqual(c.files[0].map.map(e => e.source), a.files[0].map.map(e => e.source));
  assert.deepEqual(parse({ from: "ts", source: spaced }).ir, parse({ from: "ts", source: before }).ir);
});
