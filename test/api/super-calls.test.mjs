// D089: base class methods called through super. Behavior in both runtimes is
// compared by test/soundness/accept/super-calls.lira.
import test from "node:test";
import assert from "node:assert/strict";
import { convert } from "@mmilad/lira/typescript";
import { convert as fromLira } from "@mmilad/lira";

const code = (r, t) => r.files.find(f => f.target === t)?.code;
const blocking = r => r.issues.filter(i => i.blocking);

test("Recognizer super call reaches Lira and Python and round-trips", () => {
  const source = [
    "class Base { title() { return \"Info\" } }",
    "class Detail extends Base {",
    "  heading() { return super.title() + \"!\" }",
    "}",
  ].join("\n") + "\n";
  const r = convert({ from: "ts", source }, { target: ["lira", "py", "ts", "ir"] });
  assert.deepEqual(blocking(r), []);
  assert.deepEqual(r.ir.body[1].members[0].body[0].value.left.callee, { kind: "member", parts: ["super", "title"] });
  const lira = code(r, "lira");
  assert.match(lira, /return \(call super\.title\(\) \+ "!"\)/);
  assert.match(code(r, "py"), /return \(super\(\)\.title\(\) \+ "!"\)/);
  assert.match(code(r, "ts"), /super\.title\(\)/);
  const back = fromLira({ from: "lira", source: lira }, { target: ["ts"] });
  assert.deepEqual(blocking(back), []);
  assert.match(code(back, "ts"), /super\.title\(\)/);
});

test("super is refused outside a direct base method call", () => {
  const refuse = (source, pattern) => {
    const r = convert({ from: "ts", source }, { target: ["lira"] });
    assert.ok(blocking(r).some(i => pattern.test(i.message)), source + JSON.stringify(r.issues));
  };
  refuse("class A { n = 1 }\nclass B extends A { m() { return super.n } }\n", /can only be called/);
  refuse("class A { one() { return 1 } }\nclass B extends A { m(xs: number[]) { return xs.map((x) => super.one() + x) } }\n", /not supported in a lambda/);
  refuse("class A { static one() { return 1 } }\nclass B extends A { static m() { return super.one() } }\n", /static method/);
  refuse("class A { private one() { return 1 } }\nclass B extends A { m() { return super.one() } }\n", /is private/);
});
