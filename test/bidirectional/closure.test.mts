// LIRA-51: the TypeScript frontend must read everything the TypeScript
// backend emits for authored Lira, and the Lira printed from it must parse to
// the same IR. Agreement alone is not enough, so the new forms also have
// first-parse assertions and negative controls.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { convert, parse } from "@mmilad/lira/typescript";
import type { IR } from "@mmilad/lira/typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const sources: string[] = [];
for (const dir of ["lira_scripts/shared", "soundness/accept"]) {
  for (const file of readdirSync(path.join(root, dir), { recursive: true })) {
    if (String(file).endsWith(".lira")) sources.push(path.join(dir, String(file)).replaceAll("\\", "/"));
  }
}
const withoutIds = (value: unknown) => JSON.parse(JSON.stringify(value, (k, v) => k === "id" ? undefined : v));
const body = (ir: IR | null) => {
  assert.ok(ir);
  return ir.body as Record<string, unknown>[];
};

for (const file of sources.sort()) {
  test(`Lira -> TypeScript -> Lira keeps the IR of ${file}`, () => {
    const lira = parse({ from: "lira", source: readFileSync(path.join(root, file), "utf8") });
    assert.ok(lira.ok, JSON.stringify(lira.issues));
    assert.ok(lira.ir);
    assert.ok(lira.source);
    const ts = convert({ from: "lira", source: lira.source }, { target: "ts" });
    assert.ok(ts.files[0].code);
    const back = convert({ from: "ts", source: ts.files[0].code }, { target: "lira" });
    assert.ok(back.ok, JSON.stringify(back.issues.filter(i => i.blocking)));
    assert.ok(back.files[0].code);
    const again = parse({ from: "lira", source: back.files[0].code });
    assert.ok(again.ir);
    assert.deepEqual(withoutIds(again.ir.body), withoutIds(lira.ir.body));
    // The same program reaches Python through TypeScript with identical code.
    const direct = convert({ from: "lira", source: lira.source }, { target: "py" });
    const viaTs = convert({ from: "ts", source: ts.files[0].code }, { target: "py" });
    assert.ok(viaTs.files[0]?.code && direct.files[0]?.code);
    assert.equal(viaTs.files[0].code.replace(/^# module \w+/, ""), direct.files[0].code.replace(/^# module \w+/, ""),
      JSON.stringify(viaTs.issues.filter(i => i.blocking)));
  });
}

test("first parse of the backend vocabulary", () => {
  const source = `import { Note, Store as S } from "./models";
import * as util from "pkg";
export abstract class Base implements S {
  abstract area(): number;
}
export class Box extends Base {
  private items: Note[] = [];
  private index: Record<string, Note> = {};
  private secret: unknown;
  public area(): number {
    return 1;
  }
  public async load(id: string): Promise<Note | null> {
    for (const item of this.items) {
      console.log(id);
    }
    this.items.push(this.items[0]);
    throw new Error("missing");
  }
}
export { Box as Crate };`;
  const { ir, issues } = parse({ from: "ts", source });
  assert.deepEqual(issues.filter(i => i.blocking), []);
  const nodes = body(ir) as {
    items?: unknown; style?: unknown; alias?: unknown; source?: unknown;
    modifiers?: unknown; implements?: unknown; members?: Record<string, unknown>[];
    extends?: unknown;
  }[];
  const [imp, ns, base, box, exp] = nodes;
  assert.deepEqual(imp.items, [{ name: "Note", alias: null }, { name: "Store", alias: "S" }]);
  assert.deepEqual([ns.style, ns.alias, ns.source], ["namespace", "util", "pkg"]);
  assert.ok(base.members && box.members);
  assert.deepEqual([base.modifiers, base.implements, base.members[0].body, base.members[0].modifiers],
    [{ export: true, abstract: true }, ["S"], null, { abstract: true }]);
  assert.equal(box.extends, "Base");
  const [items, index, secret, , load] = box.members as {
    type?: unknown; init?: unknown; returns?: unknown; body?: Record<string, unknown>[];
  }[];
  assert.deepEqual(items.type, { kind: "list", element: "Note" });
  assert.deepEqual([index.type, index.init], [{ kind: "map", key: "string", value: "Note" }, { kind: "map", entries: [] }]);
  assert.equal("type" in secret, false);
  assert.deepEqual(load.returns, { kind: "nullable", inner: "Note" });
  assert.ok(load.body);
  const [loop, push, thrown] = load.body as {
    op?: unknown; name?: unknown; body?: { callee?: unknown }[]; callee?: unknown; args?: { parts?: unknown }[];
  }[];
  assert.ok(loop.body && push.args);
  assert.deepEqual([loop.op, loop.name, loop.body[0].callee], ["for", "item", { kind: "ref", name: "print" }]);
  assert.deepEqual([push.callee, push.args[0].parts], [{ kind: "ref", name: "append" }, ["this", "items"]]);
  assert.deepEqual(thrown, { op: "throw", value: { kind: "literal", type: "string", value: "missing" } });
  assert.deepEqual(exp.items, [{ name: "Box", alias: "Crate" }]);
});

test("look-alikes of the backend vocabulary stay ordinary or stay opaque", () => {
  const shadow = parse({ from: "ts", source: `class Log { log(x: number): void {} }
function f(console: Log): void { console.log(1) }` });
  assert.ok(shadow.ir);
  assert.deepEqual((shadow.ir.body as { body: { callee: unknown }[] }[])[1].body[0].callee, { kind: "member", parts: ["console", "log"] });
  const stack = parse({ from: "ts", source: `class Stack { push(x: number): void {} }
function f(s: Stack): void { s.push(1) }` });
  assert.ok(stack.ir);
  assert.deepEqual((stack.ir.body as { body: { callee: unknown }[] }[])[1].body[0].callee, { kind: "member", parts: ["s", "push"] });
  // D059: what the reader cannot model is kept as opaque TypeScript text at
  // the smallest enclosing node. It is never mistaken for a Lira word.
  const opaque: Record<string, [string, string]> = {
    "const console = { log(x: string) {} };": ["ObjectLiteralExpression", "/body/0/init"],
    "class Log { log(x: number) {} }\nfunction f(console: Log, q: Log) { console.log(1); q.push; }":
      ["ExpressionStatement", "/body/1/body/1"],
    'import d from "x";': ["ImportDeclaration", "/body/0"],
    // LIRA-102 models import type { T }, LIRA-106 import type T from "x";
    // a default import next to named bindings stays opaque.
    'import d, { e } from "x";': ["ImportDeclaration", "/body/0"],
    // LIRA-103 models export { a } from "x", LIRA-104 export * from "x",
    // LIRA-105 export * as ns from "x"; string and default namespace names stay opaque.
    'export * as "n s" from "x";': ["ExportDeclaration", "/body/0"],
    'export type * as default from "x";': ["ExportDeclaration", "/body/0"],
    "function f(xs: number[]): void { for (let x of xs) {} }": ["ForOfStatement", "/body/0/body/0"],
    // LIRA-84: plain fields are records now; quoted keys stay opaque.
    'function f(): void { const m = { "a": 1 } }': ["ObjectLiteralExpression", "/body/0/body/0/init"],
    "class C { x: unknown = 1 }": ["PropertyDeclaration", "/body/0/members/0"],
    "async function f(): Note { return null }": ["FunctionDeclaration", "/body/0"],
  };
  for (const [source, [syntax, path]] of Object.entries(opaque)) {
    const result = convert({ from: "ts", source }, { target: ["ts", "lira"] });
    const lira = result.issues.filter(i => i.blocking && i.target === "lira");
    assert.ok(lira.some(i => i.keyword === "ts.syntax." + syntax && i.path === path), source);
    assert.ok(lira.every(i => i.message.length > 10), source);
    const ts = result.files.find(f => f.target === "ts");
    assert.ok(ts?.code, source);
    const parsed = parse({ from: "ts", source });
    const node = path.split("/").slice(1).reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], parsed.ir) as { syntax: string; text: string };
    assert.equal(node.syntax, syntax);
    assert.ok(source.includes(node.text) && ts.code.includes(node.text), source);
  }
  const source="function f(x: number): number { return x % 2 }",path="/body/0/body/0/value";
  const remainder=convert({from:"ts",source},{target:["ts","py","lira"]});
  assert.deepEqual(remainder.files.map(f=>f.target),["ts"]);
  for(const target of ["py","lira"])assert.ok(remainder.issues.some(i=>i.target===target&&i.blocking&&i.keyword==="ts.binary_operator"&&i.path===path&&i.message.length>10));
  assert.ok(remainder.ir);
  assert.deepEqual((remainder.ir.body as { body: { value: unknown }[] }[])[0].body[0].value,{kind:"ts.binary_operator",operator:"%",left:{kind:"ref",name:"x"},right:{kind:"literal",type:"number",value:2},text:"x % 2"});
  const span=remainder.spans[path];assert.equal(source.slice(span.start,span.end),"x % 2");assert.ok(remainder.files[0].code?.includes("x % 2"));assert.ok(remainder.links.some(l=>l.at===path+"/left"&&l.binding==="/body/0/params/0"));
  const inter = convert({from:"ts",source:"function f(x: string & number): void {}"},{target:["ts","py","lira"]});
  assert.deepEqual(inter.files.map(f=>f.target),["ts"]);
  for(const target of ["py","lira"]) assert.ok(inter.issues.some(i=>i.target===target&&i.keyword==="ts.type.intersection"&&i.path==="/body/0/params/0/type"));
  const loose = convert({ from: "ts", source: "function f(x: number): boolean { return x == 1 }" }, { target: "py" });
  const looseIssue = loose.issues.find(i => i.keyword);
  assert.ok(looseIssue);
  assert.match(looseIssue.message, /coerces/);
});
