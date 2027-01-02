// Chromium integration test for the playground (LIRA-69). It loads the real
// served modules, so a missing static route or a changed diagnostic shows up
// here even when the Node suite passes. Needs the Playwright package; the test
// is skipped only when the package is missing. A browser that fails to launch
// fails the test. LIRA_CHROMIUM names a Chromium executable to use.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { playgroundServer } from "../../tools/serve.mts";
import type { AddressInfo } from "node:net";

interface BrowserPage {
  on(event: "pageerror", listener: (error: Error) => void): void;
  on(event: "console", listener: (message: { type(): string; text(): string }) => void): void;
  on(event: "response", listener: (response: { status(): number; url(): string }) => void): void;
  goto(url: string): Promise<unknown>;
  evaluate<R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A): Promise<R>;
  check(selector: string): Promise<void>;
  textContent(selector: string): Promise<string | null>;
  fill(selector: string, value: string): Promise<void>;
  click(selector: string): Promise<void>;
  selectOption(selector: string, value: string): Promise<unknown>;
}
interface ChromiumBrowser {
  newPage(): Promise<BrowserPage>;
  close(): Promise<void>;
}
interface ChromiumLauncher {
  launch(options?: { executablePath?: string }): Promise<ChromiumBrowser>;
}

let chromium: ChromiumLauncher | null = null;
try { ({ chromium } = createRequire(import.meta.url)("playwright") as { chromium: ChromiumLauncher }); } catch {}

