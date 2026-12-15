# ADR-001: Stack

**Status:** accepted · 2026-12-15

## Decision

- **Next.js 16** with the App Router, Cache Components on, TypeScript.
- **SQLite** through **Prisma 7** with the `better-sqlite3` driver adapter.
- **zod** for input validation, **Vitest** for unit and integration tests, **Playwright** for end-to-end tests.

## Why

One language end to end, light enough to run in CI on every agent run, and well known to coding agents. SQLite keeps the POC free of database infrastructure.

## Consequences

- Pages and routes that read data must opt into request-time rendering with `await connection()`.
- Swapping to Postgres later means changing the Prisma provider and adapter, not application code, because data access is isolated (ADR-002).
