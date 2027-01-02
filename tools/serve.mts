import http from "node:http";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { relativeMtsSpecifier, rewriteMtsSpecifiers } from "./emit-mts.mts";

if (ts.version !== "5.9.3") throw Error("Lira serve requires TypeScript 5.9.3");

function authoredUrl(file: string) {
  if (file.endsWith(".mjs") || file.endsWith(".mts")) {
    const mts = file.replace(/\.m[jt]s$/, ".mts");
    const mtsUrl = new URL(".." + mts, import.meta.url);
    if (existsSync(fileURLToPath(mtsUrl))) return { url: mtsUrl, transpile: true, name: mts };
  }
  return { url: new URL(".." + file, import.meta.url), transpile: false, name: file };
}

function transpileMts(file: string, source: string) {
  return ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      rewriteRelativeImportExtensions: true,
      verbatimModuleSyntax: true,
    },
  }).outputText;
}

// Serve only the four installed ESM entry points needed by the Python worker.
const lezer = new Map(["python", "common", "lr", "highlight"].map(name =>
  ["/lezer/" + name + ".mjs", "@lezer/" + name]));
async function pythonModule(file: string) {
  const authored = file === "/tools/bidirectional/python.mjs" && existsSync(fileURLToPath(new URL("../tools/bidirectional/python.mts", import.meta.url)));
  const specifier = lezer.get(file);
  const url = specifier ? import.meta.resolve(specifier) : new URL(authored ? "../tools/bidirectional/python.mts" : ".." + file, import.meta.url);
  const source = await readFile(new URL(url), "utf8");
  const code = authored ? transpileMts("tools/bidirectional/python.mts", source) : source;
  const prefix = lezer.has(file) ? "./" : "../../lezer/";
  return code.replace(/from (['"])@lezer\/(python|common|highlight|lr)\1/g, `from "${prefix}$2.mjs"`);
}

const paths = new Set([
  ...lezer.keys(), "/api/python.mjs", "/api/python.mts",
  "/api/index.mjs", "/api/index.mts", "/api/typescript.mjs", "/api/typescript.mts",
  "/api/conversion.mjs", "/api/conversion.mts", "/api/builtin-adapter.mjs", "/api/builtin-adapter.mts",
  "/api/language-registry.mjs", "/api/language-registry.mts", "/api/languages.mjs", "/api/languages.mts",
  "/api/plugin.mjs", "/api/plugin.mts", "/api/plugin-host.mjs", "/api/plugin-host.mts",
  "/api/plugin-contract.mjs", "/api/plugin-contract.mts", "/api/plugin-data.mjs", "/api/plugin-data.mts",
  "/playground/index.html", "/playground/app.mjs", "/playground/style.css", "/playground/favicon.svg",
  "/playground/editor.mjs", "/playground/preview.mjs", "/playground/examples.mjs",
  "/playground/worker.mjs", "/playground/typescript.mjs", "/playground/typescript.mts", "/playground/mts-probe.mjs",
  "/tools/lira_parser.mjs", "/tools/parser-helpers.mjs", "/tools/parser-types.mjs", "/tools/parser-params.mjs", "/tools/parser-tokens.mjs", "/tools/parser-expressions.mjs", "/tools/parser-declarations.mjs", "/tools/parser-attach.mjs", "/tools/parser-flow-lines.mjs", "/tools/parser-stmt-lines.mjs", "/tools/parser-decl-lines.mjs", "/tools/parser-spans.mjs", "/tools/parser-review.mjs", "/tools/lira_semantics.mjs", "/tools/semantics-types.mjs", "/tools/semantics-bindings.mjs", "/tools/semantics-members.mjs", "/tools/semantics-calls.mjs", "/tools/semantics-expr.mjs", "/tools/semantics-stmt.mjs", "/tools/semantics-visit.mjs", "/tools/semantics-pass.mjs", "/tools/semantics/init_order.mjs", "/tools/semantics/flow.mjs", "/tools/emitters.mjs", "/tools/emitter-state.mjs", "/tools/emitter-spelling.mjs", "/tools/emitter-trace.mjs", "/tools/emitter-ts-helpers.mjs", "/tools/emitter-py-helpers.mjs", "/tools/emitter-shared.mjs", "/tools/emitter-ts-expr.mjs", "/tools/emitter-ts-body.mjs", "/tools/emitter-ts.mjs", "/tools/emitter-py-expr.mjs", "/tools/emitter-py.mjs", "/tools/keywords.mjs", "/tools/keywords-walk.mjs", "/tools/keywords-policy.mjs", "/tools/project.mjs", "/tools/project-paths.mjs", "/tools/project-declarations.mjs", "/tools/project-exports.mjs", "/tools/project-links.mjs", "/tools/symbols.mjs",
  "/tools/lira_registry.mjs", "/tools/lira_registry_runtime.mjs", "/tools/lira_registry_vocabulary.mjs", "/tools/lira_registry_modifiers.mjs",
]);
const bidirectional = fileURLToPath(new URL("./bidirectional/", import.meta.url));
function allowed(file: string) {
  if (paths.has(file)) return true;
  const match = /^\/tools\/bidirectional\/([A-Za-z0-9_-]+)\.mjs$/.exec(file);
  if (!match) return false;
  const stem = match[1];
  return readdirSync(bidirectional).some(name => name === stem + ".mjs" || name === stem + ".mts");
}
const types = { html: "text/html", css: "text/css", mjs: "text/javascript", svg: "image/svg+xml" };

async function servedJavaScript(url: URL) {
  const text = await readFile(url, "utf8");
  return relativeMtsSpecifier(text) ? rewriteMtsSpecifiers(text) : text;
}

// Wrap the installed compiler as an ES module for the browser worker.
// Only the same transitive ES2022 library files as the CLI are available.
async function browserPlatform() {
  const { librarySources } = await import("./bidirectional/compiler.mjs");
  const compiler = await readFile(new URL(import.meta.resolve("typescript")), "utf8");
  return compiler + "\nexport { ts };\nconst libs = " + JSON.stringify(librarySources()) +
    ";\nexport const readLib = name => libs[name];\n";
}

export function playgroundServer() {
  let platform;
  return http.createServer(async (req, res) => {
    const route = (req.url ?? "").split("?")[0];
    const file = route === "/" ? "/playground/index.html" : route;
    if (!allowed(file) || !req.method || !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404).end("Not found");
      return;
    }
    try {
      const authored = authoredUrl(file);
      const body = file === "/tools/bidirectional/platform.mjs"
        ? await (platform ??= browserPlatform())
        : lezer.has(file) || file === "/tools/bidirectional/python.mjs" ? await pythonModule(file)
        : authored.transpile ? transpileMts(authored.name, await readFile(authored.url, "utf8"))
        : await servedJavaScript(authored.url);

      const ext = authored.transpile ? "mjs" : file.split(".").pop() ?? "";
      res.writeHead(200, {
        "Content-Type": (types[ext as keyof typeof types] ?? "text/plain") + "; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      }).end(body);
    } catch {
      res.writeHead(500).end("Cannot read playground file");
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = playgroundServer();
  server.on("error", err => {
    console.error(err.message + ". Set PORT to choose another port.");
    process.exitCode = 1;
  });
  server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => {
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : process.env.PORT ?? 4173;
    console.log("Lira playground at http://127.0.0.1:" + port);
  });
}