test("the playground converts, reports diagnostics and loads TypeScript in Chromium", async t => {
  if (!chromium) return t.skip("The playwright package is not installed");
  const browser = await chromium.launch(process.env.LIRA_CHROMIUM ? { executablePath: process.env.LIRA_CHROMIUM } : {});
  t.after(() => browser.close());
  const server = playgroundServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (m.type() === "error") problems.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) problems.push(r.status() + " " + r.url()); });
  const address = server.address() as AddressInfo;
  await page.goto("http://127.0.0.1:" + address.port);

  // Wait for a condition on the page; on timeout, say what the page shows.
  // Poll with page.evaluate. Playwright's string-eval waiter is blocked by the
  // playground CSP, which does not allow unsafe-eval.
  const until = async (fn: ((arg: string) => boolean) | (() => boolean), arg?: string) => {
    const deadline = Date.now() + 15000;
    try {
      while (Date.now() < deadline) {
        if (await page.evaluate(fn as (value: string) => boolean, arg ?? "")) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("timed out waiting for playground state");
    } catch (e) {
      const state = await page.evaluate(() => [document.querySelector("#generated")?.textContent, document.querySelector("#validation")?.textContent]);
      const message = e instanceof Error ? e.message : String(e);
      throw Error(message.split("\n")[0] + "\npreview: " + state[0] + "\nstatus: " + state[1] + "\nproblems: " + problems.join("; "));
    }
  };
  const show = async (target: string, text: string) => {
    await page.check(`input[name="target"][value="${target}"]`);
    await until(t => (document.querySelector("#generated")?.textContent ?? "").includes(t), text);
    return page.textContent("#generated");
  };
  const edit = async (source: string) => {
    await page.fill("#source", source);
    await page.click("#generate");
  };

  // A valid Lira program reaches every target.
  await page.selectOption("#language", "lira");
  await edit('module demo\ndefine export async function main()\n  define constant xs: list[number?] = list(1, null)\n  call print(xs[0] != null)');
  assert.match(await show("ts", "(number | null)[]") ?? "", /const xs: \(number \| null\)\[\] = \[1, null\];/);
  assert.match(await show("py", "async def main") ?? "", /xs = \[1\.0, None\]/);
  assert.match(await page.textContent("#validation") ?? "", /Valid/);

  // Diagnostics carry their line and the checker's message.
  await edit('module demo\ndefine function f() -> number\n  return true and "bad"');
  await until(() => document.querySelector("#validation")?.classList.contains("error") === true);
  assert.match(await page.textContent("#validation") ?? "", /^Line 3, column \d+ · and returns one of its operands/);

  // The native optional call stays in TypeScript and blocks Python (LIRA-120).
  await page.selectOption("#language", "ts");
  await edit("export function f(xs: number[]): void { xs?.push(5) }");
  assert.match(await show("ts", "xs?.push") ?? "", /xs\?\.push\(5\)/);
  const refusal = await show("py", "ts.expression") ?? "";
  assert.ok(refusal.includes("This call statement requires TypeScript receiver semantics (LIRA-120)."));

  // LIRA-126: exercise the exact served native type module, including a literal and readonly tuple.
  await edit("export function f(xs: readonly [value: 1, rest?: string]): 1 { return xs[0] }");
  assert.match(await show("ts", "readonly [value: 1, rest?: string]") ?? "", /readonly \[value: 1, rest\?: string\]/);
  await show("json", '"kind": "ts.readonly_tuple"');
  await show("py", "ts.type.readonly_tuple");
  await edit("export type Fn<T> = (value: T, fallback?: T) => T;");
  assert.match(await show("ts", "type Fn<T>") ?? "", /type Fn<T> = \(value: T, fallback\?: T\) => T/);
  await show("json", '"op": "ts.type_alias"');
  await show("py", "ts.type_alias");

  // LIRA-139: the served compiler validates exact native projections and
  // source maps without trace markers, including genuine child ranges.
  const projectedSource="export function f(){let a=1,b=a+1;function h(){return b}return h();}";
  await edit(projectedSource);
  await show("ts", "let a=1,b=a+1;");
  await show("json", '"op": "ts.nested_function"');
  await show("py", "ts.variable_group");
  const projected=await page.evaluate(async (source: string)=>{
    const api=await import("/api/typescript.mjs" as string) as { convert: (input: { from: string; source: string }, options: { target: string; sourceMap: boolean }) => { ok: boolean; files: { code: string; map?: { path: string; start: number; end: number; source?: { start: number; end: number } }[] }[] } };
    const r=api.convert({from:"ts",source},{target:"ts",sourceMap:true});
    const f=r.files[0],m=f?.map?.find(m=>m.path==="/body/0/body/0/declarations/1");
    return {ok:r.ok,mapped:m&&f.code.slice(m.start,m.end),original:m?.source&&source.slice(m.source.start,m.source.end)};
  },projectedSource);
  assert.deepEqual(projected,{ok:true,mapped:"b=a+1",original:"b=a+1"});

  // LIRA-145: checked whole-class projection and genuine computed key ranges.
  const classSource="const key='x';export class C{[key](){return this;}}";
  await edit(classSource);
  await show("ts", "[key](){return this;}");
  await show("json", '"op": "ts.computed_member"');
  await show("py", "ts.computed_member");
  const computed=await page.evaluate(async (source: string)=>{
    const api=await import("/api/typescript.mjs" as string) as { convert: (input: { from: string; source: string }, options: { target: string; sourceMap: boolean }) => { ok: boolean; files: { code: string; map?: { path: string; start: number; end: number; source?: { start: number; end: number } }[] }[] } };
    const r=api.convert({from:"ts",source},{target:"ts",sourceMap:true}),f=r.files[0];
    const m=f?.map?.find(m=>m.path==="/body/1/members/0/key");
    return {ok:r.ok,mapped:m&&f.code.slice(m.start,m.end),original:m?.source&&source.slice(m.source.start,m.source.end)};
  },classSource);
  assert.deepEqual(computed,{ok:true,mapped:"key",original:"key"});

  // LIRA-147: exact async projection and genuine await operand source map.
  const asyncSource="const f=async(n:number)=>await n;export function g(){(async()=>await 1)().then(f);}";
  await edit(asyncSource);
  await show("ts", "async(n:number)=>await n");
  await show("json", '"kind": "ts.native_callable"');
  await show("py", "ts.native_callable");
  const nativeAsync=await page.evaluate(async (source: string)=>{
    const api=await import("/api/typescript.mjs" as string) as { convert: (input: { from: string; source: string }, options: { target: string; sourceMap: boolean }) => { ok: boolean; files: { code: string; map?: { path: string; start: number; end: number; source?: { start: number; end: number } }[] }[] } };
    const r=api.convert({from:"ts",source},{target:"ts",sourceMap:true}),f=r.files[0];
    const m=f?.map?.find(m=>m.path==="/body/0/init/expression/expr");
    return {ok:r.ok,mapped:m&&f.code.slice(m.start,m.end),original:m?.source&&source.slice(m.source.start,m.source.end)};
  },asyncSource);
  assert.deepEqual(nativeAsync,{ok:true,mapped:"n",original:"n"});
  const strictTrivia=await page.evaluate(async()=>{
    const {convert}=await import("/api/typescript.mjs" as string) as { convert: (input: { from: string; source: string; sourceTrivia: string }, options: { target: string[]; sourceMap: boolean }) => { ok: boolean; files: { target: string; code: string; map?: { path: string; start: number; end: number; source?: { start: number; end: number } }[] }[] } };
    const source='// head\nexport const x=1; // tail';
    const r=convert({from:'ts',source,sourceTrivia:'preserve'},{target:['ts','json'],sourceMap:true});
    const f=r.files.find(f=>f.target==='ts'),j=r.files.find(f=>f.target==='json'),m=f?.map?.find(m=>m.path==='/module/tsTrivia/gaps/0/parts/0');
    return {ok:r.ok,version:j&&JSON.parse(j.code).version,mapped:m&&f?.code.slice(m.start,m.end),original:m?.source&&source.slice(m.source.start,m.source.end),tail:f?.code.endsWith('// tail')};
  });
  assert.deepEqual(strictTrivia,{ok:true,version:3,mapped:'// head',original:'// head',tail:true});
  const strictDoc=await page.evaluate(async()=>{
    const {convert}=await import("/api/typescript.mjs" as string) as { convert: (input: { from: string; source: string; sourceTrivia: string }, options: { target: string[]; sourceMap: boolean }) => { ok: boolean; files: { target: string; code: string; map?: { path: string; start: number; end: number; source?: { start: number; end: number } }[] }[] } };
    const source='/** @deprecated use y */\nexport const x=1;';
    const r=convert({from:'ts',source,sourceTrivia:'preserve'},{target:['ts','json'],sourceMap:true});
    const f=r.files.find(f=>f.target==='ts'),j=r.files.find(f=>f.target==='json'),m=f?.map?.find(m=>m.path==='/module/tsTrivia/gaps/0/parts/0');
    const d=j&&JSON.parse(j.code);return {ok:r.ok,version:d?.version,part:d?.ir?.module?.tsTrivia?.gaps[0]?.parts[0],mapped:m&&f?.code.slice(m.start,m.end),original:m?.source&&source.slice(m.source.start,m.source.end)};
  });
  assert.deepEqual(strictDoc,{ok:true,version:3,part:{kind:'ts.comment',form:'doc',text:'/** @deprecated use y */',owner:'/body/0',ordinal:0},mapped:'/** @deprecated use y */',original:'/** @deprecated use y */'});





  await page.selectOption("#language", "py");
  await edit("def triple(x: float) -> float:\n    return x * 3.0");
  await show("lira", "define function triple");
  await show("ts", "function triple(x: number)");
  await show("json", '"sourceKind": "python"');
  await page.click("#swapButton");
  await show("py", "def triple(x: float)");
  await page.selectOption("#language", "py");
  await edit("def identity(x: int) -> int:\n    return x");
  await show("ts", "py.type.int");
  await show("py", "def identity(x: int)");
  assert.deepEqual(problems, []);
});
