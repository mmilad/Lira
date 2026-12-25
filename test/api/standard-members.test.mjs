// LIRA-86 part 2 (D081): standard members of strings, lists and numbers, and
// Math and Number functions. Behavior is compared in both runtimes by the
// soundness corpus (test/soundness/accept/standard-*.lira).
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import ts from "typescript";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer snippets with standard members reach Lira and Python and round-trip", () => {
  const source = [
    "const isEmpty = (items: string[]) => items.length === 0",
    "const validateEmail = (email: string) => email.includes(\"@\") ? \"ok\" : \"Invalid email\"",
    "const trim = (s: string) => s.trim()",
    "const splitLines = (s: string) => s.split(\"\\n\")",
    "const suffix = (s: string) => s.slice(-4)",
    "const toUpper = (s: string) => s.toUpperCase()",
    "const renderList = (names: string[]) => names.join(\", \")",
    "const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))",
    "function pages(total: number, size: number) { return Math.ceil(total / size) }",
    "const checkPort = (p: number) => Number.isInteger(p) && p > 0 && p <= 65535",
    "function price(n: number) { return n.toFixed(2) + \" €\" }",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(blocking(r), []);
  const py = code(r, "py");
  for (const call of ["_lira_len(items)", "_lira_str_includes(email, \"@\")", "_lira_trim(s)", "_lira_split(s, \"\\n\")",
    "_lira_str_slice(s, -4.0)", "_lira_upper(s)", "_lira_join(names, \", \")", "_lira_min(max, _lira_max(min, x))",
    "_lira_ceil(_lira_div(total, size))", "_lira_is_integer(p)", "_lira_to_fixed(n, 2.0)"]) {
    assert.ok(py.includes(call), `Python output should contain ${call}`);
  }
  assert.match(code(r, "lira"), /call Math\.min\(max, call Math\.max\(min, x\)\)/);
  assert.match(code(r, "lira"), /items\.length == 0/);
  const again = fromLira({ from: "lira", source: code(r, "lira") }, { target: "ts" });
  assert.deepEqual(blocking(again), []);
  assert.deepEqual(convert({ from: "ts", source: code(again, "ts") }, { target: "ir" }).ir.body, r.ir.body);
  // The checked signed-literal bridge keeps an ordinary negative literal,
  // not a parenthesized operand. Verify the actual suffix behavior as well
  // as the precise emitted helper and native IR roundtrip.
  assert.deepEqual(r.ir.body.find(n=>n.name==="suffix").init.expression.args[0],
    {kind:"ts.signed_number_literal",operator:"-",operand:{text:"4"},text:"-4"});
  const inputs=["abcdef","a",""];
  const js=ts.transpileModule(code(again,"ts"),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const observed=new Function(js+"\nreturn "+JSON.stringify(inputs)+".map(suffix);")();
  const actualPy=spawnSync("python3",["-I","-B","-c",py+"\nimport json\nprint(json.dumps([suffix(s) for s in "+JSON.stringify(inputs)+"]))"],{encoding:"utf8",timeout:10000});
  assert.equal(actualPy.status,0,actualPy.stderr);
  assert.deepEqual(observed,["cdef","a",""]);
  assert.deepEqual(JSON.parse(actualPy.stdout),observed);
});

