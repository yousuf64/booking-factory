# ADR-002: Data access only through the repository layer

**Status:** accepted · 2026-12-15

## Decision

All database access goes through functions in `lib/repo/`. Route handlers, pages and components call those functions and never import `lib/db.ts` or the Prisma client directly.

## Why

- One place to find and test every query.
- Business rules that depend on data (for example "no overlapping bookings") live next to the queries they need.
- The database can change without touching routes or UI.

## How the reviewer checks it

Any import of `@/lib/db` or `@/app/generated/prisma` outside `lib/repo/` (and `lib/db.ts` itself, and tests) is a finding.
