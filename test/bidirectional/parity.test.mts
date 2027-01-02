import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { emit, importDSL } from "../../tools/bidirectional/index.mts";

// Only execute the fixed source and harnesses in this file. Never pass external
// text to these helpers. JSON preserves the observable values across processes.
function execute(bin: string, args: string[]) {
  const run = spawnSync(bin, args, { encoding: "utf8", timeout: 10000 });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout) as unknown;
}

function observe(source: string, js: string, python: string) {
  const unit = importDSL(source) as { errors: unknown[]; ir: unknown };
  assert.deepEqual(unit.errors, []);
  const outputs = ["ts", "py"].map(target => {
    const result = emit(unit.ir, target) as { errors: unknown[]; code: string };
    assert.deepEqual(result.errors, []);
    return result.code;
  });
  const code = ts.transpile(outputs[0], { target: ts.ScriptTarget.ES2022 });
  return {
    ts: execute(process.execPath, ["-e", code + "\n" + js]),
    py: execute("python3", ["-I", "-B", "-c", outputs[1] + "\nimport json\n" + python]),
  };
}

function parity(result: { ts: unknown; py: unknown }, expected: unknown) {
  assert.deepEqual(result.ts, expected);
  assert.deepEqual(result.py, expected);
}

test("instance collections are fresh, including defaults before constructor statements", () => {
  const source = `module inventory
define class Basket
  define public property items: list[number] = list()
  define public property counts: map[string, number] = map()
  define public property label
  define constructor(x: number)
    call append(this.items, x)
    set this.counts["first"] = x
define class Store
  define public property items: list[number] = list()
  define public static property revision = 2`;
  const result = observe(source, `
    const a = new Basket(3), b = new Basket(7);
    a.items.push(9);
    a.label = "mine";
    const store = new Store();
    store.items.push(1);
    console.log(JSON.stringify([a.items, b.items, a.counts, b.counts, b.label === undefined, new Store().items, Store.revision]));
  `, `
a, b = Basket(3), Basket(7)
a.items.append(9)
a.label = "mine"
store = Store()
store.items.append(1)
print(json.dumps([a.items, b.items, a.counts, b.counts, not hasattr(b, "label"), Store().items, Store.revision]))
`);
  parity(result, [[3, 9], [7], { first: 3 }, { first: 7 }, true, [], 2]);
});

test("numeric operations, text, equality, list mutation and thrown messages", () => {
  const source = `module values
define function scale(x: number) -> number
  return (x - 3) * 2 / 4
define function greet(name: string) -> string
  if name == ""
    throw "empty"
  return "Hello, " + name
define function update(xs: list[number]) -> number
  set xs[0] = xs[0] + 1
  call append(xs, 8)
  return xs[0]`;
  const result = observe(source, `
    let message;
    try { greet(""); } catch (e) { message = e.message; }
    const xs = [4];
    console.log(JSON.stringify([scale(-2), greet("Zoë"), message, update(xs), xs]));
  `, `
try:
    greet("")
except Exception as error:
    message = str(error)
xs = [4]
print(json.dumps([scale(-2), greet("Zoë"), message, update(xs), xs]))
`);
  parity(result, [-2.5, "Hello, Zoë", "empty", 5, [5, 8]]);
});

test("document numeric boundaries and reject collection equality and truthiness", () => {
  const source = `module limits
define function divide(x: number) -> number
  return 1 / x
define function large() -> number
  return 9007199254740991 + 2`;
  const result = observe(source, `
    console.log(JSON.stringify([String(divide(0)), String(large())]));
  `, `
try:
    division = str(divide(0))
except ZeroDivisionError:
    division = "ZeroDivisionError"
print(json.dumps([division, str(large())]))
`);
  assert.deepEqual(result.ts, ["Infinity", "9007199254740992"]);
  // D064, D066: division by zero is IEEE Infinity in both and numbers are
  // floats in both, so 2^53 + 1 rounds alike (Python's str spells them
  // inf and 9007199254740992.0; print formats them as TypeScript does).
  assert.deepEqual(result.py, ["inf", "9007199254740992.0"]);
  // These used to generate code whose behavior differed (D053). They are now rejected.
  const equal = importDSL(`module limits
define function equal(xs: list[number], ys: list[number]) -> boolean
  return xs == ys`) as { ir: unknown; errors: { code: string }[] };
  assert.equal(equal.ir, null);
  assert.equal(equal.errors[0].code, "comparison-type-mismatch");
  const truth = importDSL(`module limits
define function truth(xs: list[number]) -> boolean
  if xs
    return true
  return false`) as { ir: unknown; errors: { code: string }[] };
  assert.equal(truth.ir, null);
  assert.equal(truth.errors[0].code, "condition-type-mismatch");
  // NaN is falsy in TypeScript and truthy in Python (D064).
  for (const body of ["  if x\n    return true\n  return false", "  return not x", "  return x and true"]) {
    const nan = importDSL(`module limits\ndefine function f(x: number) -> boolean\n${body}`) as { errors: { code: string }[] };
    assert.equal(nan.errors[0].code, "condition-type-mismatch", body);
  }
  const remainder = importDSL("module limits\ndefine function remainder() -> number\n  return -5 % 3") as { ir: unknown; errors: { error: string }[] };
  assert.equal(remainder.ir, null);
  assert.match(remainder.errors[0].error, /%/);
});

test("an implicit derived constructor forwards arguments before field defaults (D057)", () => {
  const source = `module records
define class Base
  define public property x: number
  define constructor(x: number)
    set this.x = x
define class Child extends Base
  define public property items: list[number] = list()`;
  const result = observe(source, `
    const a = new Child(3), b = new Child(4);
    a.items.push(1);
    console.log(JSON.stringify([a.x, b.x, a.items.length, b.items.length]));
  `, `
a, b = Child(3), Child(4)
a.items.append(1)
print(json.dumps([a.x, b.x, len(a.items), len(b.items)]))
`);
  assert.deepEqual(result.ts, [3, 4, 1, 0]);
  assert.deepEqual(result.py, result.ts);
});

test("do not capture a constructor parameter in a Python field initializer", () => {
  const { ir, errors } = importDSL(`module records
define constant label = "global"
define class Box
  define property name = label
  define constructor(label: string)
    return`) as { ir: unknown; errors: unknown[] };
  assert.deepEqual(errors, []);
  assert.ok((emit(ir, "ts") as { code: string | null }).code);
  assert.match((emit(ir, "py") as { errors: { message: string }[] }).errors[0].message, /capture local label/);
});
