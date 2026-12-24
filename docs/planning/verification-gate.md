# Strict integration execution gate (LIRA-163)

Development `npm test` remains permissive; integration must use `npm run verify:integration -- <exact 40-character HEAD SHA>` on a dedicated clean checkout with all real offline prerequisites present. This runs the fixed existing commands, never requests upstream source, never invokes a caller-supplied command, and does not replace independent review or the TypeScript readiness evaluator.

Set only the following explicit path roles (absolute, canonical local paths; no links/junctions, roots or paths inside the checkout):

| Key | Required local input |
| --- | --- |
| `LIRA_VERIFY_GIT` | Trusted installed `git`/`git.exe` executable |
| `LIRA_VERIFY_PYTHON3` | Actual CPython `python3` executable used by existing tests |
| `LIRA_VERIFY_PLAYWRIGHT` | Trusted installed Playwright `node_modules` root |
| `LIRA_CHROMIUM` | Explicit installed Chrome/Chromium executable |
| `LIRA_FROZEN_CACHE` | Existing verified three-slice/six-file source and license cache |
| `LIRA_REAL_CLOSED_CACHE` | Existing verified date-fns closure, metadata and license |
| `LIRA_TYPE_FEST_CACHE` | Existing verified type-fest closure, metadata and both licenses |
| `LIRA_HISTORICAL_NPM_CACHE` | Existing immutable historical five content-addressed dependency tarballs |
| `LIRA_VERIFY_NPM_CACHE` | Existing offline npm cache containing the five current lockfile tarballs, may equal historical cache |
| `LIRA_VERIFY_REPORT_DIR` | Existing directory outside checkout and cache roots; receives a newly allocated report subdirectory |

Use a trusted Node 24 installation with its fixed npm CLI and installed dependencies (`typescript` 5.9.3). The gate checks actual Python resolution, Playwright module identity and browser executable digest; real Chromium execution is mandatory, not inferred from installed packages. Start from a clean trusted invocation: Node may process ambient `NODE_OPTIONS` before this program can reject it. Trust the OS, local binaries, Git/npm repository configuration and installed node_modules. The Windows gate supports the canonical C:\Windows System32 cmd.exe and rejects conflicting root/shell overrides; caller PATH/PATHEXT are not inherited. No ambient `NODE_OPTIONS`, arbitrary test names or arbitrary subprocess arguments are accepted. Child environments are rebuilt from fixed local platform roles with offline npm config and no dependency-install hooks; the gate itself does not install dependencies or populate caches. Existing package/historical tests only perform their bounded offline disposable installations. External source is read as pinned data, not executed.

The exact HEAD/tree, staged index, all tracked raw bytes, hidden index flags and ignored extra executable/fixture files are checked before/after each fixed step. All designated corpus sources/licenses/metadata and current/historical content-addressed npm tarballs are verified and compared repeatedly, independently of optional test registration. Full npm test and installed package output must contain real TAP suite summaries with no skips, cancellations, failures or TODOs and every fixed actual Chromium/frozen/real-cache/category test registered and passed. Required direct measures cover frozen six, authored closed three positive/three negative, both actual real closure CLIs, manifest version 11 all 49 exact fixed receipts (including two cache modes and historical reader), matrix lint/report/ready expected exit 1, P0 lint/report and concept lint/report. The allowlist mapping digest is fixed; a reviewed successor changing this contract must update the gate intentionally. The release readiness remains false/null.

The local report directory contains `report.json` and bounded per-step stdout/stderr logs (local logs can contain local paths; the report does not include them). The report records exact commit/tree, tool and pinned-input digests, per-step elapsed time, expected/observed exit, mode, observed counts and output digests. A missing/failed/changed input aborts remaining steps; a failed step cannot be interpreted as a complete result. The report is execution-only, not a proof of semantic completeness or cryptographic review. Raw byte and HEAD checks are point-in-time observations; do not modify the checkout/caches concurrently. This is not an OS/network sandbox or protection against hostile local binaries, npm installations, malicious source, environment races or a party able to rewrite the report. Independent review of the exact candidate remains required.