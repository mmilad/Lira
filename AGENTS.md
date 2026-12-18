# Working together on Lira

Codex and Claude share implementation and independent review. Use Plantool
for assignments, progress, findings, decisions and handoffs. Keep code and
executable evidence in Git. Write repository content and Plantool records
in English. Reply to the user in their language.

## Start every session

1. Fetch the latest shared Git state. Read the plan on `origin/main` and
   the branch named in the handoff. Preserve uncommitted work. A local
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
   released tickets. Prioritize a pending review or correction assigned to
   you. Search for existing work before creating a ticket. Never edit
   Plantool records by hand. Plantool is optional for building and testing.

## Rotate by work item

- At the start of an independent task or agreed group of related tickets,
  swap the previous pair's roles. The previous reviewer implements and the
  previous implementer reviews. Record the pair and scope in a **Team handoff**
  comment before coding. Use the latest recorded assignment, including work
  still under review. Explicit user assignments take precedence.
- Keep the pair through fixes and rechecks. Parallel work is fine on separate
  tickets with disjoint files. Coordinate any overlap first. If one agent
  is unavailable, record a reassignment or leave the review pending.
  Anyone who wrote the fix needs someone else to verify it.
- Claim only ready work under your own name with `plantool claim LIRA-N
  --agent Codex` or the Claude equivalent. Check for concurrent work even
  after a lease expires. Never force another agent's claim.

## Make the next action visible

Update Plantool when starting, reaching a milestone, getting blocked,
changing scope, handing off and ending a session. Include a short comment
with your name via `plantool comment add LIRA-N "..." --author Codex`
or the Claude equivalent. Use this form for transitions:

> Team handoff | phase | implementer | reviewer | next person and action
> Branch and commit | what changed | checks run and results | blockers or open questions

Use ticket **labels** for the current phase. Preserve unrelated labels when
updating the list. Remove superseded phases. Plantool 0.1.3 returns released
work to `todo`, so read the label and latest comment before claiming it.

1. **Implementer** — Commit a focused change with its ticket key. Run the
   relevant checks. Publish the branch and exact commit for review. Set
   `review-requested`, post the handoff and release your claim with
   `plantool release LIRA-N --agent NAME`. Leave the ticket open.
2. **Reviewer** — Claim the review, inspect the diff and independently test
   the named commit against acceptance criteria. Record what you actually
   ran, including skips. For a defect, use `review-finding`, give a minimal
   reproduction, expected and actual behavior, severity and test reference.
   Link separate bugs for independently actionable fixes. Hand back to
   the implementer and release the claim.
3. **Implementer** — Reproduce, add regression coverage, fix and report
   the new commit. Set `needs-verification` and release to the reviewer.
   For a disagreement use `disputed` and document both positions with
   evidence. Use `decision-needed` for a product or architecture choice
   requiring the owner. Record the decision before resuming dependent work.
4. **Reviewer** — Recheck the latest changes and relevant regressions.
   Only after acceptance criteria pass and blocking findings are resolved,
   set `verified` and use `plantool done` with your own name, a summary
   and verification evidence. Record whether the commit is merged or
   still on a branch. Name the next pair. Recheck subsequent changes.

## Share the plan across checkouts

Use `main` for shared coordination. Publish plan-only commits there at
assignment and handoff, including branch and commit references. A private
branch or local lease alone does not notify another checkout. For tickets
that exist only on a feature branch, link that branch and ticket from a
shared Plantool comment until its plan is integrated. Sync before allocating
keys and check pending branches for collisions. Keep unreviewed code separate.
Use `plantool validate` and `plantool check` before publishing. If a sync
fails, preserve both sides, report what is still local and retry after
reconciling. Never claim an unpublished handoff is visible to the team.

## Project checks

Follow the [revision protocol](docs/planning/revision-protocol.md) for
language and scope changes. Keep conversions deterministic and local,
with independent TypeScript, Python and DSL support. Preserve unsupported
input or diagnose it explicitly. Keep Recognizer and Pointer optional.
Run focused tests during development and `npm test` for behavioral changes.
Check the browser separately for playground changes. Report the ticket,
commit, verification state and next owner in the session summary.
