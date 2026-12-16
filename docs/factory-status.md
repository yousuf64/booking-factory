# Factory status

The state of the agentic software factory POC: what's built, what's decided, what's been proven, and what's next. **Update this file at the end of each piece of work.**

_Last updated: 2026-12-16 (slice 2 done end to end: brief #9 → 6 planned tickets, #13–#18)_

## In one paragraph

A ticket labeled `factory:ready` is implemented by a **coder** agent, checked by CI, reviewed by a **reviewer** agent, and merged by a person. Agents run as Claude Code on GitHub Actions under their own GitHub App identities. A **router** turns GitHub events into agent runs (event-driven, "approach B"); agents never start each other. A local, read-only **console** shows what needs a person, what ran and why.

## Where things are

| What | Where |
|---|---|
| Factory design (events, labels, records, identities) | [`.factory/contract.md`](../.factory/contract.md) |
| Router rules | [`.factory/scripts/route.sh`](../.factory/scripts/route.sh), [`factory-route.yml`](../.github/workflows/factory-route.yml) |
| Agent runner, watchdog | [`factory-agent.yml`](../.github/workflows/factory-agent.yml), [`factory-watchdog.yml`](../.github/workflows/factory-watchdog.yml) |
| Roles (prompt + config) | [`.claude/agents/coder.md`](../.claude/agents/coder.md), [`.claude/agents/reviewer.md`](../.claude/agents/reviewer.md) |
| Bot identity setup | [`docs/factory-setup.md`](factory-setup.md) |
| Hardening backlog (parked) | [`docs/factory-hardening.md`](factory-hardening.md) |
| Console | [`tools/console/`](../tools/console/README.md) |
| UI design canvas | https://claude.ai/artifact/SPkdrCuLFZbmkcaMr2uBBf |
| Day-1 spike (throwaway) | https://github.com/yousuf64/factory-spike |

## Roadmap

| # | Piece | Status |
|---|---|---|
| 0 | Day-1 spike: subscription auth, bot chaining, session resume across runners, cache scope, artifacts | ✅ Done, all 5 passed |
| 1a | Demo app scaffold, conventions (`CLAUDE.md`), ADR-001..003, contract v0, CI | ✅ Done |
| 1b | Orchestrated loop v0 (coder → reviewer chained by the runner) | ✅ Done, then replaced by 1d |
| 1c | Role config in agent frontmatter, read from `main` only | ✅ Done |
| 1d | **Approach B:** per-role bot identities, event-driven router, fact check, guard, watchdog, contract v1 | ✅ Live on `main` |
| 1e | Slice-1 test matrix | 🟡 13 of 16 behaviours proven (see below) |
| 1f | Console: Overview, Board, Runs, run detail, ticket timeline; live and demo modes | ✅ Done |
| H | Hardening groups 1–3 | ⏸ Parked; **group 1 is required before running more tickets**. M1 + H4 done early (needed for a public repo) |
| P | Make the repo public → free branch protection | ✅ Public; fork PR workflows need approval; `main` protected |
| 3 | First three tickets shipped: #3 cancel (PR #4), #5 create (PR #6), #7 count per room (PR #8) | ✅ Merged into `main` |
| 2 | Slice 2: brief → spec agent (questions to a person) → architect (ADRs, human gate) → planner (tickets) | ✅ Brief #9 → spec, ADR-004..006, plan → tickets #13–#18 (`factory:planned`) |
| 2c | Console: "your turn" (Needs you list, Board chips, page banner), Briefs lane, brief page with documents and its tickets | ✅ Checked live on #9 |

## Test matrix (slice 1, on real tickets)

| Behaviour | Status | Evidence |
|---|---|---|
| Ready label → coder → PR → CI → reviewer → approved | ✅ | #3 → PR #4, #5 → PR #6 |
| Separate bot identities; real approvals | ✅ | PR #4 (coder bot author, reviewer bot approval) |
| A person's Request changes → coder fixes → re-review | ✅ | PR #6 (concurrency test round) |
| Session resume (coder and reviewer) | ✅ | #5 round 2 runs, both `resumed` |
| Approval pinned to the reviewed commit | ✅ | PR #6 approvals on `7f2f95c`, then `f14fa93`, then `9d5a05d` |
| A person's push → CI → review | ✅ | #5, commit `9d5a05d` |
| Instruction conflicting with an ADR is surfaced, not followed | ✅ | #7 → PR #8 ("Deviation from the ticket") |
| Failure path: stop recorded, `needs-human`, comment | ✅ | #3 first attempt (app not installed) |
| Guard check clean on normal work | ✅ | all v1 coder runs |
| **Reviewer bot requests changes → coder round 2** | ⬜ | agents haven't produced a blocking finding yet |
| **CI red on a coder commit → CI-fix run (max 2)** | ⬜ | |
| **Round-3 limit → `needs-human`** | ⬜ | |
| Watchdog flags a run that died early | ✅ | Ticket #1, runs started by hand. **Normal cancel** during `npm ci` (`49709247523`): the run's `always()` steps still ran, so it flagged and recorded itself (`error`) and the watchdog correctly did nothing. **Force-cancel** (`49709460042`, like a lost runner): no record, and the watchdog flagged #1 itself. |
| Merge conflicts between factory PRs, fixed by the coder | ✅ | **Semantic** conflict: after #4 merged, #6 merged *cleanly* but broke `main` (found locally; now blocked by "require up to date"); `/code merge main…` → coder fixed `cancel-booking.test.ts`. **Git** conflict: #8 after #6 merged; `/code` → coder resolved it (`67bfd83`). Both re-reviewed on up-to-date code, then merged by a person. |
| Permission check (M1) on real runs | ✅ | `/code` on PRs #6 and #8 passed the write-permission lookup with the workflow token |
| Unknown slash command gets a reply | ✅ | `/foo` on PR #2 → "`/foo` isn't a factory command…", no agent run. The first two tries failed to post: commenting on a PR needs `pull-requests: write` (GraphQL and REST alike), fixed in `0206d20`. |

## Slice 2 (briefs)

How it works: a person labels an issue `factory:brief` → **spec** asks questions on the brief (at most 2 rounds), then writes `docs/specs/brief-<n>.md` and opens one design PR on `factory/brief-<n>` → **you approve** → **architect** adds ADRs and an Architecture section → **you approve** → **planner** writes `docs/plans/brief-<n>.md` → **you merge** → `factory-plan.yml` creates the tickets (`factory:planned`) → you mark them `factory:ready`. Details in the contract (v2).

| Behaviour | Status | Evidence |
|---|---|---|
| Router rules for briefs (labels, answers, approvals as gates, early approval, stale approval, commands on briefs, comments past the spec) and slice-1 regressions | ✅ Local | 30 cases with a stubbed `gh` |
| Plan check and ticket creation (validation, dependencies, no duplicates on re-run) | ✅ Local | stubbed `gh`; found and fixed two parsing bugs |
| Guard allowlist per role, `..` paths blocked | ✅ Local | hook tests |
| Designer app missing → stop recorded as `setup`, brief flagged | ✅ | #9 first run (app not yet installed) |
| Brief → spec asks questions, `needs-answers`, console says "Answer" | ✅ | #9: 1 question round, 7 turns |
| Answer → spec + design PR, `needs-approval`, console says "Review the spec" | ✅ | #9: "defaults are fine" → spec r2, resumed session, 5 turns, 76 s → PR #10 (12 requirements, 19 examples) |
| Spec approved → architect | ✅ | #9: approval on PR #10 → architect r1 → 3 ADRs (004–006) + Architecture section |
| **Design PR merged before the plan** | ⚠️ Found a flaw | PR #10 was approvable *and* mergeable after the spec stage; merging it left the architect's ADRs on a branch with no PR (`no_pr`). Fixed: required `design-gate` check, and architect/planner open a missing design PR (PR #12, opened by the designer bot) |
| Architecture approved → planner → plan, `design-gate` turns green | ✅ | #9: planner r1, 10 turns, 74 s → 6 tickets (T1–T6) in `docs/plans/brief-9.md` |
| Guard check on design roles | ⚠️ Found a bug | The planner was stopped as `guard_violation` for the architect's ADRs on the same branch. Fixed (`6f0c154`): roles with `write_paths` are judged on their own non-merge commits in the run |
| Comment on a brief past the questions → reply | ✅ | #9 |
| Early approval (stage hasn't pushed) → reply, nothing starts | ⬜ | |
| Request changes on the design PR → same role revises | ⬜ | |
| Plan approved → merged → tickets created with dependencies | ✅ | PR #12 merged → `factory-plan.yml` created #13–#18 in 20 s, *Depends on* lines correct (e.g. #16 → #13, #15); brief → `factory:planned` |
| Design branch brought up to date by the designer bot | ✅ | #9 planner r2 merged `main` so the person's approval counted (last-push rule); first exposed a second guard-check bug, fixed in `17cb912` |
| Planned tickets → coder → merged (needs hardening group 1 first) | ⬜ | |

Demo brief: **"Let people book recurring meetings."**

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-15 | Greenfield POC (factory builds an app from a brief) | The use case to prove |
| 2026-12-15 | Runtime: GitHub Actions + `claude-code-action` | Fits how teams already work; no extra infrastructure |
| 2026-12-15 | **Claude subscription token for the POC only**; API key (or gh-aw + Copilot) beyond it | Subscription terms target ordinary individual use |
| 2026-12-15 | No usage budget, no global concurrency cap in the POC (one agent per ticket at a time) | Keep the POC simple |
| 2026-12-15 | Per-role sessions via the Actions cache; every agent run routed through `main` | Sessions must share one cache scope (spike U4) |
| 2026-12-15 | Role prompts and config come from `main` only, never the PR branch | The coder writes the branch |
| 2026-12-15 | Agents report, code moves state: structured output for checks and records, never for chaining | Keeps transitions deterministic and safe from prompt injection |
| 2026-12-15 | **Approach B**: event-driven router with a bot identity per role (over C, runner-writes) | Real approvals, least privilege, people and agents treated alike; C deferred for simplicity |
| 2026-12-15 | Keep the router (thin rules engine + dispatch hop) | Needed for session cache scope and one readable event table |
| 2026-12-15 | Console: local, Next.js, read-only, almost stateless, refresh-based (button + interval) | No hosting, no stored state, user's own GitHub access |
| 2026-12-16 | Hardening findings parked; work on the console | User's call; group 1 still gates more agent tickets |
| 2026-12-16 | Track factory status in this file only (no GitHub issues for factory work) | User's call |
| 2026-12-16 | **Branch protection on `main`**: PR required, 1 approval from someone with write access (bots' approvals don't count), stale approvals dismissed, last-push approval, CI `checks` + `e2e` required and branch up to date, no force push/deletion; **not enforced for admins** | Bots can't push to or merge into `main`; closes the stale-CI gap; admin (the user) keeps an emergency path |
| 2026-12-16 | Guard check compares the branch's **diff against `main`**, not before/after the run | Merging `main` into a branch brought in `main`'s own workflow changes and falsely flagged two coder runs (#5 r2, #7 r1) |
| 2026-12-16 | Router **replies** when a slash command on a factory ticket isn't one (`/coder` → "isn't a factory command"); no suggestions | A typo shouldn't fail silently; kept simple on purpose |
| 2026-12-16 | **Slice 2 design: one design PR per brief**; spec, architect and planner write files into it; a person's PR approval is the gate between stages; merging creates the tickets | Reuses slice 1's mechanics (branches, reviews, branch protection, router, sessions); every design decision is reviewable as a diff |
| 2026-12-16 | **Tickets are created by a script from the merged plan file**, not by the planner agent | Exactly what the person approved gets created; agents report, code moves state |
| 2026-12-16 | **One designer app** for spec, architect and planner | No design role approves anything, so separate identities would only add setup |
| 2026-12-16 | Design roles get a **write allowlist** (guard hook + diff check), no npm, Bash limited to git/gh | Least privilege from the start (part of hardening group 1's tool narrowing) |
| 2026-12-16 | Slice 2 can run before hardening group 1; **planned tickets wait for group 1** before being marked ready | Design roles never run code; the coder does |
| 2026-12-16 | **Merge gate for design PRs** (required check `design-gate`: no merge until the plan is in and valid), kept one design PR per brief | An approval satisfied branch protection, so the design PR could be merged after the first stage (#10). The user chose the gate over one PR per stage |
| 2026-12-16 | **Design PRs must be opened by the designer bot**, never a person | A person can't approve their own PR, and their approval is both the stage gate and the merge requirement |
| 2026-12-16 | **"Your turn" is a label** (`needs-answers`, `needs-approval`, plus existing `approved`, `needs-human`); one console function derives what to do from them | GitHub and the console agree; a brief never waits silently |
| 2026-12-16 | Comments on a brief after the questions get a **reply** pointing to Request changes on the design PR | One clear way to steer each stage; nothing ignored silently |
| 2026-12-16 | Router gets **`pull-requests: write`** | Needed to reply on PRs; safe because workflow tokens may not approve PRs in this repo (checked) and router code is read from `main` only |
| 2026-12-16 | **Make the repo public** to get branch protection without GitHub Pro; first fix M1 (write permission for person-driven actions) and H4 (ignore fork PRs), and scan for secrets | Public exposes reviews/forks to anyone; secrets scan of git history, 41 artifacts, 68 run logs: clean |

## Open items

- **Merged tickets keep their factory labels** (#3, #5, #7 closed but still `factory:approved`): no merge/close handling yet (hardening M6). Set `factory:done` and clear stage labels on merge.
- **Updating a PR's branch yourself blocks your own approval** (last-push approval rule): a bot must bring factory PRs up to date. Done by hand for #9 (planner r2); the "update open PRs when `main` moves" rule below should do it for all factory and design PRs.
- **Every push to `main` makes open factory PRs out of date** (required by branch protection, which is right). Bringing them up to date is manual (*Update branch* or `/code merge main…`); a router rule that updates open factory PRs when `main` moves would remove this churn.
- **Merging needs a person's approval** on top of the reviewer bot's: `factory:approved` = reviewer bot approved, your turn to review, approve and merge.
- **PR #2** (ticket #1, from the old orchestrated model) is still open: merge or close it. It now also carries the check comments and three test runs.
- A reviewer sent to a commit it already reviewed (only possible via `/review`) may report without submitting a review, which is flagged as `no_review`. Seen during the watchdog check; harmless, but `/review` on an unchanged commit should probably be a no-op.
- **Compound Bash commands** are denied by the coder's allow list and waste turns (seen in the console).
- Console: `npm run dev` hasn't been tried outside the preview sandbox; first live load of a ticket timeline takes ~10–15 s.

## Next

1. **Hardening group 1 before marking #13–#18 ready** (they go to the coder). Start with #13 and #14 (no dependencies, can run in parallel).
2. Hardening group 1 (tool narrowing, reviewer isolation, guard as a required CI job, `needs-human` as a real stop), plus merge/close handling (M6) and the "update open PRs when `main` moves" rule.
3. Remaining slice-1 matrix: reviewer-bot changes (write a ticket with a deliberate gap), CI-fix (when it happens). Round limit stays covered by the stubbed router tests.

