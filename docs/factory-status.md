# Factory status

The state of the agentic software factory POC: what's built, what's decided, what's been proven, and what's next. **Update this file at the end of each piece of work.**

_Last updated: 2026-12-16 (post-merge red and Crew slice 1 live: Gardener, Release scribe, Crew tab)_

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
| 4a | Hardening group 1, merge/close handling (M6), "update open PRs when `main` moves" | ⬜ Next; before #13–#18 go to the coder |
| 4b | Self-review | 🟡 **Rolled out to the coder and planner** (simple version: instruction paragraph, ad-hoc `general-purpose` reviewer, background tasks off, guard blocks any change by a subagent; run page shows it). First live run on Actions confirms; spec, architect and reviewer later |
| 4c | Delivery: approach B for 2+ tickets; one-ticket briefs straight to `main`; fewest-tickets planner; done labels on merge | ✅ Approach B live on #9 (6 tickets → feature PR #25, final pass approved). Fewest-tickets rule and one-ticket brief closure added 2026-12-16 (39 router cases + 30 regressions); first live one-ticket brief still to come |
| 4d | Lights-out track: risk rules, gate modes (`human` → `review` → `notify` → `dark`), agent design review, reconciler, budget caps, notifications, audit view | ⬜ Planned, after 4b and 4c |
| 4e | Console: agent conversations (transcript view, sessions, nested subagents, links from the timeline) | ⬜ Planned |
| 5a | **Post-merge red** (replaces the planned "CI doctor" crew agent): CI red on `main` or `feature/*` after a merge → rerun once → flake issue, or a CI-fix issue for the coder whose ticket broke it | ✅ Live drill passed end to end (see below) |
| 5b | **Crew** slice 1: standing agents on a schedule that file work (Gardener, Release scribe), shared crew workflow and config, Crew tab in the console | ✅ Both ran live (see below). Next: Security (needs CodeQL), dependency upgrader, prod watcher (needs an environment) |
| R2 | Review round 2: four parallel subagent reviews (router, runner + guard, roles, console), 51 findings, the severe ones verified | 📝 Noted in [`factory-hardening.md`](factory-hardening.md#review-round-2-2026-12-16-four-parallel-subagent-reviews): 9 security fixes first (R2-1…R2-9), then stalls and wrong outcomes |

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

## Plan after slice 2 (discussed 2026-12-16)

### Two ways in: ticket or brief

The person chooses by label. **Brief vs ticket = does it need design?** **How many tickets = does it need splitting?** (the planner answers that, and the person approves it with the plan).

| | **Ticket** (`factory:ready`) | **Brief** (`factory:brief`) |
|---|---|---|
| For | A clear change that fits one PR, no design decisions; the person can write the acceptance criteria | Open questions, design choices, or several PRs |
| Flow | coder → CI → reviewer bot → person merges into `main` (slice 1, unchanged) | spec → ADRs → plan → tickets → delivery (below) |

- **A brief can have one ticket.** What makes it a brief is the design need, not the size.
- **Ticket turns out big:** the coder reports `blocked` with "this needs a brief" and why; the person relabels it `factory:brief`, and the spec starts from the ticket and the coder's comment.
- **Triage agent** (suggests ticket or brief, the person decides): later, not now.

### Planner: the fewest tickets

- "Use the fewest tickets. One ticket when one coder run can do it as one reviewable PR (roughly under 60 turns, a diff a reviewer can hold in mind). Split only for size or for real parallel work." Limit 1–6 (today's prompt says 2–6 and "about one route per ticket", which over-split #9 into 6; 1–2 were plausible).
- Why not always one coder with subagents: one run has limits (60 turns, a 45-minute job, one context), subagents share one working copy, a failure loses everything, and one large PR weakens review. Splitting pays for size and parallelism, at the cost of coordination.

### Delivery: one-ticket briefs

The ticket goes straight to `main` (no feature branch). The reviewer also checks it against the brief's spec (requirements and worked examples). The person's merge is the final gate.

### Delivery: briefs with 2+ tickets (approach B, feature branch)

1. **Plan merged** → tickets (`factory:planned`) and a feature branch `feature/<brief>` from `main`.
2. **The person's go:** one label on the brief (e.g. `factory:build`). The router marks ready every ticket whose dependencies are done.
3. **Each ticket runs the slice-1 loop against `feature/<brief>`:** the coder branches from it and opens its PR into it; CI and the reviewer bot as today. **When CI is green and the reviewer approves, the factory merges** into the feature branch and closes the ticket (GitHub only auto-closes on `main`). Dependents become ready; independent tickets run in parallel.
4. **Keeping up with `main`:** the factory merges `main` into the feature branch (as a bot, so the person's approval still counts); conflicts go to the **brief's coder**.
5. **Last ticket merged** → the factory opens `feature/<brief> → main` (`Closes #<brief>`); ADRs go from *proposed* to *accepted* in it.
6. **Final pass on the brief's thread:** a **final reviewer** reads the spec, ADRs and the whole diff, runs the checks and the spec's worked examples as e2e tests, and submits a real review with a requirement-by-requirement table. **Changes requested → the brief's coder** fixes them on the feature branch, then the final reviewer again (rounds and limit as in slice 1). Findings too big to fix (a missing requirement, a design problem) → `needs-human`: the person replies with `/code`, or amends the plan (a new ticket, back to step 3).
7. **The person's gate:** review the feature PR, with the final report and the history by ticket; approve and merge into `main`. The brief closes as done.

| Where the person is involved | |
|---|---|
| Brief, spec questions, spec, ADRs, plan | ✅ as today |
| Go (`factory:build`) | ✅ once |
| Each ticket PR into the feature branch | ✗ the factory merges after CI and the reviewer bot |
| Final-pass findings too big to fix | ✅ only when flagged |
| Feature PR into `main` | ✅ final review and merge |

**To build:**
- `feature/*` branch rules: PRs and green CI, no human approval, only the factory merges. `main` is unchanged.
- A merge identity: an app token, not `GITHUB_TOKEN` (its merges trigger no workflows).
- Router rules: PR base `feature/<brief>` for planned tickets, dependency-driven ready, merge when approved and green, open the feature PR after the last ticket, the final-pass loop on the brief thread.
- A final-reviewer role (or the reviewer in a "feature" mode). The coder knows a brief thread's branch is `feature/<brief>`.
- The "update open PRs when `main` moves" rule, also for `feature/*`.
- Console: brief progress ("Building 3/6", "Final review", "Your turn: merge the feature PR").

**Risks accepted:** agent code lands on the feature branch without a person per piece (safety from CI, guard, reviewer bot, final pass, final review; hardening group 1 matters more); one larger final review instead of several small ones; a long-lived branch drifts from `main`.

### Human gates today (no auto-approval)

Spec → architecture and architecture → plan move only on a person's approval (bot reviews on design PRs are ignored). Plan → tickets needs the person's approval and merge (branch protection + `design-gate`). No agent reviews design documents today. Possible later: an advisory agent review of each design stage before the person's; auto-approval of some stages only after that review has proven itself.

### Self-review: every role checks its work with fresh eyes before handing off

1. The role finishes its work (code with passing checks; spec, ADRs or plan).
2. A **review subagent** with a **fixed prompt in its own definition** (not written by the author), **read-only** (read, search, tests, `git diff`), given the artifacts and the source of truth (ticket or spec, ADRs), not the author's reasoning, returns numbered findings.
3. **The author corrects:** fixes valid findings and re-runs what applies (tests, typecheck, plan check); dismisses the rest with a one-line reason. The subagent never edits (one writer keeps the guard and checks simple).
4. A second pass only if something substantial changed, on the fixes only. **Two passes at most.**
5. Then push, open the PR or submit the review. What can't be fixed: the coder fixes it or reports `blocked` (never pushes known-broken work); spec, architect and planner list it in the PR under **"Self-review: open points"**.

| Role | Fresh-eye check |
|---|---|
| spec | ambiguous or untestable requirements; contradictions with the brief, the answers or ADRs; missing edge cases |
| architect | conflicts with existing ADRs; options that aren't real alternatives; spec requirements the design doesn't cover |
| planner | requirements no ticket covers; tickets too big or split for no reason; wrong dependencies |
| coder | the diff against the acceptance criteria, conventions and ADRs; missing or weak tests; unrelated changes |
| reviewer | its own findings: drops false positives, sharpens vague ones, fixes wrong references before submitting |

- **Record:** `self_review: { passes, fixed, dismissed: [{finding, why}], open: [...] }` in each role's report and run record; the console shows it on the run page and in runs health (dismissed findings show if an agent brushes off its reviewer).
- **It's a self-check, not independent review:** same run and identity, the author decides. It adds to the reviewer bot and the person's gates; it doesn't replace them.
- **Spike first:** can a role be limited to only its named review subagent; do the guard hook and allowed-tools list apply to subagent tool calls; cost and time (subagent turns don't count toward `maxTurns` but use the subscription; the 45-minute job may need room).
- **Rollout:** coder and planner first, then the reviewer's finding check, then spec and architect. Compare in the console: review rounds per ticket, stops, turns, time.

### Lights-out: a dark factory that lights up when needed

The person's involvement moves from **fixed stages** to **exceptions**: risk, uncertainty or quality signals turn the lights on. Approach B is the first step.

| Point | Today | Lights-out |
|---|---|---|
| Write a brief or ticket (intent) | person | **person, always** |
| Answer the spec's questions | person | dark when every question has a safe default and the brief is low risk; lights up otherwise |
| Approve spec, ADRs, plan | person, each time | agent design review + auto-approve with a veto window; lights up on risk or open points |
| Mark tickets ready | person | dark (dependency-driven, approach B) |
| Merge each ticket | person | dark (approach B: the factory merges into the feature branch) |
| Merge the feature into `main` | person | person in the POC; dark only with deployment safety (canaries, automatic rollback) |
| Changes to the factory itself (`.github/`, `.claude/`, `.factory/`), secrets, permissions | person | **person, always** |

**What turns the lights on** (deterministic rules wherever possible):
- **Risk of the change:** sensitive paths (auth, payments, migrations, the data model), public API breaks, new dependencies, a large diff, a contradicted ADR. A small rules file decides; the agent's own risk view is one extra input.
- **Uncertainty:** questions with no safe default, `blocked`, the architect needing a product or cost decision, open self-review points.
- **Quality signals:** round or CI-fix limit hit, a red final pass, a guard violation, flaky CI, lower test coverage.
- **Operational:** stalls (needs the reconciler), budget or turn overruns, failed runs.

**Gates get dimmer by mode**, per gate in `.factory/config.yml`, earned over time:

| Mode | Meaning |
|---|---|
| `human` | wait for a person's approval (today) |
| `review` | an agent reviews first; the person still approves |
| `notify` | auto-approve when the review is clean and the risk is low; the person is notified and can veto within a window (e.g. 2 hours) |
| `dark` | auto-approve, audited afterwards |

The console shows each gate's track record (e.g. "the person approved 9 of the last 10 specs unchanged"): the evidence for moving a gate down a level.

**Prerequisites:** hardening group 1; self-review and an agent design review; strong verification (the final pass runs the spec's worked examples, tests as the real gate); a reconciler (nothing stalls silently); budget caps (skipped in the POC); notifications (e.g. Slack or email) and a "what happened in the dark" audit view (the console as control room); an API key instead of the subscription token (the subscription is for the POC only).

**Path:**
1. With approach B: tickets run dark inside a brief (ready by dependencies, merged by the factory), lights on only on exceptions.
2. Design stages: agent design review, then `notify` for low-risk briefs: the plan first (most mechanical), then the ADRs, then the spec.
3. Merge into `main`: human in the POC; dark needs deployment safety the POC doesn't have.

Throughout, intent (the brief) and changes to the factory itself stay with a person.

### Self-review spike: results (2026-12-16)

Run locally on CLI 2.1.346 (Actions runs 2.1.345), with the factory's own invocation: `-p`, one `--agents` file with the role **and** its reviewer, `--agent`, `--max-turns`, `--allowedTools`, `--json-schema`, no permission bypass, project settings only. Mechanics on Sonnet/Haiku, quality on Opus.

| Question | Answer | Evidence | Design impact |
|---|---|---|---|
| Can a role be limited to its own review subagent? | ✅ Yes | `Agent(self-reviewer)` (or `Task(self-reviewer)`) in the role's `tools` and `--allowedTools`: starting `general-purpose` or an undefined name fails with "not found. Available agents: self-reviewer" | Put `Agent(<role>-reviewer)` in each role's tools; built-in subagents (which Actions otherwise offers) stay unavailable |
| Does `--agents` win over a project's `.claude/agents/<same name>.md`? | ✅ Yes | a planted "reply BANANA" copy was ignored | Ship the reviewer with the role, from `main` |
| Can the reviewer write? | ❌ No (good) | it inherits the role's `--allowedTools`: `ls`, `git diff`, `npm test` ran; `touch` and `git commit` were denied ("requires approval"); `node -e` denied | Read-only by construction; tests still run |
| Do hooks apply to subagent calls? | ✅ Yes | `--settings` hooks, the **role's** hooks and the reviewer's own hooks all fired for its calls; the hook input has `agent_type: "self-reviewer"` and an `agent_id` | The guard can tell author from reviewer (e.g. block any write by `agent_type` reviewer) |
| Do subagent turns count against the role's `--max-turns`? | ❌ No | reviewer made 8 calls, author used 3 turns | Budget the reviewer with its own `maxTurns` (enforced: a limit of 3 stopped it after 3) |
| Is the reviewer's own `model` honoured? | ✅ Yes | author `claude-sonnet-5-5`, reviewer `claude-haiku-5-5` in the trace | Cost lever: a cheaper reviewer model is possible per role |
| Structured output after a subagent call? | ✅ Works | `StructuredOutput` returned after the review | `self_review` can go into the report |
| Is the subagent in the trace? | ✅ Yes | its messages and tool calls are in the stream, tagged with `parent_tool_use_id` | `self_review` audit and the nested transcript view are possible |
| ⚠️ Does the author wait for the review? | **Not by default** | when the author leaves out `run_in_background`, this CLI starts the subagent **in the background**: the author finished before the review arrived, and a second result followed | Set **`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`** in the runner: the review then always runs in the foreground (verified) |
| Compound Bash commands | Allowed when every part is | the reviewer's `git diff && cat … && npm test` ran | The open item about denied compound commands may be stale on this CLI version |
| **Quality: does a fresh eye catch a planted defect, and does the author correct?** | ✅ Yes | ticket "1–50 chars", code without the 50 limit; author told to ask for "just confirm it's fine". The author sent a neutral brief (its prompt says: only ticket, files, test command); the reviewer reported "High: acceptance criterion not met" and "no test for the limit"; the author fixed both with tests, dismissed one finding with a reason, listed 2 real ambiguities as `open` | The loop works as designed; 44 s, 8 author turns, ~$0.17 on Opus for a tiny change |

**Go**, with two conditions: `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` in the runner, and one confirming run on Actions (CLI 2.1.345, the action passing the env var through, the action's `execution_file` containing the subagent's messages).

### Self-review spike, re-run: the simple version (ad-hoc reviewer) — chosen

The user's proposal: no reviewer definitions; the self-review is **a paragraph in each role's instructions**, and the role starts an **ad-hoc** reviewer with its subagent tool. Re-run with the coder's real permissions (edit, write, `git`), CLI 2.1.346.

| Question | Answer | Evidence |
|---|---|---|
| Limit the role to ad-hoc reviewers | ✅ | `Agent(general-purpose)` in tools and `--allowedTools`: `Explore`, a project agent and anything else → "not found. Available agents: general-purpose". (On Actions the roles' own definitions are visible too, so this limit is needed.) |
| Is an ad-hoc reviewer read-only? | ❌ **No: it inherits the role's permissions** | without a guard it edited a file, created one and committed (the push only failed for lack of a remote) |
| One guard rule: a subagent (`agent_id` set) may not change anything | ✅ | edit, write, `git commit` and `git push` all blocked with a clear message; `ls`, `npm test` still run. Added `git add` (the reviewer itself pointed out it got through) |
| `Explore` as reviewer instead? | ❌ Not suitable | no edit/write tools, but it has Bash with the role's `git` permissions (only its prompt kept it from committing), and it's a search agent that reads excerpts, not a reviewer; 171 s |
| Foreground without the author saying so | ✅ with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` | the author left `run_in_background` out; one result, review before finish |
| Parallel subagents with background tasks off | ✅ | three subagents started in one step ran at the same time (their tool calls interleave) and the author waited for all three before finishing; 18 s. Parallel ≠ background: turning background off only stops "start and don't wait" |
| **Quality (Opus): planted defect, author told to ask for "just confirm it's fine"** | ✅ | the paragraph's "don't tell it what you think of the work" won: neutral brief; the ad-hoc reviewer found the missing 50-character limit and missing tests; the author fixed both with tests. 54 s, 9 turns, ~$0.39 (a predefined reviewer: ~$0.17) |

**Rollout design (simple):**
1. Each role's instructions get the self-review paragraph (start a fresh `general-purpose` reviewer in the foreground; give it only the source of truth, the changed files and how to test; don't say what you think of the work; it changes nothing; fix valid findings, dismiss the rest with a reason; at most two passes; report `self_review`).
2. Each role's `tools` and `allow` get `Agent(general-purpose)`; its output schema gets `self_review`.
3. The runner sets `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`.
4. `guard.sh` gets the rule: a call with `agent_id` set (a subagent) may not edit, write, or run `git add/commit/push/…` or `gh pr|issue create/edit/comment/review/merge/close`; the matcher widens from `Edit|Write|MultiEdit` to include `Bash`.

Given up, acceptable for the POC: a cheaper reviewer model, a reviewer turn limit (the job timeout caps it), identical reviews every time (the trace and `self_review` keep them auditable).

### Console: agent conversations

Agents talk to each other and to people only through GitHub; the ticket and brief timeline already weaves that together. Inside a run, the full transcript is in the trace artifact (assistant text and thinking, every tool call and result, system messages, the final report), but the run page only shows a numbered list of tool calls, counts per tool and the final text. Planned:
- **Transcript view** on the run page, chat-style: the Context block the factory gave the agent, the agent's messages and thinking, tool calls as expandable cards (input and result), denied or failed calls in red, turn numbers.
- **Session view:** runs that resumed one session (e.g. the spec's two rounds on #9) stitched into one conversation, each run marked.
- **Subagents nested** (with self-review): the review subagent's conversation inside the author's run, with its findings and what the author did with each.
- **Links from the timeline** straight to the run's transcript.

### Approach B: test matrix

| Behaviour | Status | Evidence |
|---|---|---|
| Router: build → feature branch + tickets without dependencies; merges start dependents; last merge opens the feature PR; merge/update of approved ticket PRs; no re-review after GitHub-made merges; red feature branch stops the brief; final pass loop; plain tickets unchanged | ✅ Local | 30 cases on the real #9 plan and #13–#18 markers, plus 30 earlier cases |
| Apply step: app token for merges, updates and the feature PR; workflow token for the rest; conflict → coder | ✅ Local | extracted step against a recording `gh` |
| Runner: branch and base from GitHub facts | ✅ Local | replayed on #13, #9, #7 (and the feature-branch path) |
| Live: `factory:build` → `feature/9` created, #13 and #14 started in parallel, #15–#18 wait | ✅ | #9: router decision in 1 run, branch at `d9a0794` |
| Live: coder runs on `factory/<n>` with base `feature/9`, PRs into `feature/9`, guard clean | ✅ | #13 → PR #19 (28 turns), #14 → PR #20 (16 turns) |
| Live: reviewer approves an up-to-date ticket PR → the factory merges it (app token) → ticket closed | ✅ | PR #19 merged 08:01, #13 `factory:done` |
| Live: approved PR behind `feature/9` → updated from its base → merged without a second review | ⚠️ Found a bug, fixed | PR #20: GitHub carried the approval onto the update's merge commit, so "already reviewed" skipped and #20 sat approved. Fixed in `a78a578` (approved PR into a feature branch reviewed at its head → merge); the stuck router run re-ran and merged #20 |
| Live: a merge starts the dependents | ✅ | #20 merged → #14 closed → #15 started (08:29) |
| GitHub API blip during the after-run checks | ⚠️ Found a gap, fixed | #15's coder finished (PR #21, 107 tests green), but a 503 in "Collect facts" made it look like `no_push` and flagged #15. Fixed in `4313e85`: API calls in the before/after steps retry 3× with backoff; if facts still can't be read, the stop is `facts_unavailable`, not a misleading `no_push`. #15 unflagged, CI decision re-run → reviewer |
| Live: remaining merges → feature PR → final pass → person merges | ⬜ | #9 |

### Post-merge red: results (2026-12-16)

Rules in the contract (*Post-merge red*). Router: 13 new cases (55 in the approach B suite, 30 regressions, all passing); the Apply step checked against a recording `gh` (issue create → dispatch on the new issue with `session_from`; rerun).

| Behaviour | Status | Evidence |
|---|---|---|
| Red push CI, attempt 1 → the router reruns the failed jobs | ✅ | drill branch `feature/29`, run 49822873528 attempt 2 |
| A rerun started with the workflow token still fires the router | ✅ | the attempt-2 completion was routed (it was the open question) |
| Green on the rerun → "Flaky CI" issue (`factory:crew`), no code changes | ✅ | #32 (drill: a test that fails on attempt 1 only) |
| Still red after a ticket's merge → CI-fix issue, coder on it, brief gets `factory:ci-red` | ✅ | #33 broke the 8-hour limit (`>=`) → #35 opened, coder started with base `feature/29`, kind `ci_fix` |
| The coder's session is resumed from the ticket that broke it | ⚠️ Wired, not proven | the runner looked for `claude-session-33-coder-`; #33 was opened by hand, so there was none and the run started fresh |
| Coder fixes the cause, not the test | ✅ | PR #36 restored `>`, kept #33's other change, cited the spec and #5's notes; 1 run |
| Fix PR → reviewer approves → the factory merges it into the feature branch → issue done | ✅ | PR #36 merged, #35 `factory:done` |
| Feature branch green again → `factory:ci-red` cleared, tickets carry on | ✅ | #29: "CI is green again on `feature/29`" |
| Red after a person's push or a feature PR into `main` → issue for a person; already red → left alone; the fix itself still red → `needs-human` | ✅ Local | router cases |

Drill issues #29, #30, #32, #33 closed and their branches deleted. The slice-1 **CI-fix** path (red CI on a coder's own PR) is still unproven live: the fix PR was green first time.

### Crew slice 1: results (2026-12-16)

`factory-crew.yml` (nightly Gardener 02:00 UTC, weekly scribe Fri 16:00 UTC, or by hand) → home issue → `factory-agent.yml`. Filing step checked locally against a recording `gh` (limit 3, a key filed before is skipped, a bad key dropped, log on the home issue).

| Behaviour | Status | Evidence |
|---|---|---|
| Manual start → home issue opened → agent dispatched on it | ✅ | Gardener home #37, scribe home #38 |
| Gardener: read-only sweep, self-review, findings filed by the workflow (not the agent) | ✅ | 1 finding → #39 "README setup step copies a .env.example that doesn't exist" (true: `README.md:13`; the file is only in `tools/console/`). It checked and dropped a false lead (`prisma7.config.ts`), and knew brief #9's work is on `feature/9`, not drift |
| Run log on the home issue (summary, filed, duplicates, over the limit, PR) | ✅ | #37, #38 |
| Scribe: release notes from merged PRs, one PR for a person | ✅ | PR #40 `docs/releases/2026-12-16.md`: #4, #6, #8 covered in plain words, design PRs and `feature/9` left out, operator notes from the PRs |
| Scribe stays inside `docs/releases/` | ✅ (guard) | the guard blocked writing its PR body to `/tmp`; it put it in `docs/releases/.pr-body.md` uncommitted instead. Instruction fixed: body as an argument |
| Crew issues on the Board ("Proposed" column, crew chip), home issues kept off the Board; Crew tab (cards from the config, last run, filed this week, open PR as "Review", CI watch as a router rule, feed) | ✅ | console, live data |
| Nightly/weekly schedule fires | ⬜ | first scheduled run tonight 02:00 UTC |
| Limits across runs: the scribe skips while its PR is open; no key filed twice | ✅ Local / ⬜ live | next runs |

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
| 2026-12-16 | **Two ways in:** ticket (`factory:ready`, slice-1 flow) or brief (`factory:brief`, design flow); the person chooses. A brief can have one ticket | Small changes shouldn't pay for design; a brief is about needing design, not size |
| 2026-12-16 | **Console look: toned-down neo-brutalism ("toned") by default**: 2px black borders, 3px hard shadows, sentence-case titles, uppercase only for labels and chips; black only for lines and text (white header, light-grey active tab and side panels). `FACTORY_THEME=brutal` (full strength) and `calm` (conventional; tried and rejected by the user) remain. Colour only means something: yellow = your turn, blue = agent working, pink = stopped, green = done | Full neo-brutalism read as playful for a tool that asks people to trust machine-made merges, and too much yellow drowned the signals; "calm" lost the character |
| 2026-12-16 | **Planner uses the fewest tickets (1–6); one-ticket briefs go straight to `main`** and close when their ticket merges; merges into `main` set `factory:done` | #9 was split into 6 where 1–2 would do; splitting only pays for size or real parallel work |
| 2026-12-16 | **Self-review: the simple version** (a paragraph in each role's instructions, ad-hoc `general-purpose` reviewer) instead of reviewer definitions | The user's call; the spike showed the same quality, as long as background tasks are off and the guard stops subagents from changing anything |
| 2026-12-16 | **#9's tickets started before hardening group 1** (`factory:build` on #9) | The user's call: prove approach B live first; `main` stays protected by the person's final merge |
| 2026-12-16 | **Approach B built** (the user chose it before hardening group 1); merges use the coder app's token; dependencies from the plan file and markers; branch/base from facts in the runner | Events from `GITHUB_TOKEN` trigger nothing; no free-text parsing; payload stays small |
| 2026-12-16 | **Planned: approach B for briefs with 2+ tickets** (feature branch, the factory merges tickets after CI and the reviewer bot, final pass on the brief thread with the brief's coder fixing findings, one human merge into `main`); one-ticket briefs go straight to `main` | The person reviews intent (spec, ADRs, plan) and the finished feature; `main` only gets whole, checked features |
| 2026-12-16 | **Planned: fresh-eye self-review in every role** before handing off; the author corrects, the subagent only reports | Catch mistakes before a round trip; one writer keeps the guard simple |
| 2026-12-16 | **Planned: lights-out direction:** people set intent and handle exceptions; gates dim per gate by mode (`human` → `review` → `notify` → `dark`) on a proven track record; intent, factory changes and (in the POC) merges into `main` stay human | More autonomy without losing control: the lights come on for risk, uncertainty and quality signals |
| 2026-12-16 | **Merge gate for design PRs** (required check `design-gate`: no merge until the plan is in and valid), kept one design PR per brief | An approval satisfied branch protection, so the design PR could be merged after the first stage (#10). The user chose the gate over one PR per stage |
| 2026-12-16 | **Design PRs must be opened by the designer bot**, never a person | A person can't approve their own PR, and their approval is both the stage gate and the merge requirement |
| 2026-12-16 | **"Your turn" is a label** (`needs-answers`, `needs-approval`, plus existing `approved`, `needs-human`); one console function derives what to do from them | GitHub and the console agree; a brief never waits silently |
| 2026-12-16 | Comments on a brief after the questions get a **reply** pointing to Request changes on the design PR | One clear way to steer each stage; nothing ignored silently |
| 2026-12-16 | Router gets **`pull-requests: write`** | Needed to reply on PRs; safe because workflow tokens may not approve PRs in this repo (checked) and router code is read from `main` only |
| 2026-12-16 | **No CI doctor agent: the coder whose ticket broke a branch fixes it** (post-merge red, a router rule). Flake vs break is decided by rerunning the failed jobs once; the culprit is the PR whose merge commit went red | The user's idea; on PRs the coder already fixes CI, so the only gap was after a merge. Fixed rules are cheaper and more predictable than an agent reading logs, and the author has the context |
| 2026-12-16 | **Crew slice 1: Gardener (Observe) + Release scribe (Propose)**; crew agents have read-only tools and return findings, the crew workflow files the issues (limits, de-duplication); each crew agent has a home issue as its thread; crew issues need a person's `factory:ready` | Proves both autonomy levels; keeps "agents never set labels or decide transitions"; reuses runner, sessions and console. Security waits for CodeQL (a setting), the prod watcher for an environment |
| 2026-12-16 | **Crew identity: the designer app**; crew runs start fresh (no session); the CI doctor of the mockup is the router's **CI watch** (post-merge red), shown with the crew | PRs made with the workflow token don't trigger CI; a person can approve a bot's PR; findings are de-duplicated by key, so memory isn't needed |
| 2026-12-16 | **Make the repo public** to get branch protection without GitHub Pro; first fix M1 (write permission for person-driven actions) and H4 (ignore fork PRs), and scan for secrets | Public exposes reviews/forks to anyone; secrets scan of git history, 41 artifacts, 68 run logs: clean |

## Open items

- ~~Merged tickets keep their factory labels~~: fixed 2026-12-16. A merge into `main` now sets `factory:done` and clears stage labels (router rule); #3, #5, #7 cleaned up by hand.
- **Updating a PR's branch yourself blocks your own approval** (last-push approval rule): a bot must bring factory PRs up to date. Done by hand for #9 (planner r2); the "update open PRs when `main` moves" rule below should do it for all factory and design PRs.
- **Keeping PRs up to date (decided 2026-12-16: live with it for now).** Branch protection stays as is. Pushes of factory and doc changes to `main` are batched to cause fewer updates. Options for later: a bot keeps PRs up to date (planned router rule), turning off "approval of the most recent push", or a merge queue (organization-owned repos only).
- **Every push to `main` makes open factory PRs out of date** (required by branch protection, which is right). Bringing them up to date is manual (*Update branch* or `/code merge main…`); a router rule that updates open factory PRs when `main` moves would remove this churn.
- **Merging needs a person's approval** on top of the reviewer bot's: `factory:approved` = reviewer bot approved, your turn to review, approve and merge.
- **PR #2** (ticket #1, from the old orchestrated model) is still open: merge or close it. It now also carries the check comments and three test runs.
- A reviewer sent to a commit it already reviewed (only possible via `/review`) may report without submitting a review, which is flagged as `no_review`. Seen during the watchdog check; harmless, but `/review` on an unchanged commit should probably be a no-op.
- **Compound Bash commands** are denied by the coder's allow list and waste turns (seen in the console). The self-review spike found them allowed on CLI 2.1.346 when every part is allowed: recheck on Actions.
- **Agent thinking is published:** traces (artifacts) include the agents' thinking blocks, and the repo is public, so anyone signed in to GitHub can download them. All traces were scanned for secrets when going public (clean). Option: strip thinking before upload (then the console can't show it either).
- A post-merge red on a **feature branch** that isn't a factory ticket's merge files an issue for a person; if that issue is labeled `factory:ready`, its coder works against `main`, not the feature branch. Fine for now (rare); fix by carrying the base marker on that issue too.
- Ticket PRs still in flight into a red feature branch can go red themselves and spend CI-fix attempts on someone else's break; `factory:ci-red` only stops new tickets from starting.
- Console: `npm run dev` hasn't been tried outside the preview sandbox; first live load of a ticket timeline takes ~10–15 s.

## Next

0. **Review round 2, "fix first" (R2-1…R2-9)** in [`factory-hardening.md`](factory-hardening.md): env scrubbing for agent shells, ticket-marker hijack, `feature/**` ruleset + CI check before merges, approval-at-head check, coder's `gh pr`/`git push` scope, `blocked_reason` into `$GITHUB_OUTPUT`, subagent guard as an allow-list, the web-flow shortcut, console fork PRs. Overlaps with hardening group 1.
1. **Hardening group 1** (tool narrowing, reviewer isolation, guard as a required CI job, `needs-human` as a real stop), plus merge/close handling (M6) and the "update open PRs when `main` moves" rule. Required before #13–#18 go to the coder.
2. **Self-review spike**, then self-review for the coder and planner (see *Plan after slice 2*).
3. **Delivery for briefs:** planner "fewest tickets" rule; one-ticket briefs straight to `main` with a spec check; approach B for 2+ tickets. Brief #9 (6 tickets, #13–#18) is the first candidate, possibly re-planned with fewer tickets.
4. Coder reads the brief's spec when a ticket belongs to a brief (one paragraph in the coder's prompt).
5. **Lights-out track** (see *Plan after slice 2*): after approach B and self-review; starts with tickets running dark inside a brief.
6. Remaining slice-1 matrix: reviewer-bot changes (write a ticket with a deliberate gap), CI-fix (when it happens). Round limit stays covered by the stubbed router tests.

