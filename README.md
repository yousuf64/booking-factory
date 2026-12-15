# Booking factory

A small room-booking app, built by an **agentic software factory** running on GitHub Actions. This repo is the POC for that factory: the app, the factory's workflows and its local console live together.

- **Conventions:** [`CLAUDE.md`](CLAUDE.md)
- **Architecture decisions:** [`docs/adr/`](docs/adr/)
- **Factory contract (workflows ↔ console):** [`.factory/contract.md`](.factory/contract.md)

## Run the app

```bash
npm install
cp .env.example .env
npm run db:push
npm run dev
```

## How work flows (slice 1)

1. A person adds `factory:ready` to an issue.
2. The **coder** agent opens a PR on `factory/<issue>`.
3. The **reviewer** agent approves or requests changes; the coder fixes (up to 3 rounds, then `factory:needs-human`).
4. A person merges.
