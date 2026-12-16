# Factory contract · v2 (event-driven, with briefs)

The interface between the factory's workflows, its agents and the console. The console stores nothing, so it can only show what the factory leaves in GitHub in these shapes. Change this file together with the workflows.

## How work moves

Agents never start each other and never decide what happens next. Each role does its work under **its own bot identity** (push, PR, review). The **router** (`.factory/scripts/route.sh`, run by `factory-route.yml`) turns GitHub events into the next action, using only facts: the event, who sent it, and GitHub state. The **agent workflow** (`factory-agent.yml`) runs one role once, checks the facts afterwards, flags stops for a person, and records the run.

## Identities

| Role | Bot login (repo variable) | Can |
|---|---|---|
| coder | `FACTORY_CODER_BOT` | push branches, open PRs, comment |
| reviewer | `FACTORY_REVIEWER_BOT` | approve / request changes, comment; **cannot push** |
| spec, architect, planner | `FACTORY_DESIGNER_BOT` (one app for the three) | push `factory/brief-<n>`, open the design PR, comment; never review |
| workflows | `github-actions[bot]` | labels, stop comments, dispatching agent runs |

Setup: `docs/factory-setup.md`.

## Event table (router)

| Event | From | Condition | Action |
|---|---|---|---|
| issue labeled `factory:ready` | a person | | **coder** r1 (`ready`) |
| CI completed **success** on `factory/<n>` | any | open PR, CI ran on the current head, no `needs-human`, not yet reviewed at that commit | **reviewer** (`ci_green`) for that commit |
| CI completed **failure** on `factory/<n>` | coder commit | fewer than `ci.max_fix_attempts` CI-fix runs this round | **coder** same round (`ci_failed`) |
| CI completed **failure** | coder commit | limit reached | `needs-human` + comment |
| CI completed **failure** | a person's commit | | nothing (a person is working) |
| review **changes requested** | reviewer bot | changes requested < `review.max_rounds` | **coder** next round (`changes_requested`) |
| review **changes requested** | reviewer bot | at the round limit | `needs-human` + comment |
| review **approved** | reviewer bot | | label `factory:approved`; a person merges |
| review **changes requested** | a person | | **coder** next round (`human_review`, review text as instruction) |
| comment `/code …` | collaborator | | **coder** (`comment`, comment as instruction) |
| comment `/review` | collaborator | open PR | **reviewer** (`comment`) at the PR head |

### Briefs (design PR on `factory/brief-<n>`)

| Event | From | Condition | Action |
|---|---|---|---|
| issue labeled `factory:brief` | a person | not also `factory:ready` | **spec** r1 (`brief`), `stage/spec` |
| comment on the brief | a person | `stage/spec`, the spec has asked at least once | **spec** (`answer`, comment as instruction), round = question rounds + 1; removes `needs-answers` |
| review **approved** on the design PR | a person | on the PR head; the current stage pushed to its paths since the person's previous approval (or since `main`) | next role (`approved`): spec → **architect**, architect → **planner**; moves the stage label |
| review **approved** | a person | the stage hasn't pushed new work | reply on the PR, nothing starts |
| review **approved** | a person | `stage/planner` | label `factory:approved`: waiting for a person to merge, which creates the tickets |
| review **changes requested** on the design PR | a person | | the current stage's role again (`human_review`, review text as instruction) |
| design PR merged (push to `main` touching `docs/plans/brief-<n>.md`) | | | `factory-plan.yml` creates the plan's tickets, labeled `factory:planned`; brief gets `factory:planned` |
| `/code`, `/review` on a brief or design PR | | | reply: commands are for tickets |
| comment on the brief | a person | past `stage/spec`, or the design PR already exists | reply: use Request changes on the design PR |

**Merge gate:** the required CI check `design-gate` fails on a design PR until `docs/plans/brief-<n>.md` exists and passes the plan check, so approving a stage never makes the design PR mergeable early. It passes on every other PR. If a design PR is closed or merged anyway, the next design role opens a new one for the branch.

### Briefs in delivery (approach B, feature branch `feature/<brief>`)

