import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cases, projects, jsonCases } from "../fixtures/lira-189-matrix-cases.mts";
import type { Input, NativeCompilerOptions, NativeImports, Project, Result } from "../../api/typescript.mts";
import type { ScopedResult } from "../../api/plugin.mts";

export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const compiler: NativeCompilerOptions = { module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", strict: true, lib: ["lib.es2022.d.ts"] };
const nativeOptions = { target: ["ts", "json", "facts", "keywords"], sourceMap: true } as const;
const mixedOptions = { target: ["ts", "matrix-probe", "json", "facts", "keywords"], sourceMap: true } as const;

export async function collectMatrix(root: string) {
  const load = (path: string) => import(pathToFileURL(join(root, path)).href);
  const plugin = await load("api/plugin.mts") as typeof import("../../api/plugin.mts");
  const typescriptApi = await load("api/typescript.mts") as typeof import("../../api/typescript.mts");
  const { createLira, defineWriter, portableV1 } = plugin;
  const { typescript, convert, compareNativeImports, resolveProject } = typescriptApi;
  let calls = 0;
  const probe = defineWriter({ id: "matrix-probe", accepts: portableV1, supports: portableV1.features,
    emit() { calls++; return { files: [{ name: "never.txt", code: "unexpected" }] }; } });
  const host = createLira({ plugins: [typescript, probe] });
  const units = cases.map(c => {
    const input: Input = { from: "ts", source: c.source, ...(c.sourceTrivia ? { sourceTrivia: c.sourceTrivia } : {}) };
    const legacy = convert(input, nativeOptions), native = host.convert(input, nativeOptions), mixed = host.convert(input, mixedOptions);
    const jsonFile = native.files.find(f => f.target === "json");
    const fromJson = jsonFile ? { from: "json" as const, source: jsonFile.code } : null;
    const json = fromJson ? host.convert(fromJson, nativeOptions) : null;
    const legacyJson = fromJson ? convert(fromJson, nativeOptions) : null;
    return { case: c, input, legacy, native, mixed, json, legacyJson };
  });
  const maps = projects.map(p => {
    const metadata = { "package.json": '{"type":"module"}', ...p.metadata };
    const files = { ...metadata, ...p.sources };
    const generated: Record<string, string> = { ...metadata }, legacyGenerated: Record<string, string> = { ...metadata }, results: Record<string, { native: ScopedResult; legacy: Result }> = {};
    for (const [name, source] of Object.entries(p.sources)) {
      const input: Input = { from: "ts", source };
      const native = host.convert(input, nativeOptions), legacy = convert(input, nativeOptions);
      results[name] = { native, legacy };
      const a = native.files.find(f => f.target === "ts"), b = legacy.files.find(f => f.target === "ts");
      if (!a || !b) throw Error("Missing native projection " + p.id + " " + name);
      // Preserve the caller's explicit map keys, including .mts extensions;
      // module-only converters propose filenames, they do not choose project layout.
      generated[name] = a.code; legacyGenerated[name] = b.code;
    }
    const routing = p.resolution ? { resolution: p.resolution } : {};
    const graph = (map: Record<string, string>): NativeImports => compareNativeImports({ files: map, entry: p.entry, compiler: { ...compiler, ...p.compiler }, ...routing });
    const virtual = (map: Record<string, string>): Project => resolveProject({ files: Object.fromEntries(Object.entries(map).filter(([key]) => p.resolution || !key.endsWith("package.json"))), entry: p.entry, ...routing });
    return { case: p, files, generated, legacyGenerated, results, original: graph(files), native: graph(generated),
      legacy: graph(legacyGenerated), virtual: virtual(generated) };
  });
  const jsons = jsonCases.map(c => {
    let text = c.text ?? "";
    if (c.nativeSource) {
      const f = convert({ from: "ts", source: c.nativeSource }, { target: "json" }).files[0];
      if (!f) throw Error("Missing versioned migration control");
      const doc = JSON.parse(f.code) as { version?: number };
      if (doc.version !== 2) throw Error("Expected actual opaque v2 input");
      text = doc.version === c.version ? f.code : JSON.stringify({ ...doc, version: c.version });
    }
    const input: Input = { from: "json", source: text };
    return { case: c, input, legacy: convert(input, nativeOptions), native: host.convert(input, nativeOptions), mixed: host.convert(input, mixedOptions) };
  });
  return { units, maps, jsons, calls };
}
export function receipts(result: Awaited<ReturnType<typeof collectMatrix>>) {
  return { units: result.units.map(({ case: c, legacy, native, mixed, json, legacyJson }) => ({
    id: c.id, cases: c.cases, fixture: digest(c), legacy: digest(legacy), native: digest(native), mixed: digest(mixed), json: digest(json), legacyJson: digest(legacyJson)
  })), maps: result.maps.map(({ case: c, original, native, legacy, virtual, results }) => ({
    id: c.id, cases: c.cases, fixture: digest(c), original: digest(original), native: digest(native), legacy: digest(legacy), virtual: digest(virtual),
    files: Object.entries(results).map(([name, x]) => ({ name, native: digest(x.native), legacy: digest(x.legacy) }))
  })), jsons: result.jsons.map(({ case: c, input, legacy, native, mixed }) => ({ id: c.id, cases: c.cases, fixture: digest(c), input: digest(input), legacy: digest(legacy), native: digest(native), mixed: digest(mixed) })), calls: result.calls };
}
