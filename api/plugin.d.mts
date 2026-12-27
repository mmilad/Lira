import type { Issue, Span, Link, IR, Unit, File, SymbolInfo } from "./index.mjs";
export type PortablePrimitiveV1 = "number" | "string" | "boolean";
export type PortableBinaryOperatorV1 = "+" | "-" | "*" | "/" | "<" | ">" | "<=" | ">=" | "and" | "or";
/** Published external writer contracts (LIRA-208). r2 is r1 plus if/else, r3 is
 * r2 plus local variables, constants and assignment, r4 is r3 plus calls. */
export type PortableRevisionV1 = "lira.portable.v1.r1" | "lira.portable.v1.r2" | "lira.portable.v1.r3" | "lira.portable.v1.r4";
type R1 = "lira.portable.v1.r1";
type SinceR2 = Exclude<PortableRevisionV1, R1>;
type SinceR3 = Exclude<SinceR2, "lira.portable.v1.r2">;
type SinceR4 = Exclude<SinceR3, "lira.portable.v1.r3">;
export type PortableExpressionV1<R extends PortableRevisionV1 = R1> =
  | { readonly kind: "literal"; readonly type: "number"; readonly value: number }
  | { readonly kind: "literal"; readonly type: "string"; readonly value: string }
  | { readonly kind: "literal"; readonly type: "boolean"; readonly value: boolean }
  | { readonly kind: "ref"; readonly name: string }
  | { readonly kind: "binary"; readonly op: PortableBinaryOperatorV1; readonly left: PortableExpressionV1<R>; readonly right: PortableExpressionV1<R> }
  | (R extends SinceR4 ? PortableCallV1<R> : never);
/** Call of a function of the same module. */
export interface PortableCallV1<R extends PortableRevisionV1 = "lira.portable.v1.r4"> {
  readonly kind: "call"; readonly callee: { readonly kind: "ref"; readonly name: string }; readonly args: readonly PortableExpressionV1<R>[];
}
export interface PortableReturnV1<R extends PortableRevisionV1 = R1> { readonly id: string; readonly op: "return"; readonly value: PortableExpressionV1<R> }
export interface PortableIfV1<R extends PortableRevisionV1 = "lira.portable.v1.r2"> {
  readonly id: string; readonly op: "if"; readonly condition: PortableExpressionV1<R>;
  readonly then: readonly PortableStatementV1<R>[];
  /** null without an else branch. An else-if is a nested if. */
  readonly else: readonly PortableStatementV1<R>[] | null;
}
interface PortableLocalV1 { readonly id: string; readonly op: "define"; readonly name: string; readonly modifiers: {} }
/** Without a type, the variable has the type of its initial value. */
export type PortableVariableV1<R extends PortableRevisionV1 = "lira.portable.v1.r3"> = PortableLocalV1 & { readonly kind: "variable" } & (
  | { readonly type: PortablePrimitiveV1; readonly init?: PortableExpressionV1<R> }
  | { readonly type?: undefined; readonly init: PortableExpressionV1<R> });
export interface PortableConstantV1<R extends PortableRevisionV1 = "lira.portable.v1.r3"> extends PortableLocalV1 {
  readonly kind: "constant"; readonly type?: PortablePrimitiveV1; readonly init: PortableExpressionV1<R>;
}
export interface PortableAssignV1<R extends PortableRevisionV1 = "lira.portable.v1.r3"> { readonly id: string; readonly op: "assign"; readonly name: string; readonly value: PortableExpressionV1<R> }
export type PortableStatementV1<R extends PortableRevisionV1 = R1> = PortableReturnV1<R> | (R extends SinceR2 ? PortableIfV1<R> : never)
  | (R extends SinceR3 ? PortableVariableV1<R> | PortableConstantV1<R> | PortableAssignV1<R> : never);