| Event | From | Condition | Action |
|---|---|---|---|
| brief labeled `factory:build` | a person | brief has `factory:planned` | 2+ tickets: create `feature/<brief>` from `main`; start every ticket whose dependencies are closed (**coder** r1 `ready`) |
| ticket PR **merged** into `feature/<brief>` | anyone | ticket branch `factory/<n>` | close the ticket (`factory:done`); start tickets whose dependencies are now all closed; after the last one, open the **feature PR** `feature/<brief>` → `main` (`Closes #<brief>`) |
| review **approved** by the reviewer bot on a PR into `feature/*` | reviewer bot | on the PR head | up to date: **the factory merges it** (squash); behind: update the PR from its base first (conflict → **coder** resolves) |
| CI green after only GitHub-made merges (committer `web-flow`) since the reviewer's verdict | | | no new review: PR into `feature/*` → merge; PR into `main` with `factory:approved` → nothing |
| CI on a **push** to `feature/*` | | red | see *Post-merge red* below; the brief gets `factory:ci-red` and no more tickets start |
| CI on a **push** to `feature/*` | | green, brief has `factory:ci-red` | remove `factory:ci-red`; start ready tickets again |

### Post-merge red (CI on a push to `main` or `feature/*`)

No PR owns a branch that goes red after a merge, so the router triages it by fixed rules (no agent reads the logs to decide):

| Event | Condition | Action |
|---|---|---|
| CI **failure** on a push, attempt 1 | | rerun the failed jobs once |
| CI **success**, attempt 2+ | | a **flake**: open a "Flaky CI" issue (`factory:crew`, marker `factory-ci-flake: run-<id>`); no code changes. A person labels it `factory:ready` to have it fixed |
| CI **failure**, attempt 2+ | the commit is the merge of a factory ticket's PR (`factory/<t>`), the previous push CI on the branch was green | open a **CI fix** issue (`factory:ci-fix`, markers `factory-ci-red: <branch>@<sha>` and `factory-ci-fix: base=<branch> from=<t>`) and start **coder** r1 (`ci_red_branch`) on it, resuming ticket #<t>'s coder session. The fix PR goes into the red branch and follows the normal ticket path |
| CI **failure**, attempt 2+ | not a factory ticket's merge (a person's push, a feature PR into `main`) | open an issue for a person (`factory:needs-human`) |
| CI **failure**, attempt 2+ | the branch was already red before this push | nothing, unless this push was the CI fix itself: then the fix issue gets `needs-human` |

The runner takes a CI fix's base branch from the router's marker, and only on an issue opened by `github-actions[bot]` with `factory:ci-fix`.

## Crew (standing agents)

Crew agents run on a schedule (or by hand), not on a ticket: `factory-crew.yml` checks the `crew` section of `.factory/config.yml` (from `main`) and the pause switch, makes sure the agent's **home issue** exists (`factory:crew-home`, opened by the workflow), applies limits that span runs, and dispatches the agent to `factory-agent.yml` with the home issue as its thread. Crew runs start fresh (no session resume). They use the designer app's identity.

| Agent | When | Level | What it may do | What the workflow does with it |
|---|---|---|---|---|
| **gardener** | nightly | `observe` | read only (no file tools; `git log/show/grep`, `gh issue/pr list`) | files each finding as an issue (`factory:crew`, marker `factory-crew: gardener/<key>`), at most `max_issues` per run, never a key filed before (open or closed) |
| **scribe** | weekly | `propose` | write `docs/releases/` only; push `crew/release-notes-<date>`, open a PR into `main` | not started while `max_open_prs` notes PRs are open |

- **Observe** agents report findings in their structured output; they never create issues themselves. A crew issue does nothing until a person labels it `factory:ready` (then it is an ordinary ticket).
- **Propose** agents open a PR; a person reviews and merges it (branch protection). The router ignores `crew/*` branches.
- Every crew run posts a short log on its home issue (outcome, summary, issues filed, duplicates, over the limit, PR opened). A stopped crew run gets `needs-human` on the home issue like any thread.
| CI green on the feature PR | | | **reviewer** on the brief's thread: the **final pass** (spec requirement table, cross-ticket consistency) |
| final pass approves / requests changes | reviewer bot | | `factory:approved` on the brief (a person reviews and merges into `main`) / the **brief's coder** fixes on `feature/<brief>` (rounds and limit as for tickets) |

| PR **merged into `main`** from `factory/<n>` | | | ticket: `factory:done`, stage/approved labels cleared, closed. If it belongs to a brief **without** a feature branch (one ticket) and all the brief's tickets are now closed: the brief too, with a comment |
| feature PR **merged into `main`** | | | the brief: `factory:done`, stage/build/planned/approved labels cleared, closed |

