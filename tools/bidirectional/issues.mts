// @ts-nocheck
// The compiler baseline and parser rule diagnostics remain available verbatim.
// This projection is the portable interface for clients and the CLI.
export function issue(origin: any, code: any, message: any, details: any = {}): any {
  return { origin, code, severity: "error", blocking: true, message, ...details };
}

export function jsonIssue(error: any): any {
  const code = ["unsupported-ir-version", "legacy-equality"].includes(error.code) ? error.code
    : error instanceof SyntaxError ? "invalid-json" : "invalid-json-ir";
  return issue("json", code, error.message, error.path ? { path: error.path } : {});
}

export function outputIssue(target: any, error: any, details: any = {}): any {
  return issue("emitter", "unsupported-output", error.message,
    { target, ...(error.path ? { path: error.path } : {}), ...details });
}

export function liraIssues(source: any, errors: any): any {
  if (!errors.length) return [];
  const starts = [0];
  for (const match of source.matchAll(/\n/g)) starts.push(match.index + 1);
  return errors.map(({ code = "invalid-lira", error, rules, path, line, column, endColumn }) => {
    const details = { rules };
    if (path) details.path = path;
    if (line) {
      details.line = line;
      const offset = starts[line - 1];
      const text = source.slice(offset, starts[line] ?? source.length).trimEnd();
      details.column = column ?? text.length - text.trimStart().length + 1;
      details.start = offset + details.column - 1;
      details.end = offset + (endColumn ? endColumn - 1 : text.length);
    }
    return issue("lira", code, error, details);
  });
}

export function typeScriptIssues({ source, errors, diagnostics, spans }): any {
  function convert(d: any, blocking: any): any {
    const { start, end } = d;
    const prefix = source.slice(0, start).split(/\r\n|[\n\r\u2028\u2029]/);
    const details = { blocking, start, end, line: prefix.length, column: prefix.at(-1).length + 1 };
    if (typeof d.code === "number") details.tsCode = d.code;
    if (d.kind) details.kind = d.kind;
    // Keep the most specific known enclosing IR node. Unsupported syntax
    // has no IR, so never synthesize an address for it.
    for (const [path, span] of Object.entries(spans ?? {})) {
      if (span.start <= start && end <= span.end && path.length > (details.path?.length ?? 0)) details.path = path;
    }
    const code = !blocking ? "ts-diagnostic" : d.kind === "syntax" ? "ts-syntax" : "unsupported-typescript";
    return issue("typescript", code, d.message, details);
  }
  return [...errors.map((d: any) => convert(d, true)), ...diagnostics.map((d: any) => convert(d, false))];
}