test("standard members check their receiver, arguments and element types", () => {
  const codes = (params, body) => blocking(fromLira({ from: "lira", source: `module m\ndefine function f(${params}) -> number\n  ${body}\n  return 1\n` }, { target: ["ts", "py"] }))
    .map(i => i.code);
  assert.deepEqual(codes("s: string", "define constant a = call s.trim(1)"), ["argument-count-mismatch"]);
  assert.deepEqual(codes("s: string", "define constant a = call s.split(1)"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("s: string", "define constant a = call s.slice()"), ["argument-count-mismatch"]);
  assert.deepEqual(codes("s: string?", "define constant a = call s.trim()"), ["nullable-access"]);
  assert.deepEqual(codes("s: string?", "define constant a = s.length"), ["nullable-access"]);
  assert.deepEqual(codes("xs: list[number]", "define constant a = call xs.join(\",\")"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("xs: list[number]", "define constant a = call xs.includes(\"1\")"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("xs: list[list[number]]", "define constant a = call xs.includes(list(1))"), ["comparison-type-mismatch"]);
  assert.deepEqual(codes("xs: list[number]", "set xs.length = 0"), ["immutable-binding"]);
  // join formats and includes compares elements, so their type must be known.
  assert.ok(codes("x: number", "define constant xs = list()\n  define constant a = call xs.join(\",\")").includes("unknown-element-type"));
  assert.ok(codes("x: number", "define constant xs = list()\n  define constant a = call xs.includes(x)").includes("unknown-element-type"));
  assert.deepEqual(codes("s: string", "define constant a = call s.length.toFixed(1)"), ["unsupported-member-value"]);
  assert.deepEqual(codes("x: number", "define constant a = call Math.max(x, \"1\")"), ["argument-type-mismatch"]);
  assert.deepEqual(codes("x: number", "define constant a = call Math.pow(x, 2)"), ["unresolved-member"]);
  assert.deepEqual(codes("x: number", "define constant a = call Number.isInteger()"), ["argument-count-mismatch"]);
  assert.deepEqual(codes("x: number", "define constant a: string = call Math.round(x)"), ["assignment-type-mismatch"]);
  // An undeclared receiver is reported once, not again for the member path.
  assert.deepEqual(codes("x: number", "define constant a = call words.split(\",\")"), ["unresolved-name"]);
  assert.deepEqual(codes("x: number", "define constant a = call words.map(lambda(w: number) -> number: w)"), ["unresolved-name"]);
  // Members outside the portable set stay refused with their name.
  const refused = blocking(fromLira({ from: "lira", source: "module m\ndefine function f(s: string) -> string\n  return call s.padStart(3, \"0\")\n" }, { target: ["ts"] }));
  assert.deepEqual(refused.map(i => i.code), ["unresolved-member"]);
  assert.match(refused[0].message, /string has no portable member padStart/);
});

test("a declared Math or Number is the program's own, not the standard one", () => {
  const source = "module m\ndefine class Math\n  define static method max(a: number) -> string\n    return \"own\"\ndefine function f() -> string\n  return call Math.max(1)\n";
  const r = fromLira({ from: "lira", source }, { target: ["ts", "py"] });
  assert.deepEqual(blocking(r), []);
  assert.match(code(r, "py"), /return Math\.max\(1\.0\)/);
});

test("the Python helpers measure, search and cut strings in UTF-16 code units", async () => {
  const { execFileSync } = await import("node:child_process");
  const r = fromLira({ from: "lira", source: "module m\ndefine function f(s: string) -> boolean\n  define constant a = call s.slice(1)\n  define constant b = call s.split(\"x\")\n  return call s.includes(\"x\")\n" }, { target: "py" });
  const helpers = code(r, "py").replace(/\ndef f[\s\S]*$/, "\n");
  const script = helpers + [
    // A lone high surrogate is a prefix of an emoji in UTF-16, and an odd
    // byte offset must never count as a match.
    "print(_lira_str_includes('\\U0001F600', '\\ud83d'), _lira_str_includes('\\u0100\\u0100', '\\u0001'))",
    "print(len(_lira_split('\\u0100\\u0100', '\\u0001')), _lira_str_slice('a\\U0001F600', 2) == '\\ude00')",
  ].join("\n") + "\n";
  assert.equal(execFileSync("python3", ["-I", "-c", script], { encoding: "utf8" }).replace(/\r\n/g, "\n"), "True False\n1 True\n");
});

test("a standard call used as a statement still goes through its Python helper", async () => {
  // Regression: call statements are checked as a copy of the node, so the
  // helper was lost and Python ran xs.map(...) and Math.max(...) directly.
  const { execFileSync } = await import("node:child_process");
  const source = "module m\ndefine function f(xs: list[number]) -> number\n  call xs.map(lambda(x) -> inferred: x)\n  call Math.max(1, 2)\n  call xs.slice(0)\n  return xs.length\ndefine export function main()\n  call print(call f(list(1, 2)))\n";
  const r = fromLira({ from: "lira", source }, { target: "py", entry: true });
  assert.deepEqual(blocking(r), []);
  const py = code(r, "py");
  assert.match(py, /\n    _lira_map\(xs, \(lambda x: x\)\)\n    _lira_max\(1\.0, 2\.0\)\n    _lira_list_slice\(xs, 0\.0\)\n/);
  assert.equal(execFileSync("python3", ["-I", "-c", py], { encoding: "utf8" }).replace(/\r\n/g, "\n"), "2\n");
});
