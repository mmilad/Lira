import type { NativeCompilerOptions } from "../../api/typescript.mts";

export interface MatrixCase {
  id: string;
  cases: string[];
  source: string;
  kinds: string[];
  sourceTrivia?: "preserve";
  opaque?: boolean;
}

export interface MatrixProject {
  id: string;
  cases: string[];
  entry: string;
  sources: Record<string, string>;
  metadata?: Record<string, string>;
  compiler?: Partial<NativeCompilerOptions>;
  resolution?: "NodeNext-declarations";
  diagnostics: number[];
  bindings: Record<string, unknown>[];
}

export interface MatrixJsonCase {
  id: string;
  cases: string[];
  text: string;
  nativeSource?: string;
  version?: number;
  code?: string;
  refused?: boolean;
}

export const cases: MatrixCase[];
export const projects: MatrixProject[];
export const jsonCases: MatrixJsonCase[];
