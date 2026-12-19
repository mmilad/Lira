// LIRA-26 (D085): constructor parameter properties become a property, a
// plain parameter and an assignment after super(...).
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
  count: number = 1
  constructor(id: number, private tag: string, protected weight: number) {
    super(id)
    this.count = this.count + weight
  }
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
