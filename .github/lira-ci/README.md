# Manual exact integration (GitHub Actions)

This workflow is installed on main independently of the product. It is
manual-only: select **Lira exact integration** under Actions, choose the
main branch, and enter the full lowercase SHA of a reviewed commit from
this repository. It does not merge, publish, or change branches.

It uses one standard GitHub-hosted Ubuntu runner, with a 25-minute timeout,
read-only repository access, no secrets, and at most one running integration.
No push, pull-request or schedule trigger; no external cache/service.
The infrastructure checkout is the workflow commit on main, and the clean
candidate checkout is separate. Both checkout actions discard credentials. The real runner Git binary is
copied byte-for-byte into an isolated PATH directory to avoid system Node/npm
shadowing the pinned runtime in the strict gate.

The fixed source-only corpus inventory (26 files) and current plus historical
npm locks are SHA-256 pinned in the bootstrap. Every fetched source is verified
against the existing Git blob and available byte/SHA-256 pins. Changes to
these inventories or dependency locks need a separately reviewed CI update.
No upstream corpus is executed. Npm scripts are disabled while installing
dependencies; the product's checked-in tests are then executed as requested.

The runner uses pinned Node 24.22.3, TypeScript 5.9.3 via the lockfile,
Playwright 1.66.1, Python 3.12 and the actual size-bounded hosted
Chrome/Chromium binary.
The strict 15-step gate verifies its own exact tool identities, tracked
contents, pin inventory, fresh package, actual browser, and 49 historical
receipts. SDK conformance separately uses the verified official Linux
Deno 2.9.10 distribution. Both must succeed; the report artifact contains
their results and is retained for seven days. The hosted runner image/Chromium
patch version can evolve and are recorded by the gate. If neither actual
hosted browser satisfies the unchanged 512 MiB tool identity limit, the
bootstrap verifies and uses official Chrome for Testing 161.0.8219.4 (both
archive and executable SHA-256 pinned). Tool paths and byte counts are logged
in the artifact before strict integration. There is no claim of
an independently signed evidence receipt or TypeScript release readiness.

Only dispatch commits whose implementation has already been reviewed; the
candidate's checked-in tests necessarily execute candidate code. Never use
this workflow to test an unreviewed external contributor's SHA. This manual
workflow must exist on the default branch to be dispatchable. Mirror these
same infrastructure files to develop via a separate infra-only PR to prevent
branch drift, not by promoting unreviewed product code into main.