- **One-ticket briefs:** no feature branch; the ticket's PR goes into `main` (the reviewer also checks it against the spec), and the brief is done when it merges. The planner uses the fewest tickets, 1–6.
- Dependencies come from the plan's front matter on `main` and the tickets' `factory-plan` markers, never from free text.
- Branch and base are decided by the agent workflow from GitHub facts: the brief's own thread works on `feature/<brief>` (into `main`); a ticket of a brief whose feature branch exists works on `factory/<n>` into `feature/<brief>`; one-ticket briefs and plain tickets go into `main`. The guard and secret scan compare against that base.
- Merges, PR updates and the feature PR use the coder app's token (events made with `GITHUB_TOKEN` trigger no workflows).
- Router decisions about several things at once are `batch` decisions with `items`.

Stage paths: spec `docs/specs/`, architect `docs/adr/` or `docs/specs/` (its Architecture section), planner `docs/plans/`. Earlier approvals show as `DISMISSED` after a push (branch protection), and still count as "the previous approval". Labeling a ticket `factory:ready` is refused on a brief.

**Round** = number of "changes requested" reviews on the PR (by the reviewer bot or a person), plus 1. The **round limit** counts only the reviewer bot's requests.
`FACTORY_PAUSED=true` (repo variable) turns every action into a skip.

## Labels

| Label | Meaning | Set by |
|---|---|---|
| `factory:ready` | Pick this up | a person |
| `factory:stage/building` | Coder is (or is about to be) working | router |
| `factory:stage/review` | Reviewer is (or is about to be) reviewing | router |
| `factory:approved` | Reviewer approved; waiting for a person to merge | router |
| `factory:needs-human` | Agents stopped; a person must decide | router, agent workflow, watchdog |
| `factory:done` | Merged | person / merge |
| `factory:brief` | A brief for the design roles | a person |
| `factory:stage/spec` · `stage/architect` · `stage/planner` | Which design stage a brief is in | router |
| `factory:needs-answers` | The spec asked questions on the brief; reply there | agent workflow (removed by the router on reply) |
| `factory:needs-approval` | A design role finished its part; the design PR waits for the person's review | agent workflow (removed by the router on the review) |
| `factory:approved` on a brief | The plan is approved; waiting for the person to merge | router |
| `factory:build` | Start a planned brief's tickets in dependency order (approach B) | a person |
| `factory:planned` | Ticket created from a merged plan (or a brief whose plan was merged); mark `factory:ready` to start | plan workflow |

Agents never set labels. **A person's turn** is any of: `needs-human`, `needs-answers`, `needs-approval`, or `approved` with an open PR. The console's "Needs you" list, Board chips and ticket banners all derive it from these labels.

## Branches and PRs

- Branch `factory/<issue>`; the thread number is the issue number, also for its PR.
- PR body contains `Closes #<issue>` and the sections **Summary**, **Assumptions**, **Tests**.
- Briefs: branch `factory/brief-<brief>`, one design PR with `Refs #<brief>` (never `Closes`): `docs/specs/brief-<n>.md`, new ADRs in `docs/adr/`, `docs/plans/brief-<n>.md`.
- Plan front matter: `brief: <n>` and `tickets: [{key: T1, title, depends_on: [earlier keys], body}]`; `body` needs an `## Acceptance criteria` section. Checked by `.factory/scripts/plan-tickets.sh check`. Created tickets carry `<!-- factory-plan: brief-<n>/<key> -->`, so a re-run never duplicates them, plus a **Depends on** line.
- Reviews by the reviewer bot start with `**Reviewer · round <n>**`; a final-round request for changes adds a **For a person** section.

## Agent run name

```
<role> · #<thread> · r<round>[ · ci-fix]
```

## Router decision record (artifact)

Name `factory-route-<thread>-<run_id>` · `route.json`:

```json
{ "action": "dispatch", "rule": "ci_green", "reason": "CI green on a coder commit",
  "thread": "12", "role": "reviewer", "round": "2", "trigger": "ci_green", "sha": "e1f2a3b…",
  "add": ["factory:stage/review"], "remove": ["factory:stage/building"],
  "route_run": "4955…", "event": "workflow_run", "sender": "…" }
```

`action` is `dispatch`, `label`, `reply` (a comment only, on `comment_on`) or `skip`. Skips about a known ticket are recorded too.

## Agent run record (artifact)

Name `factory-run-<thread>-<role>-<run_id>` · `record.json`:

```json
{ "v": 1, "thread": 12, "role": "coder", "round": 2, "round_max": 3, "run_id": "…", "trigger": "changes_requested",
  "route_run": "…", "bot": "…[bot]", "session": "resumed", "session_id": "…",
  "turns": 22, "duration_s": 460,
  "outcome": "ok", "failure": null, "reason": "",
  "facts": { "head_before": "…", "head_after": "…", "review": { "id": 1, "state": "APPROVED", "commit_id": "…" },
             "comment_url": "… the role's latest comment on the issue in this run, or null" },
  "started_at": "…", "report": { "outcome": "pushed", "summary": "…" } }
```

- `round_max`: the role's round limit (spec: `design.max_question_rounds`; others: `review.max_rounds`)
- `outcome`: `ok` | `stopped` | `skipped` (stale commit or no PR)
- `failure` (when stopped): `setup` | `blocked` | `no_push` | `no_pr` | `no_review` | `no_questions` | `facts_unavailable` | `guard_violation` | `max_turns` | `error`
- `report`: the agent's structured output (coder, architect, planner: `outcome` pushed/no_change/blocked, `blocked_reason`, `summary`; spec: the same plus outcome `questions` with a `questions` count; reviewer: `blocking`, `summary`)
- `report.self_review` (coder and planner; more roles to follow): `{passes, fixed: [...], dismissed: [{finding, why}], open: [...]}`, the role's own fresh-eye review before it handed off.
- A spec run that reports `questions` must have commented on the brief (else `no_questions`); it ends `ok` and the workflow adds `factory:needs-answers`.

## Trace (artifact)

`factory-trace-<thread>-<role>-<run_id>` · `trace.json` = the action's execution file.

## Roles

One file per role, `.claude/agents/<role>.md`, usable as a local Claude Code subagent too. Native frontmatter fields (`model`, `tools`, `hooks`, `maxTurns`) are used as is; `factory:` holds what Claude Code has no field for (`allow` → `--allowedTools`, `playwright`, `node` (false: skip `npm ci`), `write_paths` (the only paths the role may change), `output_schema` → `--json-schema`). The agent workflow reads role files, hooks and config **from `main` only** and runs the role with `--agents <file> --agent <role>`, which also takes precedence over the PR branch's `.claude/agents/`.

`tools` must include `StructuredOutput`, or the run's report silently disappears.

## Sessions (Actions cache)

- Path `~/.claude/projects`; key `claude-session-<thread>-<role>-<run_id>-<attempt>`, restored by prefix (newest wins).
- Every agent run executes in `main`'s context (routed via `repository_dispatch`), so all sessions share one cache scope.

## Notes

`.factory/notes/<issue>.md`, written by the coder (Decisions / Open / Next). The reviewer's findings live in its reviews.

## Safety nets

- **Guard hook** (`.factory/hooks/guard.sh`, PreToolUse on Edit/Write): blocks edits to `.github/`, `.claude/`, `.factory/` (except notes) and the dependency files, and any path with `..`. Roles with `write_paths` may only change files under those paths.
- **Self-review** (coder, planner): before pushing, the role starts a fresh `general-purpose` subagent (its only allowed subagent type: `Agent(general-purpose)`), gives it the source of truth, the changes and how to test, fixes valid findings and dismisses the rest with a reason, at most two passes. The runner sets `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, so subagents run in the foreground and the role waits for them (parallel subagents still work). A subagent inherits the role's permissions, so the guard hook (which now also sees `Bash`) **blocks any change by a subagent** (a call with `agent_id` set): edits, writes, `git add/commit/push/…`, any `gh pr|issue|api|…`.
- **Guard check** after every run: the same rules on the branch's diff against `main` (what the PR would change; main's own changes merged into the branch don't count), plus a secret scan. A violation stops the ticket.
- **Fact check** after every run: the agent's report against GitHub (pushed → head changed and a PR exists; reviewed → a review by the reviewer bot on the requested commit).
- **Watchdog** (`factory-watchdog.yml`): agent runs that failed or were cancelled without recording themselves → `needs-human`.

## Known limits (v1)

- One agent per thread at a time (concurrency group `factory-thread-<n>`). GitHub keeps one *pending* run per group; a third request cancels the pending one (the watchdog then flags it).
- No reconciler yet: a ticket that stalls without a failed run (e.g. a lost dispatch) needs a person to re-trigger it (`/code` or `/review`).
