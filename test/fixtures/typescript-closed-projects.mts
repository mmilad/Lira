// Authored, dependency-closed inputs only. No external files or runtime execution.
const compiler = Object.freeze({ module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", strict: true, verbatimModuleSyntax: true });
const metadata = '{"type":"module"}';
const core = "export interface Shape {\n  size: number\n}\nexport function measure(s: Shape): number {\n  return s.size\n}\n";
const barrel = 'export { measure as sizeOf } from "./core.js"\nexport type { Shape as Input } from "./core.js"\n';
const app = 'import { sizeOf } from "./barrel.js"\nimport type { Input } from "./barrel.js"\nexport function run(s: Input): number {\n  return sizeOf(s)\n}\n';
const types = "export interface Box<T> {\n  value: T\n}\n";
const ops = 'import type { Box } from "./types.js"\nexport function map<T, U>(box: Box<T>, fn: (x: T) => U): U {\n  return fn(box.value)\n}\n';
const genericApp = 'import { map } from "./ops.js"\nimport type { Box } from "./types.js"\nexport function run(box: Box<number>): number {\n  return map(box, x => x + 1)\n}\n';
const dep = "export function twice(x: number): number {\n  return x + x\n}\n";
const contract = "export declare function read(x: number): number;\n";
const nodeApp = 'import { twice } from "./dep.js"\nimport { read } from "./contract.js"\nexport function run(x: number): number {\n  return read(twice(x))\n}\n';

export interface ClosedProject {
  id: string;
  kind: "positive" | "negative";
  expectedClosed: boolean;
  expectedValid: boolean;
  compiler: typeof compiler;
  files: Readonly<Record<string, string>>;
}

const fixture = (id: string, kind: "positive" | "negative", expectedClosed: boolean, expectedValid: boolean, files: Record<string, string>): ClosedProject =>
  Object.freeze({ id, kind, expectedClosed, expectedValid, compiler, files: Object.freeze({ ...files, "package.json": metadata }) });

export const closedProjects = Object.freeze([
  fixture("typed-barrel", "positive", true, true, { "app.ts": app, "barrel.ts": barrel, "core.ts": core }),
  fixture("generic-callback", "positive", true, true, { "app.ts": genericApp, "ops.ts": ops, "types.ts": types }),
  fixture("nodenext-declaration", "positive", true, true, { "app.mts": nodeApp, "contract.d.ts": contract, "dep.ts": dep }),
]);
// Missing and decoy are deliberately non-closed negatives, not benchmark wins.
// Wrong callback return is still dependency-closed, but intentionally invalid.
export const negativeProjects = Object.freeze([
  fixture("barrel-missing", "negative", false, false, { "app.ts": app, "barrel.ts": barrel }),
  fixture("barrel-decoy", "negative", false, false, { "app.ts": app, "barrel.ts": barrel, "core.js.ts": core }),
  fixture("generic-invalid", "negative", true, false, { "app.ts": genericApp.replace("x => x + 1", 'x => "bad"'), "ops.ts": ops, "types.ts": types }),
]);
