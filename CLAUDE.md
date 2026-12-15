# Booking app · conventions for agents and people

This repo is built by the agentic software factory. Agents (coder, reviewer) and people follow the same rules.

@AGENTS.md

## Stack

Next.js 16 (App Router, Cache Components on) · TypeScript · SQLite via Prisma 7 (better-sqlite3 adapter) · zod · Vitest · Playwright. See `docs/adr/001-stack.md`.

## Layout

| Path | What lives there |
|---|---|
| `app/` | Pages and route handlers. `app/api/bookings/route.ts` is the example to copy. |
| `lib/repo/` | The only code that touches the database (ADR-002). |
| `lib/validation/` | zod schemas for every input (ADR-003). |
| `lib/db.ts` | Prisma client. Import it only from `lib/repo/`. |
| `prisma/schema.prisma` | Data model. After changing it run `npx prisma generate`. |
| `tests/unit/`, `tests/integration/` | Vitest. Integration tests use a fresh throwaway SQLite file. |
| `tests/e2e/` | Playwright against a production build. |
| `.factory/` | Factory contract, config and per-ticket notes. |

## Commands

```bash
npm install            # also generates the Prisma client
npm run typecheck
npm run lint
npm test               # unit + integration
npm run test:e2e       # needs: npx playwright install chromium
```

Run `typecheck`, `lint` and `test` before every push. Run `test:e2e` when you change pages or routes.

## Rules

1. **Every change has tests.** New behaviour gets a unit or integration test; new pages or flows get an e2e test.
2. **Data access only through `lib/repo/`** (ADR-002). Routes and pages never import `db`.
3. **Validate all input with zod at the boundary** (ADR-003). Return `400` with the zod issues for bad input.
4. **Route handlers and pages that read the database call `await connection()` first** (Cache Components is on).
5. **Never use `prisma db push --force-reset` or other destructive database commands.** Tests create fresh database files themselves.
6. **Stay inside the ticket.** If something outside the ticket needs changing, note it under *Open* in the notes file instead of doing it.
7. **Write the notes file before you finish:** `.factory/notes/<issue>.md` (see `.factory/contract.md`).
8. **Don't upgrade or add dependencies** unless the ticket asks for it. Ignore framework upgrade reminders; note them under *Open* instead.
9. If a decision contradicts an ADR, do not silently deviate: say so in the PR and notes so a person can decide.
