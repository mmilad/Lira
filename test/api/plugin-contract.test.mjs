import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parse, convert, compile } from "../../api/index.mjs";
import { convert as ts, parse as parseTs } from "../../api/typescript.mjs";
import { convert as py } from "../../api/python.mjs";
import { portableV1, preparePortableV1 } from "../../api/plugin.mjs";
import { keywordsOf } from "../../tools/keywords.mjs";

const source = "module math\ndefine export function twice(x: number) -> number\n  return x * 2";
const input = { from: "lira", source };
const jsonInput = (value) => ({ from: "json", source: JSON.stringify(value) });

test("portable v1 contract freezes the exact catalog and shape-derived feature paths", () => {
  assert.equal(createHash("sha256").update(JSON.stringify(portableV1)).digest("hex"), "33912070bf423c8390f5453123e878cde23ae937b4481a5c64fa1f65cea28f9a");
  const a = preparePortableV1(input, { documentVersion: 1, contractRevision: "lira.portable.v1.r1" });
  assert.equal(a.ok, true, JSON.stringify(a.issues));
  assert.deepEqual(a.snapshot.document, {version: 1, ir: parse(input).ir});
  assert.deepEqual(a.snapshot.features, keywordsOf(a.snapshot.document.ir));
  assert.equal(a.snapshot.provenance.text, source);
  assert.deepEqual(a.snapshot.provenance.spans, parse(input).spans);
  assert.throws(() => { a.snapshot.document.ir.body[0].params[0].type = "string"; }, TypeError);
  assert.throws(() => { portableV1.catalog.binary.operators.push("=="); }, TypeError);
  assert.deepEqual(preparePortableV1(input).snapshot.document, a.snapshot.document);
});

test("strict contract checks original JSON fields, variants and reader-derived IDs", () => {
  const valid = preparePortableV1(input).snapshot.document;
  for (const mutate of [
    d => d.extra = true,
    d => d.ir.extra = true,
    d => d.ir.module.sourceKind = "script",
    d => d.ir.module.extras = true,
    d => d.ir.body[0].typeParams = [],
    d => d.ir.body[0].modifiers.export = false,
    d => d.ir.body[0].modifiers.async = true,
    d => d.ir.body[0].params[0].rest = true,
    d => d.ir.body[0].params[0].type = {kind:"list",element:"number"},
    d => d.ir.body[0].returns = null,
    d => d.ir.body[0].body[0].value.op = "==",
    d => d.ir.body[0].body[0].value.left.ordinary = true,
    d => d.ir.body[0].body[0].value.right.value = "2",
    d => d.ir.body[0].body[0].value.right.extra = "field",
    d => d.ir.body[0].body[0].value.left.name = "missing",
  ]) {
    const d = structuredClone(valid); mutate(d);
    const result = preparePortableV1(jsonInput(d)); assert.equal(result.ok, false, JSON.stringify(d));
    assert.equal(result.snapshot, null);
  }
  const bare = structuredClone(valid.ir); delete bare.module.id; delete bare.body[0].id; delete bare.body[0].body[0].id;
  const rebuilt = preparePortableV1(jsonInput(bare));
  assert.equal(rebuilt.ok, true); assert.deepEqual(rebuilt.snapshot.document, valid);
  assert.equal(rebuilt.snapshot.provenance.input, "json");
  assert.deepEqual(rebuilt.snapshot.provenance.spans, {});
  assert.equal(preparePortableV1({from:"json",source:JSON.stringify(valid).replace('"value":2','"value":-0')}).ok, false);
});

