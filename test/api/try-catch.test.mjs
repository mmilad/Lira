// LIRA-32 step 2 (D090): try, catch and finally. Behavior in both runtimes is
// compared by test/soundness/accept/try-catch.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer deliver and silent-failure reach Lira and Python and round-trip", () => {
  const source = [
    "async function send(m: string): Promise<void> {}",
    "async function queue(m: string): Promise<void> {}",
    "async function deliver(m: string) {",
    "  try {",
    "    await send(m)",
    "  } catch {",
    "    await queue(m)",
    "  }",
    "}",
    "function fetchOne(id: string): string { return id }",
    "function silentFailure(id: string) {",
    "  try {",
    "    return fetchOne(id)",
    "  } catch (e) {",
    "    return null",
    "  } finally {",
    "    console.log(\"done\")",
    "  }",
    "}",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir", "facts"] });
  assert.deepEqual(blocking(r), []);
  const t = r.ir.body[2].body[0];
  assert.equal(t.op, "try");
  assert.equal(t.catch.name, null);
  assert.equal(t.finally, null);
  assert.equal(r.ir.body[4].body[0].catch.name, "e");
  const lira = code(r, "lira");
  assert.match(lira, /  try\n    await call send\(m\)\n  catch\n    await call queue\(m\)/);
  assert.match(lira, /  catch e\n    return null\n  finally\n    call print\("done"\)/);
  const py = code(r, "py");
  assert.match(py, /    try:\n        await send\(m\)\n    except Exception:\n        await queue\(m\)/);
  assert.match(py, /    except Exception as e:\n        return None\n    finally:\n        print\("done"\)/);
  assert.match(code(r, "ts"), /\} catch \(e\) \{/);
  const back = fromLira({ from: "lira", source: lira }, { target: ["ts"] });
  assert.deepEqual(blocking(back), []);
  const again = convert({ from: "ts", source: code(back, "ts") }, { target: ["lira"] });
  assert.equal(code(again, "lira"), lira);
});

test("try misuse is refused with a precise message", () => {
  const refuse = (source, pattern) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => pattern.test(i.message)), source + JSON.stringify(r.issues));
  };
  refuse("function f(): number { try { return 1 } finally { return 2 } }\n", /return cannot leave a finally block/);
  refuse("function f(xs: number[]) { for (const x of xs) { try { console.log(x) } finally { continue } } }\n", /continue cannot leave a finally block/);
  refuse("function f() { try { throw new Error(\"x\") } catch (e) { console.log(e) } }\n", /caught error e cannot be read/);
  const typed = convert({ from: "ts", source: "function f() { try { } catch (e: unknown) { } }\n" }, { target: ["lira"] });
  assert.ok(blocking(typed).some(i => i.keyword === "ts.syntax.TryStatement"));
});
