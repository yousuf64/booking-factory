# Factory contract · v0

The interface between the factory's workflows and the console. The console stores nothing, so it can only show what workflows leave in GitHub in these exact shapes. Change this file and both sides together.

## Labels

| Label | Meaning | Set by |
|---|---|---|
| `factory:ready` | Ticket may be picked up by the coder | person (later: planner) |
| `factory:stage/building` | Coder is working on it | coder |
| `factory:stage/review` | PR is waiting for or in review | coder |
| `factory:needs-human` | Agents stopped; a person must decide | reviewer at the round limit |
| `factory:done` | Merged | person / merge |

## Branches and PRs

- Branch: `factory/<issue>`, e.g. `factory/12`.
- PR body contains `Closes #<issue>` and an **Assumptions** section.
- The thread number for a ticket is the **issue number**, also for runs on its PR.

## Run name

Every agent run sets `run-name` to:

```
<role> · #<thread> · r<round>
```

`role` is `coder` or `reviewer`. `round` starts at 1.

## Run record (artifact)

Name: `factory-run-<thread>-<role>-<run_id>` · file `record.json`:

```json
{
  "v": 0,
  "thread": 12,
  "role": "coder",
  "round": 2,
  "run_id": "49552924692",
  "trigger": "review_changes_requested",
  "session": "resumed",
  "session_id": "9cbc67f8-…",
  "turns": 22,
  "duration_s": 460,
  "outcome": "pushed",
  "failure": null,
  "started_at": "2026-12-15T10:34:00Z"
}
```

- `session`: `fresh` | `resumed`
- `outcome`: `pushed` | `pr_opened` | `blocked` | `approved` | `changes_requested` | `escalated` | `failed`
- `structured`: the role's structured output (coder: `outcome`, `pr_number`, `summary`; reviewer: `decision`, `blocking`, `summary`)
- `failure`: `null` | `max_turns` | `tests_failed` | `plan_limit` | `timeout` | `auth` | `error`

## Trace (artifact)

Name: `factory-trace-<thread>-<role>-<run_id>` · file `trace.json` = the action's execution file.

## Sessions (Actions cache)

- Path: `~/.claude/projects`
- Key: `claude-session-<thread>-<role>-<run_id>`; restore by prefix `claude-session-<thread>-<role>-` (newest wins).
- Every agent run executes in `main`'s context (routed via `repository_dispatch`), so all sessions share one cache scope.

## Notes

`.factory/notes/<issue>.md`, written by the coder before it finishes. The reviewer does not push; its findings live in its PR review comments, headed `**Reviewer · round <n> · …**`.

Format:

```md
# #12 · <ticket title>

## Decisions
- …

## Open
- …

## Next
- …
```

## Known limits (v0)

- One agent runs per thread at a time (concurrency group `factory-thread-<n>`). GitHub keeps only one *pending* run per group: a third request cancels the pending one, and a cancelled run leaves no record. Don't send `/code` or `/review` to a thread while an agent is busy on it.
- The `GH_TOKEN` env var is set only on steps that call `gh` themselves, never on the Claude step, so the agent pushes as `claude[bot]` (which triggers CI).

## Roles

Each role is one file, `.claude/agents/<role>.md`. The Markdown body is the role's prompt; the frontmatter's `factory:` block is its configuration:

```yaml
factory:
  model: claude-opus-5-5
  max_turns: 60
  playwright: true            # install a browser before the run
  allowed_tools: [Read, Edit, "Bash(npm:*)", …]
  output_schema: { type: object, properties: { … }, required: [ … ] }
```

The same file works as a local Claude Code subagent (which ignores the `factory:` block). The agent workflow reads role files and `.factory/config.yml` **from `main` only**, never from the PR branch, so an agent cannot change its own or another role's prompt, tools or limits.

## Controls

- Repo variable `FACTORY_PAUSED=true` stops all new agent runs.
- Factory-wide limits live in `.factory/config.yml`; per-role limits in the role's frontmatter.