test("contract admission refuses unsupported versions, syntax and untrusted record fields", () => {
  const valid = preparePortableV1(input).snapshot.document;
  for (const version of [0, 2, 3, 4, "1", null]) {
    assert.equal(preparePortableV1(jsonInput({...valid,version})).ok, false);
    assert.equal(preparePortableV1(input,{documentVersion:version}).ok, false);
  }
  assert.equal(preparePortableV1(input,{contractRevision:"unknown"}).ok,false);
  assert.equal(preparePortableV1({from:"ts",source:"const x=1"}).ok,false);
  const equality = {from:"lira",source:"module m\ndefine function same(x: number) -> boolean\n  return x == 1"};
  assert.equal(preparePortableV1(equality).ok,false);
  assert.equal(parse(equality).ok,true);
  let reads = 0;
  const accessor = {from:"lira",get source(){reads++;return source;}};
  assert.equal(preparePortableV1(accessor).ok,false);
  assert.equal(preparePortableV1(input,{get documentVersion(){reads++;return 1;}}).ok,false);
  assert.equal(reads,0);
  assert.equal(preparePortableV1(Object.create(input)).ok,false);
  assert.equal(preparePortableV1({...input,[Symbol("secret")]:true}).ok,false);
  assert.equal(preparePortableV1({...input,toJSON(){return input;}}).ok,false);
});

test("exact envelope opt-in preserves defaults and refuses loss instead of falling back", () => {
  const baseline = convert(input,{target:"json"});
  assert.equal(JSON.parse(baseline.files[0].code).version,1);
  assert.deepEqual(convert(input,{target:"json",documentVersion:1}),baseline);
  const v2 = convert(input,{target:"json",documentVersion:2});
  assert.equal(v2.ok,true);
  assert.deepEqual(JSON.parse(v2.files[0].code),{version:2,ir:baseline.ir});
  assert.deepEqual(parse({from:"json",source:v2.files[0].code}).ir,baseline.ir);
  assert.deepEqual(compile(baseline.ir,{target:"json",documentVersion:2}).files,v2.files);
  for (const documentVersion of [0,3,4,"1",null]) {
    const r = convert(input,{target:["json","ts"],documentVersion});
    assert.equal(r.ok,false);
    assert.deepEqual(r.files.map(x=>x.target),["ts"]);
    assert.equal(r.issues[0].target,"json");
  }
  assert.equal(convert(input,{target:"ts",documentVersion:1}).ok,false);
  const equality = {from:"lira",source:"module m\ndefine function same(x: number) -> boolean\n  return x == 1"};
  const eq = convert(equality,{target:"json"});
  assert.equal(JSON.parse(eq.files[0].code).version,2);
  assert.deepEqual(convert(equality,{target:"json",documentVersion:2}),eq);
  assert.equal(convert(equality,{target:"json",documentVersion:1}).ok,false);
  // Prior legacy v1 semantics for known same-type equality still decode.
  assert.equal(parse(jsonInput({version:1,ir:eq.ir})).ok,true);
  assert.equal(preparePortableV1(jsonInput({version:1,ir:eq.ir})).ok,false);
});

test("native profile v2 and strict trivia v3 remain distinct; Python stays v2", () => {
  const native={from:"ts",source:"function f(x: number){return x % 2;}"};
  const json=ts(native,{target:"json"});
  assert.equal(json.ok,true); assert.equal(JSON.parse(json.files[0].code).version,2);
  assert.deepEqual(ts(native,{target:"json",documentVersion:2}),json);
  assert.equal(ts(native,{target:"json",documentVersion:1}).ok,false);
  assert.equal(preparePortableV1({from:"json",source:json.files[0].code}).ok,false);
  const strict={...native,source:"/** docs */\n"+native.source,sourceTrivia:"preserve"};
  const v3=ts(strict,{target:"json",documentVersion:3});
  assert.equal(v3.ok,true,JSON.stringify(v3.issues)); assert.equal(JSON.parse(v3.files[0].code).version,3);
  assert.deepEqual(ts(strict,{target:"json"}),v3);
  assert.deepEqual(parseTs({from:"json",source:v3.files[0].code}).ir,v3.ir);
  assert.equal(ts(strict,{target:"json",documentVersion:2}).ok,false);
  const python={from:"py",source:"def ident(x: float) -> float: return x"};
  const p=py(python,{target:"json",documentVersion:2});
  assert.equal(p.ok,true,JSON.stringify(p.issues)); assert.equal(JSON.parse(p.files[0].code).version,2);
  assert.deepEqual(py(python,{target:"json"}),p);
  assert.equal(py(python,{target:"json",documentVersion:1}).ok,false);
});
