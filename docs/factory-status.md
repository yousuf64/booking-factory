# Factory status

The state of the agentic software factory POC: what's built, what's decided, what's been proven, and what's next. **Update this file at the end of each piece of work.**

_Last updated: 2026-12-16 (repo public, `main` protected)_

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
| 1e | Slice-1 test matrix | 🟡 Partly done (see below) |
| 1f | Console: Overview, Board, Runs, run detail, ticket timeline; live and demo modes | ✅ Done |
| H | Hardening groups 1–3 | ⏸ Parked; **group 1 is required before running more tickets**. M1 + H4 done early (needed for a public repo) |
| P | Make the repo public → free branch protection | ✅ Public; fork PR workflows need approval; `main` protected |
| 2 | Slice 2: brief → spec agent (questions to a person) → architect (ADRs, human gate) → planner (tickets) | ⬜ Not started |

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
| **Watchdog flags a run that died early** | ⬜ | |
| **Merge conflict between factory PRs** | 🔴 Found a gap | After #4 merged: #6 merges *cleanly* but breaks `main` (typecheck + 3 tests: #4's tests use `createBooking`'s old return shape). #8 has a git conflict. PR CI and approvals go stale when `main` moves. |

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
| 2026-12-16 | **Make the repo public** to get branch protection without GitHub Pro; first fix M1 (write permission for person-driven actions) and H4 (ignore fork PRs), and scan for secrets | Public exposes reviews/forks to anyone; secrets scan of git history, 41 artifacts, 68 run logs: clean |

## Open items

- **Unverified on a real run:** the router's new write-permission lookup with the workflow token (fails closed: skips if the lookup fails).
- **PR #4 merged.** **Don't merge #6 as is:** combined with `main` it fails typecheck and 3 tests (semantic conflict). **#8** has a git conflict. Both need `main` merged in and fixed.
- **Stale CI/approvals when `main` moves:** now *blocked* by branch protection (PR must be up to date). Bringing a PR up to date is still manual: `/code merge main…` or GitHub's *Update branch*. A router rule could do it automatically.
- **Merging now needs a person's approval** on top of the reviewer bot's: `factory:approved` = reviewer bot approved, your turn to approve and merge.
- **Merged tickets keep their labels** (#3 closed but still `factory:approved`): no merge/close handling yet (hardening M6).
- **Compound Bash commands** are denied by the coder's allow list and waste turns (seen in the console).
- Console: `npm run dev` hasn't been tried outside the preview sandbox; first live load of a ticket timeline takes ~10–15 s.

## Next

1. Bring #6 and #8 up to date with `main` and fix them (e.g. `/code merge main into this branch and fix what breaks`), then merge.
2. Decide on branch protection; then hardening group 1.
3. Finish the slice-1 test matrix on the hardened factory.
4. Slice 2: spec → architect → planner.
