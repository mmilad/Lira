import type { Issue, Span, Link, IR, Unit, File, SymbolInfo } from "./index.mjs";
export type PortablePrimitiveV1 = "number" | "string" | "boolean";
export type PortableBinaryOperatorV1 = "+" | "-" | "*" | "/" | "<" | ">" | "<=" | ">=" | "and" | "or";
export type PortableExpressionV1 =
  | { readonly kind: "literal"; readonly type: "number"; readonly value: number }
  | { readonly kind: "literal"; readonly type: "string"; readonly value: string }
  | { readonly kind: "literal"; readonly type: "boolean"; readonly value: boolean }
  | { readonly kind: "ref"; readonly name: string }
  | { readonly kind: "binary"; readonly op: PortableBinaryOperatorV1; readonly left: PortableExpressionV1; readonly right: PortableExpressionV1 };
export interface PortableModuleV1 {
  readonly module: { readonly op: "module"; readonly id: string; readonly name: string };
  readonly body: readonly {
    readonly id: string; readonly op: "define"; readonly kind: "function"; readonly name: string;
    readonly modifiers: { readonly export?: true };
    readonly params: readonly { readonly name: string; readonly type: PortablePrimitiveV1 }[];
    readonly returns: PortablePrimitiveV1;
    readonly body: readonly { readonly id: string; readonly op: "return"; readonly value: PortableExpressionV1 }[];
  }[];
}
export interface PortableContractV1 {
  readonly profile: "portable";
  readonly documentVersion: 1;
  readonly revision: "lira.portable.v1.r1";
  readonly features: readonly PortableFeatureV1[];
  readonly catalog: Readonly<Record<string, unknown>>;
}
export const portableV1: PortableContractV1;
export interface PortableSnapshotV1 {
  readonly contract: PortableContractV1;
  readonly document: { readonly version: 1; readonly ir: PortableModuleV1 };
  readonly features: readonly { readonly keyword: string; readonly path: string }[];
  readonly provenance: {
    readonly input: "source" | "json";
    readonly text: string;
    readonly spans: Readonly<Record<string, Readonly<Span>>>;
    readonly links: readonly Readonly<Link>[];
  };
}
export type PortableAdmissionV1 =
  | { readonly ok: true; readonly snapshot: PortableSnapshotV1; readonly issues: readonly Readonly<Issue>[] }
  | { readonly ok: false; readonly snapshot: null; readonly issues: readonly Readonly<Issue>[] };
/** Checked admission to the initial portable writer contract. */
export function preparePortableV1(input: { from: "lira" | "json"; source: string }, options?: {
  documentVersion?: 1; contractRevision?: "lira.portable.v1.r1";
}): PortableAdmissionV1;

export const PLUGIN_API_VERSION: 1;
export type JsonData = null | boolean | number | string | readonly JsonData[] | { readonly [key: string]: JsonData };
export type PortableFeatureV1 = "decl.function" | "mod.export" | "stmt.return" | `type.${PortablePrimitiveV1}` |
  `expr.literal.${PortablePrimitiveV1}` | "expr.ref" | `expr.binary.${PortableBinaryOperatorV1}`;
export interface WriterIssue {
  readonly code: string;
  readonly message: string;
  readonly blocking?: boolean;
  /** Existing path in the validated snapshot. Host attaches source range if known. */
  readonly path?: string;
}
export interface WriterOutput {
  readonly files?: readonly { readonly name: string; readonly code: string }[];
  readonly issues?: readonly WriterIssue[];
}
export interface WriterContext extends PortableSnapshotV1 {
  readonly ir: PortableModuleV1;
  readonly symbols: readonly Readonly<SymbolInfo>[];
  readonly issues: readonly Readonly<Issue>[];
  readonly options: JsonData;
  at(path: string): unknown;
  symbolAt(path: string): Readonly<SymbolInfo> | undefined;
}
export interface WriterDefinition<Id extends string = string> {
  readonly id: Id;
  readonly accepts: PortableContractV1;
  readonly supports: readonly PortableFeatureV1[];
  /** Local development default 0.0.0, not a released writer version. */
  readonly version?: string;
  readonly apiVersion?: 1;
  readonly check?: (context: WriterContext) => readonly WriterIssue[] | undefined;
  readonly emit: (context: WriterContext) => WriterOutput;
}
export interface WriterPlugin<Id extends string = string> extends WriterDefinition<Id> {
  readonly role: "writer";
  readonly version: string;
  readonly apiVersion: 1;
}
/** Trusted synchronous local module writer; no automatic loading or sandbox. */
export function defineWriter<const Id extends string>(definition: WriterDefinition<Id>): WriterPlugin<Id>;
/** Obtain only from the built-in optional parser entry points. */
export interface BuiltinReader<Id extends "typescript" | "python" = "typescript" | "python"> {
  readonly id: Id;
  readonly role: "builtin-reader";
}
export type ScopedInput =
  | { from: "lira" | "json"; source: string }
  | { from: "ts"; source: string; moduleName?: string; externals?: boolean; sourceTrivia?: "preserve" }
  | { from: "py"; source: string; moduleName?: string };
export interface ScopedOptions {
  readonly target: string | readonly [string, ...string[]];
  readonly entry?: boolean;
  readonly sourceMap?: boolean;
  readonly documentVersion?: 1 | 2 | 3;
  readonly contractRevision?: "lira.portable.v1.r1";
  readonly pluginOptions?: Readonly<Record<string, JsonData>>;
}
export type ScopedIssue = Omit<Issue, "target"> & { target?: string; plugin?: string };
export type ScopedFile = Omit<File, "target"> & { target: string; plugin?: string; contractRevision?: string; module?: string };
export type ScopedResult = Omit<Unit, "issues"> & { issues: ScopedIssue[] } & (
  { ok: true; ir: IR; files: [ScopedFile, ...ScopedFile[]] } |
  { ok: false; ir: IR | null; files: ScopedFile[] });
export function createLira(config?: { readonly plugins?: readonly (WriterPlugin | BuiltinReader)[] }): {
  convert(input: ScopedInput, options: ScopedOptions): ScopedResult;
};
