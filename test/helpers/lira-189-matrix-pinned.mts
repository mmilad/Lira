import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { digest, compiler } from "./lira-189-matrix.mts";
import { parseJson } from "./test-types.mts";
import type { NativeCompilerOptions, NativeImports, Project } from "../../api/typescript.mts";
import type { ScopedResult } from "../../api/plugin.mts";

export const pinnedCases = [
  { id: "actual-frozen-generated-maps", cases: ["API-04.frozen-slices"], cache: "frozen" },
  { id: "actual-date-fns-generated-map", cases: ["API-04.closed-real-maps"], cache: "date-fns" },
];

interface PinCaches { frozen?: string; "date-fns"?: string; "type-fest"?: string }
interface LoadedSlice { refused: unknown[]; files: Record<string, string> | null }
interface FrozenSlice { id: string; commit: string; compiler: { packageType: string; lib: readonly string[]; verbatimModuleSyntax?: boolean } }

export async function collectPinned(root: string, caches: PinCaches) {
  const load = (path: string) => import(pathToFileURL(join(root, path)).href);
  const plugin = await load("api/plugin.mts") as typeof import("../../api/plugin.mts");
  const typescriptApi = await load("api/typescript.mts") as typeof import("../../api/typescript.mts");
  const { createLira } = plugin;
  const { typescript, convert, compareNativeImports, resolveProject } = typescriptApi;
  const host = createLira({ plugins: [typescript] });
  const groups: {
    id: string; files: Record<string, string>; generated: Record<string, string>; legacyGenerated: Record<string, string>;
    sourceResults: { name: string; native: ScopedResult; legacy: ReturnType<typeof convert> }[];
    original: NativeImports; native: NativeImports; legacy: NativeImports; virtual: Project;
  }[] = [];
  function group(id: string, files: Record<string, string>, config: Partial<NativeCompilerOptions>, entry?: string, resolution?: "NodeNext-declarations") {
    const generated: Record<string, string> = {}, legacyGenerated: Record<string, string> = {}, sourceResults: { name: string; native: ScopedResult; legacy: ReturnType<typeof convert> }[] = [];
    for (const [name, source] of Object.entries(files)) {
      if (name.endsWith("package.json")) { generated[name] = source; legacyGenerated[name] = source; continue; }
      const input = { from: "ts" as const, source }, opts = { target: ["ts", "json"], sourceMap: true } as const;
      const native = host.convert(input, opts), legacy = convert(input, opts);
      const n = native.files.find(f => f.target === "ts"), l = legacy.files.find(f => f.target === "ts");
      if (!n || !l) throw Error("No projected code " + id + " " + name);
      generated[name] = n.code; legacyGenerated[name] = l.code;
      sourceResults.push({ name, native, legacy });
    }
    const routing = resolution ? { resolution } : {};
    const run = (map: Record<string, string>): NativeImports => compareNativeImports({ files: map, compiler: { ...compiler, ...config }, ...(entry ? { entry } : {}), ...routing });
    const virtual = resolveProject({ files: Object.fromEntries(Object.entries(generated).filter(([f]) => resolution || !f.endsWith("package.json"))), ...(entry ? { entry } : {}), ...routing });
    return { id, files, generated, legacyGenerated, sourceResults, original: run(files), native: run(generated), legacy: run(legacyGenerated), virtual };
  }
  if (caches.frozen) {
    const gate = await load("tools/ts_project_gate.mjs") as { checkManifest: (manifest: unknown) => { slices: FrozenSlice[] }; loadSlice: (slice: FrozenSlice, read: (path: string) => Buffer) => LoadedSlice };
    const manifest = gate.checkManifest(parseJson(readFileSync(join(root, "test/frozen/typescript-slices.json"), "utf8")));
    for (const slice of manifest.slices) {
      const loaded = gate.loadSlice(slice, p => readFileSync(join(caches.frozen as string, slice.id, slice.commit, p)));
      if (loaded.refused.length || !loaded.files) throw Error("Pinned source refused " + slice.id);
      groups.push(group(slice.id, { "package.json": JSON.stringify({ type: slice.compiler.packageType }), ...loaded.files },
        { lib: slice.compiler.lib, verbatimModuleSyntax: !!slice.compiler.verbatimModuleSyntax }));
    }
  }
  if (caches["date-fns"]) {
    const gate = await load("tools/ts_real_closed_gate.mjs") as { loadRealMap: (read: (path: string) => Buffer) => Record<string, string>; slice: { compiler: { lib: readonly string[] }; entry: string } };
    const files = gate.loadRealMap(p => readFileSync(join(caches["date-fns"] as string, p)));
    groups.push(group("date-fns", files, { lib: gate.slice.compiler.lib, verbatimModuleSyntax: false }, gate.slice.entry));
  }
  if (caches["type-fest"]) {
    const gate = await load("tools/ts_type_fest_gate.mts") as typeof import("../../tools/ts_type_fest_gate.mts");
    const files = gate.loadTypeFestMap((p: string) => readFileSync(join(caches["type-fest"] as string, p)));
    groups.push(group("type-fest", files, { lib: gate.slice.compiler.lib, verbatimModuleSyntax: false }, gate.slice.entry, "NodeNext-declarations"));
  }
  return groups;
}
export function pinnedReceipts(groups: Awaited<ReturnType<typeof collectPinned>>) {
  return groups.map(g => ({ id: g.id, inputs: digest(g.files), original: digest(g.original), native: digest(g.native),
    legacy: digest(g.legacy), virtual: digest(g.virtual), sourceResults: g.sourceResults.map(f =>
      ({ name: f.name, native: digest(f.native), legacy: digest(f.legacy) })) }));
}