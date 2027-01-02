// LIRA-315. Only the two authored JavaScript-compatible fixtures below run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { compareNativeImports, convert, parse, roundTrip } from "@mmilad/lira/typescript";
import { emitPython, emitTypeScript } from "../../tools/emitters.mts";

const text = 'import "./init.mjs";';
const app = text + "\nexport function read(){return 1;}";
const root = {op:"ts.side_effect_import", source:"./init.mjs", text};
const opaque = {op:"opaque", language:"ts", syntax:"ImportDeclaration", text};
const compiler = {module:"NodeNext", moduleResolution:"NodeNext", target:"ES2022", strict:true} as const;
const json = (version: number, ir: unknown) => ({from:"json" as const, source:JSON.stringify({version,ir})});

test("bare sibling imports have one runtime edge and no bindings, even when missing", () => {
  const cases: [string, boolean, string][] = [
    [text, true, "verified"], [text, false, "missing"],
    ['import "./init.mjs" with { type: "json" };', true, "unverified"],
    ['import "init";', true, "unverified"],
    ['import "./sub/init.mjs";', true, "unverified"],
    ['import {} from "./init.mjs";', true, "unverified"],
  ];
  for (const [statement, supplied, status] of cases) {
    const trip = roundTrip(app.replace(text, statement));
    assert.ok(trip.ok, statement);
    const unsupported = status === "unverified";
    for (const {source,ir,spans} of [trip.before, trip.after]) {
      assert.deepEqual(ir.body[0], unsupported ? {...opaque,text:statement} : root);
      const start = source.indexOf(statement), end = start + statement.length;
      assert.ok(start >= 0);
      assert.deepEqual(spans["/body/0"], {start,end});
      const files: Record<string, string> = {"app.mts":source};
      if (supplied) files["init.mts"] = "export const ready=1;";
      const result = compareNativeImports({files, entry:"app.mts", compiler});
      assert.equal(result.status, "measured");
      assert.equal(result.edges.length, 1);
      const [edge] = result.edges;
      assert.equal(edge.status, status);
      assert.deepEqual([edge.from,edge.kind,edge.typeOnly,edge.start,edge.end],
        ["app.mts","ImportDeclaration",false,start,end]);
      assert.deepEqual(edge.virtual, {path:"/body/0", status:unsupported ? "opaque" : supplied ? "resolved" : "missing",
        to:status === "verified" ? "init.mts" : null});
      assert.deepEqual(result.virtual.reachable, status === "verified" ? ["app.mts","init.mts"] : ["app.mts"]);
      assert.deepEqual(result.bindings, []);
      assert.deepEqual(result.virtual.links, []);
      if (unsupported) continue;
      assert.equal(edge.specifier, "./init.mjs");
      assert.deepEqual(edge.native, supplied
        ? {status:"resolved",file:"init.mts",format:"esm",mode:"esm",diagnostics:[]}
        : {status:"missing",mode:"esm",diagnostics:[]});
      assert.deepEqual(result.diagnostics, []);
      assert.deepEqual(result.omissions, supplied ? [] : [{from:"app.mts",specifier:"./init.mjs",start,end,diagnostics:[]}]);
    }
  }
  assert.equal(parse({from:"ts",source:"/** docs */\n"+app,sourceTrivia:"preserve"}).ok, false);
});

test("bare imports require checked TypeScript replay and preserve historical opaque documents", () => {
  const out = convert({from:"ts",source:app}, {target:["ts","py","lira"]});
  assert.deepEqual(out.files.map(f => f.target), ["ts"]);
  for (const target of ["py","lira"]) assert.ok(out.issues.some(i =>
    i.target === target && i.keyword === root.op && i.path === "/body/0" && i.blocking));
  for (const version of [2,3]) {
    const trip = roundTrip(app, undefined, version === 3 ? {sourceTrivia:"preserve"} : {});
    assert.ok(trip.ok);
    assert.deepEqual(trip.before.ir.body[0], root);
    for (const node of [root,opaque]) {
      const ir = structuredClone(trip.before.ir);
      ir.body[0] = node;
      const replay = convert(json(version,ir), {target:["ts","json"], sourceMap:node === root});
      assert.ok(replay.ok);
      assert.equal(replay.files[0]?.code, trip.code);
      assert.ok(replay.files[1]);
      assert.deepEqual(JSON.parse(replay.files[1].code), {version,ir});
      assert.deepEqual(replay.links, trip.before.links);
      if (node === root) assert.ok(!replay.files[0]?.map?.some(m => m.source));
      assert.equal(parse(json(1,ir)).ok, false);
    }
    for (const patch of [{items:[]}, {source:"./other.mjs"}, {text:'import "init";'},
      {text:'import "./init.mjs" with { type: "json" };'}, {text:text+" f();"}, {text:null}]) {
      const ir = structuredClone(trip.before.ir);
      Object.assign(ir.body[0], patch);
      assert.equal(parse(json(version,ir)).ok, false);
      for (const emit of [emitTypeScript,emitPython]) assert.throws(() => emit(ir));
    }
  }
});

test("authored ESM runs init once before app on original and reprint", () => {
  const files = {"init.mjs":'console.log("init");', "app.mjs":text+"\n"+text+'\nconsole.log("app");'};
  const dir = mkdtempSync(join(tmpdir(),"lira-315-"));
  try {
    for (const reprint of [false,true]) {
      for (const [name,source] of Object.entries(files)) {
        const trip = roundTrip(source);
        assert.ok(trip.ok);
        writeFileSync(join(dir,name), reprint ? trip.code : source);
      }
      assert.equal(execFileSync(process.execPath, ["app.mjs"], {cwd:dir,encoding:"utf8"}), "init\napp\n");
    }
  } finally {
    rmSync(dir, {recursive:true,force:true});
  }
});
