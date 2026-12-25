import type { Issue, Span, Link } from "./index.mjs";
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
  readonly features: readonly string[];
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
/** Contract-only admission; no external writer lifecycle yet. */
export function preparePortableV1(input: { from: "lira" | "json"; source: string }, options?: {
  documentVersion?: 1; contractRevision?: "lira.portable.v1.r1";
}): PortableAdmissionV1;