export interface PortableModuleV1<R extends PortableRevisionV1 = R1> {
  readonly module: { readonly op: "module"; readonly id: string; readonly name: string };
  readonly body: readonly {
    readonly id: string; readonly op: "define"; readonly kind: "function"; readonly name: string;
    readonly modifiers: { readonly export?: true };
    readonly params: readonly { readonly name: string; readonly type: PortablePrimitiveV1 }[];
    readonly returns: PortablePrimitiveV1;
    readonly body: readonly PortableStatementV1<R>[];
  }[];
}
export interface PortableContractV1<R extends PortableRevisionV1 = R1> {
  readonly profile: "portable";
  readonly documentVersion: 1;
  readonly revision: R;
  readonly features: readonly PortableFeatureV1<R>[];
  readonly catalog: Readonly<Record<string, unknown>>;
}
export const portableV1: PortableContractV1;
/** Successor of portableV1 that adds if/else. */
export const portableV1R2: PortableContractV1<"lira.portable.v1.r2">;
/** Successor of portableV1R2 that adds local variables, constants and assignment. */
export const portableV1R3: PortableContractV1<"lira.portable.v1.r3">;
/** Successor of portableV1R3 that adds calls between functions of the module. */
export const portableV1R4: PortableContractV1<"lira.portable.v1.r4">;
export interface PortableSnapshotV1<R extends PortableRevisionV1 = R1> {
  readonly contract: PortableContractV1<R>;
  readonly document: { readonly version: 1; readonly ir: PortableModuleV1<R> };
  readonly features: readonly { readonly keyword: string; readonly path: string }[];
  readonly provenance: {
    readonly input: "source" | "json";
    /** The language of the program in `text`. Paths, spans and links refer to it. */
    readonly language: "lira" | "typescript";
    readonly text: string;
    readonly spans: Readonly<Record<string, Readonly<Span>>>;
    readonly links: readonly Readonly<Link>[];
  };
}
export type PortableAdmissionV1<R extends PortableRevisionV1 = R1> =
  | { readonly ok: true; readonly snapshot: PortableSnapshotV1<R>; readonly issues: readonly Readonly<Issue>[] }
  | { readonly ok: false; readonly snapshot: null; readonly issues: readonly Readonly<Issue>[] };
/** Checked admission to one portable writer contract, r1 unless requested. */
export function preparePortableV1(input: { from: "lira" | "json"; source: string }, options?: {
  documentVersion?: 1; contractRevision?: R1;
}): PortableAdmissionV1<R1>;
export function preparePortableV1<R extends PortableRevisionV1>(input: { from: "lira" | "json"; source: string }, options: {
  documentVersion?: 1; contractRevision: R;
}): PortableAdmissionV1<R>;

export const PLUGIN_API_VERSION: 1;
export type JsonData = null | boolean | number | string | readonly JsonData[] | { readonly [key: string]: JsonData };
export type PortableFeatureV1<R extends PortableRevisionV1 = R1> = "decl.function" | "mod.export" | "stmt.return" | `type.${PortablePrimitiveV1}` |
  `expr.literal.${PortablePrimitiveV1}` | "expr.ref" | `expr.binary.${PortableBinaryOperatorV1}` |
  (R extends SinceR2 ? "stmt.if" : never) | (R extends SinceR3 ? "decl.variable" | "decl.constant" | "stmt.assign" : never) | (R extends SinceR4 ? "expr.call" : never);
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
export interface WriterContext<R extends PortableRevisionV1 = R1> extends PortableSnapshotV1<R> {
  readonly ir: PortableModuleV1<R>;
  readonly symbols: readonly Readonly<SymbolInfo>[];
  readonly issues: readonly Readonly<Issue>[];
  readonly options: JsonData;
  at(path: string): unknown;
  symbolAt(path: string): Readonly<SymbolInfo> | undefined;
}
export interface WriterDefinition<Id extends string = string, R extends PortableRevisionV1 = R1> {
  readonly id: Id;
  /** The one contract this writer reads. It selects the type of the IR. */
  readonly accepts: PortableContractV1<R>;
  readonly supports: readonly PortableFeatureV1<R>[];
  /** Local development default 0.0.0, not a released writer version. */
  readonly version?: string;
  readonly apiVersion?: 1;
  readonly check?: (context: WriterContext<R>) => readonly WriterIssue[] | undefined;
  readonly emit: (context: WriterContext<R>) => WriterOutput;
}
export interface WriterPlugin<Id extends string = string, R extends PortableRevisionV1 = R1> extends WriterDefinition<Id, R> {
  readonly role: "writer";
  readonly version: string;
  readonly apiVersion: 1;
}
/** Trusted synchronous local module writer; no automatic loading or sandbox. */
export function defineWriter<const Id extends string, R extends PortableRevisionV1 = R1>(definition: WriterDefinition<Id, R>): WriterPlugin<Id, R>;
/** A writer for any published contract. */
export type AnyWriterPlugin = { [R in PortableRevisionV1]: WriterPlugin<string, R> }[PortableRevisionV1];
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
  /** Require this contract. Writers for another one are refused. */
  readonly contractRevision?: PortableRevisionV1;
  readonly pluginOptions?: Readonly<Record<string, JsonData>>;
}
export type ScopedIssue = Omit<Issue, "target"> & { target?: string; plugin?: string };
export type ScopedFile = Omit<File, "target"> & { target: string; plugin?: string; contractRevision?: string; module?: string };
export type ScopedResult = Omit<Unit, "issues"> & { issues: ScopedIssue[] } & (
  { ok: true; ir: IR; files: [ScopedFile, ...ScopedFile[]] } |
  { ok: false; ir: IR | null; files: ScopedFile[] });
export function createLira(config?: { readonly plugins?: readonly (AnyWriterPlugin | BuiltinReader)[] }): {
  convert(input: ScopedInput, options: ScopedOptions): ScopedResult;
};
