# ADR-006: Series writes are one repository transaction, with one shared overlap rule

**Status:** proposed · 2026-12-16

## Context

Creating a series checks up to 52 occurrences for clashes and inserts the series plus every occurrence. It must be all or nothing, and concurrent requests must not both create overlapping bookings (R5, R6). Cancelling a series updates many rows, has to return exactly the rows it cancelled, and must let exactly one of two concurrent cancels succeed (R11). Single bookings already do check-then-insert inside `db.$transaction` (`createBooking`). The overlap rule (same room, `confirmed`, `startsAt < other.endsAt && endsAt > other.startsAt`) must be identical for bookings and series (R5, R12).

## Decision

- **One overlap rule.** `lib/repo/bookings.ts` exports a helper, for example `overlapWhere(room, startsAt, endsAt)`, that returns the Prisma `where` for "confirmed booking in this room overlapping this range". `createBooking` and `createSeries` both use it. Single-booking behaviour doesn't change.
- **`lib/repo/series.ts`** holds the series functions, all inside one `db.$transaction(async (tx) => …)` each:
  - `createSeries(input)`: one query for confirmed bookings in the room overlapping `[first.startsAt, last.endsAt)`, ordered by `startsAt`. Then, in memory, each occurrence's earliest-starting overlapping booking (the same rule, applied per occurrence). If any occurrence clashes → `{ ok: false, error: "overlap", conflicts }` (ordered by occurrence `startsAt`) and nothing is written. Otherwise create the `Series` row, then the occurrences with `seriesId` set (`createMany`), and return `{ ok: true, series, bookings }` with the bookings re-read in `startsAt` order.
  - `getSeries(id)`: the series plus all of its bookings (any status) ordered by `startsAt`, or `null`.
  - `cancelSeries(id, now = new Date())`: in one transaction. Series missing → `not_found`. Find the ids of its bookings with `status: "confirmed"` and `startsAt > now`. None → `already_cancelled`. `updateMany` where `id in ids` and `status: "confirmed"`, re-read those rows and return `{ ok: true, series, cancelled }`. `now` is a parameter, like `countUpcomingBookings`, so tests can pin it.
- Routes map the results: `overlap` → `409 { error: "overlap", conflicts }`, `not_found` → `404`, `already_cancelled` → `409`, success → `201` with `Location` (create) or `200`.

## Options considered

1. **Interactive `db.$transaction` per operation (chosen).** Same pattern as `createBooking`, so it's consistent and reviewable. SQLite serialises write transactions, so a check and its write can't interleave with another writer.
2. **Check outside the transaction, then a batch `$transaction([...])` insert.** A concurrent request could slip in between the check and the insert, which breaks R6. No.
3. **Cancel with a single unconditional `updateMany` (like `cancelBooking`).** It can't tell which rows it changed, and R11 has to return them. It would need a new `cancelledAt` marker column. More schema for no benefit over option 1. No.
4. **A per-occurrence `findFirst` (52 queries) instead of one range query.** It would work, but it's slower and no simpler. The single-range query plus in-memory matching uses the same predicate. Either is acceptable if the reviewer sees the shared rule, but the range query is the default.

## Consequences

- Correct concurrency relies on SQLite's single-writer model, the same as the existing `createBooking`. Moving to Postgres (ADR-001) would need `Serializable` isolation or row locks for these functions and for `createBooking` alike.
- The overlap predicate lives in one place, so changes to the clash rule apply everywhere.

## How the reviewer checks it

- `createSeries` and `cancelSeries` each do every read and write inside a single `db.$transaction(async (tx) => …)`, using `tx` and never `db` inside it.
- `createBooking` and `createSeries` use the same exported overlap helper.
- Integration tests: a clash creates neither a series nor any booking (spec example 10); touching and cancelled bookings don't block (examples 11, 12); clashes against another series' occurrences (13); two concurrent `cancelSeries` calls (`Promise.all`) → exactly one `ok`; two concurrent overlapping `createSeries` calls → exactly one `ok`.
