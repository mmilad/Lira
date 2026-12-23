// LIRA-26 introduced parameter properties with an explicit lowering (D085).
// LIRA-116 (D114) replaced it: natively a constructor with parameter
// properties kept its exact text. D115 models the supported native form as
// ts.parameter_property parameters of the constructor, printed back in the
// constructor signature; Lira and Python refuse them (ts.param.property)
// with a reason. The portable path is the explicit form written in the
// source (the form the lowering produced): fields, plain parameters and
// writes after super(...), which Lira and Python run with TypeScript's order.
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
const run = (dir, name, js) => {
  writeFileSync(path.join(dir, name), js);
  return spawnSync(process.execPath, [path.join(dir, name)], { encoding: "utf8" }).stdout;
};
const transpile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

const main = `export function main(): void {
  const t = new Tagged(7, "box", 2)
  console.log(t.label())
  console.log(t.describe())
}
`;
// The authored parameter-property source (native).
const native = `class Base {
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
` + main;
// The same classes written in the explicit form (portable).
const explicit = `class Base {
  public readonly id: number
  constructor(id: number) {
    this.id = id
  }
  describe(): string { return "base " + this.id }
}
class Tagged extends Base {
  count: number = 1
  private tag: string
  protected weight: number
  constructor(id: number, tag: string, weight: number) {
    super(id)
    this.tag = tag
    this.weight = weight
    this.count = this.count + weight
  }
  label(): string { return this.tag + "#" + this.id + " x" + this.count }
}
` + main;

test("native: parameter-property constructors are modeled as written; Lira and Python refuse them with the reason", () => {
  const r = convert({ from: "ts", source: native }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.files.map(f => f.target).sort(), ["ir", "ts"]);
  // No field is synthesized: the members are the authored ones.
  assert.deepEqual(r.ir.body[0].members.map(m => m.op === "opaque" ? m.syntax : m.kind), ["constructor", "method"]);
  assert.deepEqual(r.ir.body[1].members.map(m => m.op === "opaque" ? m.syntax : m.kind), ["property", "constructor", "method"]);
  assert.deepEqual(r.ir.body[0].members[0].params, [{ kind: "ts.parameter_property", name: "id", type: "number", modifiers: ["public", "readonly"] }]);
  const tagged = r.ir.body[1].members[1];
  assert.deepEqual(tagged.params, [{ name: "id", type: "number" },
    { kind: "ts.parameter_property", name: "tag", type: "string", modifiers: ["private"] },
    { kind: "ts.parameter_property", name: "weight", type: "number", modifiers: ["protected"] }]);
  // The body is the authored one: super(id), then the authored write; no write of tag or weight.
  assert.deepEqual(tagged.body.map(s => s.op), ["super", "set"]);
  assert.deepEqual(tagged.body[1].target, { kind: "member", parts: ["this", "count"] });
  const refused = blocking(r).filter(i => i.keyword === "ts.param.property");
  assert.deepEqual(refused.map(i => [i.target, i.path]).sort(),
    [["lira", "/body/0/members/0/params/0"], ["lira", "/body/1/members/1/params/1"], ["lira", "/body/1/members/1/params/2"],
      ["py", "/body/0/members/0/params/0"], ["py", "/body/1/members/1/params/1"], ["py", "/body/1/members/1/params/2"]]);
  for (const i of refused) assert.match(i.message, /D115/);
  assert.deepEqual(blocking(r).filter(i => i.keyword === "ts.syntax.Constructor"), []);
  // The TypeScript output keeps the parameter properties as written.
  assert.ok(code(r, "ts").includes("constructor(id: number, private tag: string, protected weight: number) {"), code(r, "ts"));
  const dir = mkdtempSync(path.join(tmpdir(), "lira-params-"));
  try {
    const before = run(dir, "a.js", transpile(native + "main();\n"));
    assert.equal(before, "box#7 x3\nbase 7\n");
    assert.equal(run(dir, "b.js", transpile(code(r, "ts") + "\nmain();\n")), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("portable: the explicit form reaches Lira and Python with TypeScript's initialization order", () => {
  const r = convert({ from: "ts", source: explicit }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(blocking(r), []);
  const lira = code(r, "lira");
  assert.match(lira, /define public readonly property id: number\n  define constructor\(id: number\)\n    set this\.id = id\n/);
  assert.match(lira, /define constructor\(id: number, tag: string, weight: number\)\n    call super\(id\)\n    set this\.tag = tag\n    set this\.weight = weight\n    set this\.count = /);
  assert.match(lira, /define private property tag: string\n  define protected property weight: number\n/);
  // The TypeScript output reads back to the same IR.
  assert.deepEqual(convert({ from: "ts", source: code(r, "ts") }, { target: "ir" }).ir.body, r.ir.body);
  // Run the explicit TypeScript and the Python output.
  const dir = mkdtempSync(path.join(tmpdir(), "lira-params-"));
  try {
    const node = run(dir, "main.js", transpile(explicit + "main();\n"));
    const py = fromLira({ from: "lira", source: lira }, { target: "py", entry: true });
    assert.deepEqual(blocking(py), []);
    writeFileSync(path.join(dir, "main.py"), code(py, "py"));
    const python = spawnSync("python3", ["-I", "-B", path.join(dir, "main.py")], { encoding: "utf8" });
    assert.equal(node, "box#7 x3\nbase 7\n");
    assert.equal(python.stdout.replace(/\r\n/g, "\n"), node);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Lira refuses every parameter property: modeled forms by ts.param.property, the rest as kept text", () => {
  // D115: plain, optional and defaulted parameter properties are modeled; Lira refuses each one.
  for (const [ctor, extra] of [["constructor(private x: number) {}", []], ["constructor(private x?: number) {}", ["ts.param.optional"]],
    ["constructor(private x: number = 1) {}", ["ts.param.default"]]]) {
    const r = convert({ from: "ts", source: `class A { ${ctor} }\n` }, { target: ["lira"] });
    assert.equal(r.ir.body[0].members[0].kind, "constructor", ctor);
    assert.deepEqual(blocking(r).map(i => i.keyword), ["ts.param.property", ...extra], ctor);
    assert.ok(blocking(r).every(i => i.path === "/body/0/members/0/params/0"), ctor);
  }
  // A destructured parameter property has no modeled form: the whole constructor keeps its text.
  const destructured = convert({ from: "ts", source: "class A { constructor(private { a }: { a: number }) {} }\n" }, { target: ["lira"] });
  assert.deepEqual(blocking(destructured).map(i => [i.keyword, i.path]), [["ts.syntax.Constructor", "/body/0/members/0"]]);
  // A field initializer may not read a parameter property: it runs first.
  const early = convert({ from: "ts", source: "class A { y: number = this.x + 1; constructor(private x: number) {} }\n" }, { target: ["lira"] });
  assert.ok(blocking(early).length > 0);
});
