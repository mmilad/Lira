import http from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const paths = new Set([
  "/playground/index.html", "/playground/app.mjs", "/playground/style.css",
  "/playground/editor.mjs", "/playground/preview.mjs", "/playground/examples.mjs",
  "/tools/lira_parser.mjs", "/tools/emitters.mjs",
  "/tools/lira_registry.mjs", "/tools/lira_registry_runtime.mjs",
]);
const types = { html: "text/html", css: "text/css", mjs: "text/javascript" };

export function playgroundServer() {
  return http.createServer(async (req, res) => {
    const route = req.url.split("?")[0];
    const file = route === "/" ? "/playground/index.html" : route;
    if (!paths.has(file) || !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404).end("Not found");
      return;
    }
    try {
      const body = await readFile(new URL(".." + file, import.meta.url));
      res.writeHead(200, {
        "Content-Type": types[file.split(".").pop()] + "; charset=utf-8",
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
