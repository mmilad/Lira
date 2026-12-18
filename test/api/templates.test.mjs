// LIRA-83, D074: template literals and text joined to numbers or booleans.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;

test("TypeScript templates reach Lira and Python and read back as the same IR", () => {
  const source = [
    "function full(first: string, last: string): string { return `${first} ${last}` }",
    "function count(n: number): string { return n + \" files\" }",
    "function tick(): string { return `a\\`b\\${c}\\\\d\\r` }",
    "function none(): string { return `` }",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(r.issues.filter(i => i.blocking), []);
  assert.deepEqual(r.ir.body[0].body[0].value, { kind: "template", parts: [
    { kind: "ref", name: "first" }, { kind: "literal", type: "string", value: " " }, { kind: "ref", name: "last" }] });
  assert.deepEqual(r.ir.body[2].body[0].value.parts, [{ kind: "literal", type: "string", value: "a`b${c}\\d\r" }]);
  assert.deepEqual(r.ir.body[3].body[0].value.parts, []);
  assert.match(code(r, "lira"), /return template\(first, " ", last\)/);
  assert.match(code(r, "py"), /return \(_lira_str\(n\) \+ " files"\)/);
  assert.match(code(r, "py"), /return \(first \+ " " \+ last\)/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(again.issues.filter(i => i.blocking), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
});

test("tagged templates and parts of other types stay TypeScript-only", () => {
  for (const body of ["return tag`x${n}`", "return `${xs}`", "return `${maybe}`"]) {
    const source = `declare function tag(s: TemplateStringsArray, ...v: unknown[]): string\nfunction f(n: number, xs: number[], maybe: string | null): string { ${body} }\n`;
    const r = convert({ from: "ts", source }, { target: ["ts", "py"] });
    assert.deepEqual(r.files.map(f => f.target), ["ts"], body);
  }
});

test("facts see template parts and type the result as string", () => {
  const r = convert({ from: "ts", source: "function f(n: number): string { return `n=${n}` }\n" }, { target: ["facts"] });
  const facts = JSON.parse(code(r, "facts"));
  assert.ok(facts.operations.some(o => o.action === "read" && o.name === "n"));
  assert.equal(facts.types["/body/0/body/0/value"], "string");
  assert.equal(facts.types["/body/0/body/0/value/parts/1"], "number");
});

test("the Python number-to-text helper matches String(v) on edge and random doubles", async () => {
  const { execFileSync } = await import("node:child_process");
  const r = fromLira({ from: "lira", source: "module m\ndefine function f(n: number) -> string\n  return n + \"\"\n" }, { target: "py" });
  const helper = "import builtins as _lira_builtins\n" + /def _lira_str[\s\S]*?\n    return _lira_builtins\.str\(v\)\n/.exec(code(r, "py"))[0];
  const values = [0, -0, 1, -1, 0.1, 1 / 3, 2 ** 53, 2 ** 53 + 2, 1e21, 1e21 - 65536, 123456789012345680000, 1e-6, 1e-7, 1.5e-7,
    5e-324, Number.MAX_VALUE, Number.MIN_VALUE, Infinity, -Infinity, NaN, 100, 1e20, 0.000001234, 4.35, 0.1 + 0.2];
  let seed = 42;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const view = new DataView(new ArrayBuffer(8));
  for (let i = 0; i < 2000; i++) {
    view.setUint32(0, Math.floor(random() * 2 ** 32)); view.setUint32(4, Math.floor(random() * 2 ** 32));
    values.push(view.getFloat64(0));
  }
  for (let i = 0; i < 500; i++) values.push(Math.round(random() * 1e6) / 10 ** Math.floor(random() * 12));
  const hex = values.map(v => { view.setFloat64(0, v); return [0, 4].map(o => view.getUint32(o).toString(16).padStart(8, "0")).join(""); });
  const script = helper + "import struct, sys\nfor h in sys.stdin.read().split():\n    print(_lira_str(struct.unpack('>d', bytes.fromhex(h))[0]))\n";
  const lines = execFileSync("python3", ["-I", "-X", "utf8", "-c", script], { input: hex.join("\n"), encoding: "utf8" }).replace(/\r\n/g, "\n").trimEnd().split("\n");
  assert.equal(lines.length, values.length);
  values.forEach((v, i) => assert.equal(lines[i], String(v), `value ${hex[i]}`));
});

// LIRA-83: abs, repr, len, isinstance, str, int and float are ordinary Lira
// names. A user function with one of them must not change how a template
// formats a number in Python.
test("user functions named like Python builtins do not change template text", async () => {
  const { execFileSync } = await import("node:child_process");
  const { default: ts } = await import("typescript");
  const shadows = {
    abs: "define function abs(x: number) -> number\n  return 7",
    repr: "define function repr(x: number) -> string\n  return \"9\"",
    len: "define function len(x: string) -> number\n  return 0",
    isinstance: "define function isinstance(a: number, b: number) -> boolean\n  return false",
    str: "define function str(x: number) -> string\n  return \"s\"",
    int: "define function int(x: string) -> number\n  return 0",
    float: "define function float(x: string) -> number\n  return 2",
  };
  for (const [name, shadow] of Object.entries(shadows)) {
    const source = ["module m", shadow,
      "define function show(n: number) -> string\n  return template(\"n=\", n, \"!\")",
      "define export function main()\n  call print(show(2))\n  call print(show(-0.5))\n  call print(show(0))",
    ].join("\n") + "\n";
    const r = fromLira({ from: "lira", source }, { target: ["ts", "py"], entry: true });
    assert.deepEqual(r.issues.filter(i => i.blocking), [], name);
    assert.match(code(r, "py"), new RegExp(`\ndef ${name}\\(`), name);
    // Python's text stdout writes CRLF on Windows (LIRA-72).
    const run = (bin, args) => execFileSync(bin, args, { encoding: "utf8" }).replace(/\r\n/g, "\n");
    const js = ts.transpile(code(r, "ts"), { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext });
    assert.equal(run(process.execPath, ["--input-type=module", "-e", js]), "n=2!\nn=-0.5!\nn=0!\n", name + " ts");
    assert.equal(run("python3", ["-I", "-B", "-X", "utf8", "-c", code(r, "py")]), "n=2!\nn=-0.5!\nn=0!\n", name + " py");
  }
});
