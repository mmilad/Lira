// LIRA-80, D069: a list or string position is a non-negative integer.
// Python output never counts a negative position from the end.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { convert } from "@mmilad/lira";

const python = source => {
  const r = convert({ from: "lira", source }, { target: "py", entry: true });
  assert.deepEqual(r.issues, []);
  return spawnSync("python3", ["-I", "-B", "-X", "utf8", "-c", r.files[0].code], { encoding: "utf8", timeout: 10000 });
};

for (const [what, statement] of [["read", "call print(xs[i])"], ["write", "set xs[i] = 9"]]) {
  test(`a computed negative position fails on ${what} instead of wrapping`, () => {
    const run = python(`module idx\ndefine export function main()\n  define constant xs: list[number] = list(1, 2, 3)\n  define constant i: number = 0 - 1\n  ${statement}\n  call print(xs[2])\n`);
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /IndexError: index -1\.0 is not a non-negative integer/);
    assert.doesNotMatch(run.stdout, /9/);
  });
}

test("a computed fractional position fails in Python", () => {
  const run = python("module idx\ndefine export function main()\n  define constant xs: list[number] = list(1, 2, 3)\n  define constant i: number = 3 / 2\n  call print(xs[i])\n");
  assert.match(run.stderr, /IndexError: index 1\.5/);
});

test("number map keys are values, not positions", () => {
  const r = convert({ from: "lira", source: "module k\ndefine function f(m: map[number, string], k: number) -> string\n  return m[k]\n" }, { target: "py" });
  assert.match(r.files[0].code, /return m\[k\]/);
  assert.doesNotMatch(r.files[0].code, /_lira_index/);
});
