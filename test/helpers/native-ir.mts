// Shared typed readers for converted native API tests.
import assert from "node:assert/strict";
import { importTypeScript, roundTrip } from "../../tools/bidirectional/index.mts";
import { fingerprint } from "../../tools/bidirectional/compiler.mjs";

export interface IrTree {
  [key: string]: IrTree | IrTree[] | string | number | boolean | null | undefined;
}

export interface NativeLink {
  at: string;
  name: string;
  binding: string;
  capture: boolean;
}

export interface NativeSpan {
  start: number;
  end: number;
}

export interface NativeDiagnostic {
  code: number;
  text: string;
  start?: number;
  end?: number;
}

export interface NativeRead {
  ir: IrTree;
  links: NativeLink[];
  spans: Record<string, NativeSpan>;
  diagnostics: NativeDiagnostic[];
  errors: unknown[];
  source: string;
  code: string;
}

export function at(root: IrTree, path: string): IrTree {
  let value: IrTree | IrTree[] | string | number | boolean | null | undefined = root;
  for (const key of path.split("/").slice(1)) {
    if (value === null || value === undefined || typeof value !== "object") {
      throw new Error("missing IR path " + path);
    }
    value = Array.isArray(value) ? value[Number(key)] : value[key];
  }
  if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("IR path is not a node " + path);
  }
  return value;
}

export function spanText(source: string, read: { spans: Record<string, NativeSpan> }, path: string): string {
  const span = read.spans[path];
  if (!span) throw new Error("missing span " + path);
  return source.slice(span.start, span.end);
}

export function same(source: string): NativeRead {
  const imported = importTypeScript(source) as unknown as NativeRead;
  const trip = roundTrip(source, undefined) as { ok: boolean; errors: unknown; code: string };
  assert.ok(trip.ok, JSON.stringify(trip.errors));
  const reprinted = importTypeScript(trip.code) as unknown as NativeRead;
  assert.deepEqual(imported.ir, reprinted.ir);
  assert.deepEqual(imported.links, reprinted.links);
  assert.deepEqual(fingerprint(imported.diagnostics), fingerprint(reprinted.diagnostics));
  return { ...imported, code: trip.code };
}

export function irString(value: IrTree[string]): string {
  if (typeof value !== "string") throw new Error("expected IR string");
  return value;
}

export function list(value: IrTree[string]): IrTree[] {
  if (!Array.isArray(value)) throw new Error("expected IR list");
  return value;
}

export function obj(value: IrTree[string]): IrTree {
  if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("expected IR object");
  }
  return value;
}
