import http from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { relativeMtsSpecifier, rewriteDeclarationSpecifiers } from "./emit-mts.mjs";

if (ts.version !== "5.9.3") throw Error("Lira serve requires TypeScript 5.9.3");

function authoredUrl(file) {
  if (file.endsWith(".mjs") || file.endsWith(".mts")) {
    const mts = file.replace(/\.m[jt]s$/, ".mts");
    const mtsUrl = new URL(".." + mts, import.meta.url);
    if (existsSync(fileURLToPath(mtsUrl))) return { url: mtsUrl, transpile: true, name: mts };
  }
  return { url: new URL(".." + file, import.meta.url), transpile: false, name: file };
}

function transpileMts(file, source) {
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
async function pythonModule(file) {
  const url = lezer.has(file) ? import.meta.resolve(lezer.get(file)) : new URL(".." + file, import.meta.url);
  const code = await readFile(new URL(url), "utf8");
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
  ...["index", "compiler", "platform", "equal", "import", "inspect", "value", "binding-leaves", "issues", "dsl", "python", "native-project", "native-type-literals", "module-spelling", "ts-syntax-kind", "ts-source-trivia", "ts-trivia-preserve", "native-projections", "ts-lexical-evidence", "ts-type-spelling", "ts-type-read-context", "project-map-admission", "reader-helpers", "reader-types"]
    .map(name => "/tools/bidirectional/" + name + ".mjs"),
  "/tools/lira_parser.mjs", "/tools/lira_semantics.mjs", "/tools/semantics/init_order.mjs", "/tools/semantics/flow.mjs", "/tools/emitters.mjs", "/tools/keywords.mjs", "/tools/project.mjs", "/tools/symbols.mjs",
  "/tools/lira_registry.mjs", "/tools/lira_registry_runtime.mjs",
]);
const types = { html: "text/html", css: "text/css", mjs: "text/javascript", svg: "image/svg+xml" };

async function servedJavaScript(url) {
  const text = await readFile(url, "utf8");
  return relativeMtsSpecifier(text) ? rewriteDeclarationSpecifiers(text) : text;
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
    const route = req.url.split("?")[0];
    const file = route === "/" ? "/playground/index.html" : route;
    if (!paths.has(file) || !["GET", "HEAD"].includes(req.method)) {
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

      const ext = authored.transpile ? "mjs" : file.split(".").pop();
      res.writeHead(200, {
        "Content-Type": types[ext] + "; charset=utf-8",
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
    console.log("Lira playground at http://127.0.0.1:" + server.address().port);
  });
}
