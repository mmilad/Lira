// Compatibility re-export and CLI. The verification gate still runs
// tools/language-feature-inventory.mjs, and the variant review file list still
// names that path. Authored source is tools/language-feature-inventory.mts.
export { readInventory, validateInventory, reportInventory, main } from "./language-feature-inventory.mts";
import { main } from "./language-feature-inventory.mts";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
