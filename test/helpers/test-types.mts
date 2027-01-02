// Shared test types. Converted tests derive these instead of annotating ad hoc.
import type { File, Parsed, Project, ProjectIssue, Result, Span, Target } from "../../api/index.mts";
import type ts from "typescript";

export type { File, Parsed, Project, ProjectIssue, Result, Span, Target };
export type { Issue } from "../../api/index.mts";
export type ConvertResult = Result;

export interface AuthoredDiagnostic {
  code: number;
  message: string;
  text: string;
  start: number;
  end: number;
}

export interface AuthoredUnit {
  source: string;
  mode: string;
  file: ts.SourceFile;
  checker: ts.TypeChecker;
  syntax: AuthoredDiagnostic[];
  semantic: AuthoredDiagnostic[] | null;
  nodes: ts.Node[];
}

export interface Utf16Span {
  start: number;
  end: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}
