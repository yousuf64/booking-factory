# Factory console

A local, read-only view of the agentic software factory in this repo: what needs a person, which agents are running, every run (why it ran, what the agent did) and a timeline per ticket. It reads only what the factory leaves in GitHub, as described in [`.factory/contract.md`](../../.factory/contract.md), and stores nothing.

## Run it

```bash
cd tools/console
npm install
cp .env.example .env.local      # FACTORY_SOURCE=demo or github
npm run build && npm start      # http://127.0.0.1:4870 (localhost only)
```

`npm run dev` works too where file watching is available.

- **Demo mode** (`FACTORY_SOURCE=demo`) serves the data in `demo/`, captured from the real factory. No token needed.
- **Live mode** (`FACTORY_SOURCE=github`) reads GitHub with your own `gh auth login` token (or `GITHUB_TOKEN`). The token stays in the local server process; the server only listens on 127.0.0.1.

Refresh the demo data from the live factory with `npm run demo:capture`.

## How it works

- `lib/data/github-source.ts` builds everything from labels, PRs, reviews, workflow runs and the factory's artifacts (`factory-run-*`, `factory-route-*`, `factory-trace-*`). Artifact contents are cached for the life of the process; the overall snapshot for 30 s.
- The pages poll `/api/snapshot`, `/api/runs/[id]` and `/api/threads/[n]`. **Refresh** skips the 30 s cache (at most once every 10 s); the auto-refresh interval is kept in the browser.
- Unknown outcomes and failure categories are shown as they are, so new factory versions don't break the console.

## Pages

| Page | Shows |
|---|---|
| Overview | Needs you (needs a person, approved and ready to merge, possibly stalled), agents running now, pipeline counts, recent runs |
| Board | Tickets by stage, derived from GitHub state |
| Runs | Per-role health from run records, why runs stopped, all agent runs |
| Run detail | Why it ran (router decision), facts, the agent's report, its tool calls, workflow steps |
| Ticket timeline | Labels, router decisions, agent runs, commits, CI, reviews and comments in order; current state; the notes file |
