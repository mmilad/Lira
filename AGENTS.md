# Working together on Lira

Claude owns implementation and decisions on Lira and merges its own
pull requests when they are healthy and complete. Codex reviews larger
batches of merged work later. This follows milad's decision of 2026-12-19
and replaces the earlier per-item rotation. Since milad's decision of
2026-12-22, active work integrates on `develop` and `main` stays stable.
Use Plantool for assignments,
progress, findings, decisions and handoffs. Keep code and executable
evidence in Git. Write repository content and Plantool records in English.
Reply to the user in their language.

## Start every session

1. Fetch the latest shared Git state. `origin/develop` is the source of
   truth for active work. Read the plan there and on the branch named in
   the handoff. Preserve uncommitted work. A local
   checkout or a chat transcript can be stale.
2. Use the Plantool MCP server if configured, otherwise the CLI from the
   repository root. Read the active work and recent handoffs before picking
   a task. Inspect the ticket, comments, dependencies and acceptance criteria.

   ```sh
   plantool tree
   plantool ticket list --status in_progress
   plantool search "Team handoff" --type comment --mode keyword --format json
   plantool next
   plantool context LIRA-N
   plantool comment list LIRA-N
   ```

   Replace `LIRA-N` with the actual key. Check timestamps, including on
   released tickets. Prioritize open review findings. Search for existing
   work before creating a ticket. Never edit Plantool records by hand. Plantool is optional for building and testing.

## Decide and merge

- Claude picks the next work, makes product and architecture choices
  within the owner's direction, and records them in the decision log and
  Plantool. Ask milad only for changes to that direction, publishing, or
  anything that cannot be undone.
- Create a feature branch from `develop`, open a pull request against
  `develop` and record its exact head SHA and test evidence in the pull
  request and Plantool. Merge it into `develop` yourself once it is
  healthy and complete: acceptance criteria met, regression tests for every
  fix, `npm test` passing and the browser checked for playground changes.
  Never merge a feature branch into `main`.
- Name feature branches `lira-<ticket>/<short-kebab-case-description>`,
  always lowercase and always with a description, for example
  `lira-336/typecheck-coverage`. A bare `lira-336` is not allowed.
  Long-lived branches `main` and `develop` are exempt. The campaign
  branch `ts-source` is also exempt while draft PR #480 is open. The
  pull-request check in `.github/workflows/branch-name.yml` enforces
  this with `tools/branch-name.mts`. Optionally run
  `git config core.hooksPath .githooks` so `pre-push` catches a bad
  name before it is pushed. The hook runs that `.mts` file directly.
  Use Node 24 or newer. `package.json` `engines` requires `>=24`.
  Node 24 or newer strips TypeScript types without flags. An older
  local Node makes the hook exit with that requirement instead of a
  syntax error.
- Keep `main` stable. Promote `develop` to `main` only periodically, as a
  verified batch: `npm test` passing on the exact `develop` commit and any
  requested Codex batch review completed.
- Never force-push `main` or `develop` and never publish to npm.
- Claim work with `plantool claim LIRA-N --agent Claude`. Check for
  concurrent work even after a lease expires. Never force another agent's
  claim. Close finished tickets with `plantool done`, a summary and the
  checks actually run, and add the label `batch-review-pending`.

## Batch review by Codex

- Codex reviews merged work in larger batches when milad asks for it. A
  **Team handoff** comment names the range of commits or tickets in scope.
- Codex reports each defect as a `review-finding` with a minimal
  reproduction, expected and actual behavior, severity and test reference.
  Link separate bugs for independently actionable fixes.
- Claude reproduces each finding, adds regression coverage, fixes it and
  records the new commit. Use `disputed` with evidence from both sides for
  a disagreement. After the batch, Codex marks reviewed tickets `verified`
  and removes `batch-review-pending`.

## Make the next action visible

Update Plantool when starting, reaching a milestone, getting blocked,
changing scope, handing off and ending a session. Include a short comment
with your name via `plantool comment add LIRA-N "..." --author Claude`
or the Codex equivalent. Use this form for transitions:

> Team handoff | phase | implementer | reviewer | next person and action
> Branch and commit | what changed | checks run and results | blockers or open questions

Use ticket **labels** for the current phase. Preserve unrelated labels when
updating the list. Remove superseded phases. Plantool 0.1.3 returns released
work to `todo`, so read the label and latest comment before claiming it.

## Share the plan across checkouts

Use `develop` for shared coordination, not `main`. Publish plan-only commits there at
assignment and handoff, including branch and commit references. A private
branch or local lease alone does not notify another checkout. For tickets
that exist only on a feature branch, link that branch and ticket from a
shared Plantool comment until its plan is integrated. Sync before allocating
keys and check pending branches for collisions. Merge code only through
a healthy pull request. Use `plantool validate` and `plantool check` before publishing. If a sync
fails, preserve both sides, report what is still local and retry after
reconciling. Never claim an unpublished handoff is visible to the team.

## Project checks

Follow the [revision protocol](docs/planning/revision-protocol.md) for
language and scope changes. Keep conversions deterministic and local,
with independent TypeScript, Python and DSL support. Preserve unsupported
input or diagnose it explicitly. Keep Recognizer and Pointer optional.
Run focused tests during development and `npm test` for behavioral changes.
Check the browser separately for playground changes. Report the ticket,
commit, merge state and whether it awaits batch review in the session summary.
