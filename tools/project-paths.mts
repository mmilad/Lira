// Path and diagnostic helpers for virtual project resolution.
const EXTENSIONS = { ".lira": "lira", ".ts": "ts", ".mts": "ts", ".py": "py" };
export const DECLARATION_RESOLUTION = "NodeNext-declarations";
export const languageOf = (file: any,declarationMode: any=false) => declarationMode && file.endsWith(".cts") ? "ts" : Object.entries(EXTENSIONS).find(([ext]: any) => file.endsWith(ext))?.[1];
export const declarationFile = (file: any) => /\.d\.(?:ts|mts|cts)$/.test(file??"");

export function problem(file: any, code: any, message: any, extra: any = {}): any {
  return { origin: "api", code, severity: "error", blocking: extra.blocking ?? true, message, file,
    ...Object.fromEntries(Object.entries(extra).filter(([k]: any) => k !== "blocking")) };
}

// POSIX-normalize a project-relative path; null if it leaves the project.
export function normalize(path: any): any {
  const parts: any[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(part);
  }
  return parts.join("/");
}

export const dirname = (file: any) => file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
