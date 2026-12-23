// LIRA-26 (D085): constructor parameter properties become a property, a
// plain parameter and an assignment after super(...).
// LIRA-116 (D114): only where that lowering is exact. The portable source
// declares `count` after the constructor without an initializer; the
// earlier shape (`count: number = 1` above it) keeps the constructor text.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

const source = `class Base {
  constructor(public readonly id: number) {}
  describe(): string { return "base " + this.id }
}
class Tagged extends Base {
  constructor(id: number, private tag: string, protected weight: number) {
    super(id)
    this.count = 1 + weight
  }
  count: number
  label(): string { return this.tag + "#" + this.id + " x" + this.count }
}
export function main(): void {
  const t = new Tagged(7, "box", 2)
  console.log(t.label())
  console.log(t.describe())
}
`;

test("parameter properties reach Lira and Python with TypeScript's initialization order", () => {
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(blocking(r), []);
  const lira = code(r, "lira");
  assert.match(lira, /define public readonly property id: number\n  define constructor\(id: number\)\n    set this\.id = id\n/);
  assert.match(lira, /define constructor\(id: number, tag: string, weight: number\)\n    call super\(id\)\n    set this\.tag = tag\n    set this\.weight = weight\n    set this\.count = /);
  assert.match(lira, /define private property tag: string\n  define protected property weight: number\n/);
  // TypeScript input -> TypeScript prints the explicit form, which reads back to the same IR.
  assert.deepEqual(convert({ from: "ts", source: code(r, "ts") }, { target: "ir" }).ir.body, r.ir.body);
  // Run the original TypeScript and the Python output.
  const withMain = source + "main();\n";
  const dir = mkdtempSync(path.join(tmpdir(), "lira-params-"));
  try {
    writeFileSync(path.join(dir, "main.js"), ts.transpileModule(withMain, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText);
    const py = fromLira({ from: "lira", source: lira }, { target: "py", entry: true });
    assert.deepEqual(blocking(py), []);
    writeFileSync(path.join(dir, "main.py"), code(py, "py"));
    const node = spawnSync(process.execPath, [path.join(dir, "main.js")], { encoding: "utf8" });
    const python = spawnSync("python3", ["-I", "-B", path.join(dir, "main.py")], { encoding: "utf8" });
    assert.equal(node.stdout, "box#7 x3\nbase 7\n");
    assert.equal(python.stdout.replace(/\r\n/g, "\n"), node.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parameter properties that Lira cannot express stay opaque", () => {
  for (const ctor of ["constructor(private x?: number) {}", "constructor(private x: number = 1) {}", "constructor(private { a }: { a: number }) {}"]) {
    const r = convert({ from: "ts", source: `class A { ${ctor} }\n` }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => /ts\.syntax\./.test(i.keyword ?? "")), ctor);
  }
  // A field initializer may not read a parameter property: it runs first.
  const early = convert({ from: "ts", source: "class A { y: number = this.x + 1; constructor(private x: number) {} }\n" }, { target: ["lira"] });
  assert.ok(blocking(early).length > 0);
});

test("the earlier Tagged shape, with an initialized field above the constructor, is refused with its reason", () => {
  const earlier = source.replace("  constructor(id: number, private tag", "  count: number = 1\n  constructor(id: number, private tag")
    .replace("    this.count = 1 + weight\n  }\n  count: number\n", "    this.count = this.count + weight\n  }\n");
  assert.ok(earlier.includes("count: number = 1\n  constructor(") && !earlier.includes("  count: number\n"), earlier);
  const r = convert({ from: "ts", source: earlier }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.files.map(f => f.target).sort(), ["ir", "ts"]);
  const refused = blocking(r).filter(i => i.keyword === "ts.syntax.Constructor");
  assert.deepEqual(refused.map(i => [i.target, i.path]).sort(), [["lira", "/body/1/members/1"], ["py", "/body/1/members/1"]]);
  assert.equal(r.ir.body[1].members[1].text, "constructor(id: number, private tag: string, protected weight: number) {\n    super(id)\n    this.count = this.count + weight\n  }");
  for (const i of refused) assert.match(i.message, /LIRA-116/);
  // Base's own lowering is exact and stays modeled.
  assert.deepEqual(r.ir.body[0].members.map(m => m.kind), ["property", "constructor", "method"]);
});
