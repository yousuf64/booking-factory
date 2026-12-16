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

## Review round 2 (2026-12-16): four parallel subagent reviews

Four fresh-eyed reviewers (router, runner + guard, roles + contract, console) after slice 2, approach B and self-review. 51 findings; the most severe were re-checked against the code and the live repo before being listed here. **V** = verified (code path read end to end, a local experiment, or the live repo/API), **S** = suspected.

### Fix first: security on a public repo

| # | Finding | Status | Fix |
|---|---|---|---|
| R2-1 | **The agent's shell runs with an unscrubbed environment.** `claude-code-action` only scrubs subprocess env when the workflow sets `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` or uses `allowed_non_write_users`; we do neither (checked in the action's `action.yml`). Bash/`npm`/`npx` (and code on the branch) can read whatever the job env holds (likely the OAuth token, and OIDC request variables from the unused `id-token: write`); anything printed lands in the public trace artifact | V (action source), S (exact contents) | `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"` in the job env; drop `id-token: write`; redact or stop publishing traces |
| R2-2 | **Anyone can hijack a brief's ticket list.** `plan_tickets` accepts any issue whose body contains `factory-plan: brief-N/Tk`, from any author; duplicates resolve to the newest. A stranger's issue can replace a real ticket, block dependents, or (closed by its author) count as done | V (no author filter; reviewer reproduced with the exact jq) | only count issues created by `github-actions[bot]`; reject duplicate keys; same filter in `plan-tickets.sh`'s idempotency lookup |
| R2-3 | **Ticket PRs merge into `feature/*` without a CI check, and `feature/*` is unprotected** (`feature/9`: `protected=false`, no rulesets). `/review` can lead to merging a red head; the coder app can push to `feature/*` directly, skipping the ticket PR and review | V | ruleset on `feature/**` (PR required, CI checks required, up to date, no force push/deletion; the factory's app as the only merger); check the head's CI before merging |
| R2-4 | **An approval on an older commit can merge a newer one.** The "reviewed at head" path counts any review state at `SHA` (including COMMENTED) and then takes the bot's last verdict on *any* commit; with a COMMENTED review at the new head and a CI re-run, an unapproved head merges | V | require the bot's last non-COMMENTED review **at `SHA`** to be APPROVED |
| R2-5 | **The coder's permissions are wider than its job:** `Bash(gh pr:*)` includes `gh pr merge`/`edit --base`/`close`; `Bash(git:*)` includes pushing to other branches and `--force`; the guard doesn't judge the role's own Bash, and the post-run check only diffs `$BRANCH` | V | narrow to `gh pr create|view|comment|diff` and pushes to `factory/<thread>`; or guard rules for the role's own `git push`/`gh pr merge` |
| R2-6 | **Agent text can rewrite the runner's step outputs.** `blocked_reason` is written raw into `$GITHUB_OUTPUT`; a newline-containing reason fails the step, and `"x\noutcome=ok"` turns a stop into `ok` | V (code; runner parser behaviour per its source) | write `reason`/`violations` with random-delimiter heredocs, or strip newlines |
| R2-7 | **The subagent guard is a deny-list with gaps:** `git -C . push`, `git --no-pager commit`, `git -c k=v commit`, `git commit-tree`/`update-ref`/`branch -f`, `npm pkg set`, `npx prettier --write` all pass | V (reviewer's hook experiment) | for subagents, allow only read/test commands (`git diff|log|show|status`, `npm test`, `npm run typecheck|lint|test`, `ls`, `cat`) |
| R2-8 | **The "only GitHub-made merges since the verdict" shortcut trusts metadata** (`committer.login == web-flow`, 2 parents), which a crafted merge commit or a web conflict-editor merge can satisfy | S | also require `.commit.verification.verified`, or re-review when the diff against the base changed |
| R2-9 | **Console: a fork PR on `factory/<n>` or `feature/<n>` takes over that ticket's/brief's view** (no head-repo check; the router has one) | V | skip PRs whose head repo isn't this repo; same for CI runs matched by branch |

### Next: silent stalls and wrong outcomes

- **Coder disagrees with every finding** → `no_change` → `ok`, no push, no new review: the ticket sits in "building" with nobody's turn (V). Flag `needs-human` on `no_change` after `changes_requested`.
- **Router concurrency can drop a merge event:** one pending run per group, a third merge into the same feature branch cancels the pending one: the ticket never closes, dependents never start, nothing flags it (V). Make `brief_step` idempotent (close tickets whose PR into the feature branch merged) and re-run it on a schedule. Two near-simultaneous approvals can also merge untested against each other (fixed by R2-3's "up to date").
- **Re-running a plan duplicates started tickets:** the idempotency lookup only searches `factory:planned`, which the router removes when a ticket starts (V). Look up by marker across all issues.
- **Watchdog trusts "a record exists":** a failed label step after a `stopped` record leaves no flag (V). Read the record; retry the label/comment steps.
- **Base silently becomes `main` on an API blip** in "Validate payload" (no retry; any failure = main) (V). Retry; fail unless a definite 404.
- **Design roles told to write `--body-file` files the guard blocks** outside their `write_paths` (V: the architect hit the guard twice on #9; the others recovered). Exempt paths outside the project from `write_paths`, or use `--body`.
- **Post-run check for design roles skips merge commits** and fails open on API errors; `design-gate` runs the PR's own `plan-tickets.sh` (V). Also check `FILES` against the protected list for every role; run the validator from `main`.
- **`feature_red` vs `ci_red` race** on the brief's own coder pushes during the final pass (V); tickets' CI-fix still runs while the brief is `needs-human`.
- **Reviewer:** can approve a commit other than the one in Context (no head re-check before submitting); `/review` dispatches without CI but the prompt says "CI already passed"; doesn't read the coder's PR comments in round 2+; final-round rule counts rounds differently from the router; a final-pass "For a person" still goes to the coder (V).
- **Self-review's `git diff <base>...HEAD`** probably doesn't resolve on non-main checkouts (only `origin/main` is fetched) (S). Use `origin/<base>`.
- **Spec question rounds are off by one** (only one round possible) and blocked comments count as questions (V).
- **Round count fails silently to 1** on an API error and can be inflated by outsiders' reviews, resetting the CI-fix limit (V). Fail loudly; count only bot/writer reviews.
- **Coder entry points:** `/code` on a ticket with no PR doesn't say to create the branch/PR; re-adding `factory:ready` with an existing branch breaks `git checkout -b` (V). One shared rule: "if the branch exists, work on it; open the PR if missing".
- **Console:** lists stop at 100 (runs, artifacts, issues, PRs, timeline items) so long runs and older tickets drop out; artifacts accepted from any workflow and unzipped without limits; a brief's design PR disappears once its feature PR exists; no Host/Origin check on the local API (another site can burn the rate limit); thread/run views uncached; one failing call breaks the page (V).

### Low

Guard path handling (`./.github/x`, `//`, `notebook_path`, bad JSON fails open); renames of protected files not detected (`previous_filename`); sessions saved after a stop; `design-gate` decides by branch name (a ticket PR could add a plan file); design-stage approval baseline counts outsiders' approvals; `ready_of`/"all closed" count "closed as not planned" as done; update-branch failures other than conflicts still dispatch the coder; spec/architect `write_paths` cover every brief's spec, not just their own; console stage/lane gaps (no Done lane for briefs), stalled detection, times computed during render, only one file marked `server-only`; prompt wording mismatches (ticket body doesn't *end* with "Part of brief", `gh run view` given a URL, CLAUDE.md's npm/notes rules apply to design roles, final-pass header vs contract, a person can't send the design back to an earlier stage).

### Sound, per the reviewers

No shell/jq/expression injection in the router or runner (untrusted text only via `jq --arg`, `gh -f`, `env:`, random heredoc delimiters); fork PRs excluded on every router path; `can_write` fails closed; role files, config and guard come from `main`; `GH_TOKEN` never at job level; the console never writes to GitHub, never exposes the token and renders untrusted text safely; every trigger has role instructions; report fields match the classifier.

## Confirmed clean

Workflow expression injection is largely clean: payload values go through `env:`, output delimiters are random, logins use a restricted charset.
