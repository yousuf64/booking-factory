# Factory hardening backlog

**Status: parked** (2026-12-16). Found by an independent review of the factory (main @ `f59cf46`). Pick this up before running more agent tickets or using the factory beyond the POC.

The common thread: the factory currently **assumes** agents follow the rules instead of **enforcing** them.

## Branch protection: done (2026-12-16)

The repo was made public, so `main` is now protected (PR + a person's approval + green, up-to-date CI; not enforced for admins). Bots can no longer push to or merge into `main`. C1 is mitigated; narrowing the coder's tools is still worth doing.

## Group 1 · make the rules enforceable

| # | Finding | Fix |
|---|---|---|
| C1 🟡 mitigated by branch protection | `main` unprotected; coder tools include `Bash(git:*)` and `Bash(gh pr:*)` → it can push to `main` or `gh pr merge` | Branch protection (above). Narrow coder tools: explicit `gh pr create/view/comment/diff` (no merge), specific git verbs, pushes only to `factory/<n>`, no blanket `npx`. Until protection exists: after every run, check that `main` didn't move. |
| C2 | Reviewer runs branch code and branch config with its own token: `npm ci`/tests from the PR branch, project MCP servers auto-enabled (`enableAllProjectMcpServers: true` confirmed in run logs), `CLAUDE.md`/`AGENTS.md` from the branch | Reviewer reviews the diff only: no `npm`, project/local setting sources off, project MCP off, `CLAUDE.md`/ADRs read from `main`. |
| H1 | Guard is advisory: Bash/`npx`/`git` bypass the Edit/Write hook (coder #7 wrote files via heredocs); post-run check has gaps (300-file compare cap, misses `ghs_` app tokens, "clean" if fact collection fails); paths not normalised | Protected-path + secret check as a **required CI job** (`git diff origin/main...HEAD`); router dispatches the reviewer only when it's green. Add `.mcp.json`, `CLAUDE.md`, `AGENTS.md`, `docs/adr/**`, test configs to protected paths. |
| H2 | `needs-human` isn't a hard stop: both apps have Issues: write (an agent could remove the label); review/command paths ignore it; queued runs don't re-check it | Drop Issues: write from both apps (comments need Pull requests: write; the router posts stop comments). Re-check `needs-human` in the runner's Snapshot step. |

## Group 2 · no silent stalls

| # | Finding | Fix |
|---|---|---|
| H3.1 | Coder `no_change` (e.g. answering a disagreement) → nothing pushed → no CI → no reviewer → stuck in `stage/building` | Classify as a stop, or dispatch the reviewer. |
| H3.2 | Reviewer posts a COMMENTED review → counted as ok, router skips it → stuck | Treat as `no_review`. |
| H3.3 | A person's red CI is skipped; `factory:approved` can survive on an unreviewed head | Clear `approved` on any new head; show "waiting for person". |
| H3.4 | Router step failure: decision record lost (upload lacks `always()`), labels applied without dispatch, watchdog doesn't watch the router | Dispatch before labels; `if: always()` on the record upload; watch the router too. |
| M6 | Nothing handles merge/close: `factory:done` never set, stage labels linger; a late dispatch after merge recreates the branch and opens a new PR | Handle `pull_request: closed` (merged → `factory:done`, clear stage labels); runner skips closed issues/merged branches; re-`ready` on a ticket with a PR shouldn't restart at round 1. |
| — | No reconciler | Scheduled workflow: ticket in a stage with no active run and no matching event → re-dispatch or flag. |

## Group 3 · trust and robustness

| # | Finding | Fix |
|---|---|---|
| H4 ✅ fixed d10f922 | Threads trusted by branch name; "coder commit" judged by author **name** (spoofable); forks allowed → a fork PR from `factory/5` can trigger a coder CI-fix that reads attacker-controlled logs | Require `head.repo.full_name == repo`; match PR by number from `workflow_run.pull_requests`; identify coder commits by bot account/app, not name. |
| M1 ✅ fixed d10f922 | Person reviews have no permission check; `author_association` COLLABORATOR includes read-only | Check `GET /collaborators/{u}/permission` ≥ write. |
| M2 | Duplicate reviewer runs on the same SHA (CI re-run, `/review` + `ci_green`) inflate rounds | Snapshot skips if the bot already reviewed `WANT_SHA`. |
| M3 | Round shown ("round 3 of max 3") counts everyone's CRs; limit counts the bot's → reviewer writes *For a person* too early | Pass both numbers, or show the limit against the bot count. |
| M4 | CI-fix limit scans only the last 100 agent runs repo-wide and counts cancelled runs → resets on a busy repo | Query by run name since the round began, or keep a counter in a hidden PR comment. |
| M5 | Concurrency cancels queued work; watchdog can re-add `needs-human` after a later `/code` cleared it | Watchdog checks whether a newer run exists for the thread. |
| M7 | Branch code runs in a main-scoped job with cache write → npm/session cache poisoning | Don't save caches from jobs that ran branch code, or separate cache scopes. |
| M8 | Re-runs: artifact names lack `run_attempt` (upload clash); watchdog sees attempt 1's record; stale payload replayed | Add attempt to artifact names; watchdog checks the latest attempt. |

## Seen in the console

- **Compound Bash commands are denied.** The coder's allow-list patterns (`Bash(npm:*)`, `Bash(git:*)`) don't match commands chained with `&&`, pipes or `for` loops, so those calls fail and waste turns (coder #5 round 2: 5 of 11 Bash calls denied). Either teach the role prompts to run one command per call, or allow the specific compound forms.

## Low

Unused `id-token: write`; checkout persists `github.token` in `.git/config` during `npm ci`; pause skips with no record; Validate-payload failures reported as "setup"; reviewer prompt says "CI already passed" (false for `/review`); `/code*` matches `/codex`; reviewer `blocking` not cross-checked with review state; session caches silently expire after 7 days; newline in a filename could inject into `GITHUB_OUTPUT`; guard post-check can race CI.

## Confirmed clean

Workflow expression injection is largely clean: payload values go through `env:`, output delimiters are random, logins use a restricted charset.
