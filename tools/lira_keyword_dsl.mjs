#!/usr/bin/env node
// Compatibility CLI and re-export. The verification manifest pins
// `node tools/lira_keyword_dsl.mjs check`, and pinned fixture
// test/bidirectional/core.test.mjs still imports this path.
// Authored source is tools/lira_keyword_dsl.mts.
export { reviewSource, normalizeIr, parseExpression, main } from "./lira_keyword_dsl.mts";
import { main } from "./lira_keyword_dsl.mts";
import path from "node:path";
import { fileURLToPath } from "node:url";
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
