import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isRecord, parseJson } from "./test-types.mts";
import type { ScopedResult } from "../../api/plugin.mts";

export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const sourceDigest = (bytes: NodeJS.ArrayBufferView) => createHash("sha256").update(bytes).digest("hex");
const options = [{ target: ["ts", "json", "facts", "keywords"], sourceMap: true },
  { target: ["ts", "probe", "json"], sourceMap: true }] as const;
const readJson = (file: string) => parseJson(readFileSync(file, "utf8"));

interface CorpusPin { path: string; bytes: number; sha256: string; gitBlob: string }
interface CorpusSlice { id: string; commit: string; files: CorpusPin[] }
interface CorpusCaches { frozen?: string; "date-fns"?: string; "type-fest"?: string }

function slicesOf(value: unknown): CorpusSlice[] {
  if (!isRecord(value) || !Array.isArray(value.slices)) throw Error("expected frozen slice manifest");
  return value.slices.map(slice => {
    if (!isRecord(slice) || typeof slice.id !== "string" || typeof slice.commit !== "string" || !Array.isArray(slice.files)) throw Error("expected frozen slice");
    return {
      id: slice.id, commit: slice.commit, files: slice.files.map(pin => {
        if (!isRecord(pin) || typeof pin.path !== "string" || typeof pin.bytes !== "number" || typeof pin.sha256 !== "string" || typeof pin.gitBlob !== "string") throw Error("expected frozen pin");
        return { path: pin.path, bytes: pin.bytes, sha256: pin.sha256, gitBlob: pin.gitBlob };
      }),
    };
  });
}

export async function collectCorpus(root: string, caches: CorpusCaches = {}) {
  const load = (path: string) => import(pathToFileURL(join(root, path)).href);
  const plugin = await load("api/plugin.mts") as typeof import("../../api/plugin.mts");
  const typescriptApi = await load("api/typescript.mts") as typeof import("../../api/typescript.mts");
  const { createLira, defineWriter, portableV1 } = plugin;
  const { typescript } = typescriptApi;
  const probe = defineWriter({ id: "probe", accepts: portableV1, supports: portableV1.features,
    emit: () => ({ files: [{ name: "report.txt", code: "report" }] }) });
  const host = createLira({ plugins: [typescript, probe] });
  const cases: { group: string; path: string; sha256: string; digests: string[] }[] = [];
  function add(group: string, path: string, bytes: Buffer, pin?: CorpusPin) {
    const sha256 = sourceDigest(bytes);
    if (pin && (bytes.length !== pin.bytes || sha256 !== pin.sha256 ||
      createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex") !== pin.gitBlob))
      throw Error("Pinned bytes mismatch: " + path);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const input = { from: "ts" as const, source };
    cases.push({ group, path, sha256, digests: options.map(o => digest(host.convert(input, o) as ScopedResult)) });
  }
  for (const dir of ["examples", "test/lira_output/ts"]) {
    for (const file of readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map(f => f.replaceAll("\\", "/")).filter(f => f.endsWith(".ts")).sort())
      add("authored", dir + "/" + file, readFileSync(join(root, dir, file)));
  }
  for (const [group, manifest, nested] of [
    ["frozen", "typescript-slices.json", true],
    ["date-fns", "typescript-closed-real.json", false],
    ["type-fest", "typescript-closed-type-fest.json", false],
  ] as const) {
    const cache = caches[group];
    if (!cache) continue;
    for (const slice of slicesOf(readJson(join(root, "test/frozen", manifest))))
      for (const pin of slice.files) {
        const path = nested ? slice.id + "/" + slice.commit + "/" + pin.path : pin.path;
        add(group, path, readFileSync(join(cache, path)), pin);
      }
  }
  return cases;
}
