// Fixture-path successor. Current catalog paths may move to .mts while
// historical evidence stays at the path recorded for that code SHA.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const SUCCESSOR_MANIFEST = "docs/planning/typescript-fixture-path-successor.json";

const CURRENT = /^test\/[\w./-]+\.test\.mts$/;
const HISTORICAL = /^test\/[\w./-]+\.test\.mjs$/;

export interface FixturePathMapping {
  current: string;
  historical: string;
}

export interface FixturePathSuccessor {
  historicalPath(current: string): string;
}

const safe = (path: string) => !path.split("/").includes("..") && !path.startsWith("/") && !path.includes("\\");

export function readFixturePathSuccessor(root: string): FixturePathSuccessor {
  let raw: string;
  try {
    raw = readFileSync(resolve(root, SUCCESSOR_MANIFEST), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { historicalPath: current => current };
    throw error;
  }
  const data = JSON.parse(raw) as { schemaVersion?: unknown; kind?: unknown; mappings?: unknown };
  if (data.schemaVersion !== 1 || data.kind !== "typescript-fixture-path-successor" || !Array.isArray(data.mappings)) {
    throw Error("Fixture path successor manifest is invalid");
  }
  const byCurrent = new Map<string, string>();
  const historical = new Set<string>();
  for (const row of data.mappings) {
    if (!row || typeof row !== "object") throw Error("Fixture path successor mapping is invalid");
    const current = (row as FixturePathMapping).current;
    const prior = (row as FixturePathMapping).historical;
    if (typeof current !== "string" || typeof prior !== "string" || !CURRENT.test(current) || !HISTORICAL.test(prior) || !safe(current) || !safe(prior)) {
      throw Error("Fixture path successor mapping is unsafe");
    }
    if (byCurrent.has(current) || historical.has(prior)) throw Error("Fixture path successor mapping is duplicated");
    byCurrent.set(current, prior);
    historical.add(prior);
  }
  return {
    historicalPath(current: string) {
      return byCurrent.get(current) ?? current;
    },
  };
}
