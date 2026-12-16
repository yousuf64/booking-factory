---
brief: 9
tickets:
  - key: T1
    title: Add the Series model and Booking.seriesId
    depends_on: []
    body: |
      Add the data model for recurring bookings: a `Series` table and a nullable `seriesId` on every booking.

      ## Acceptance criteria

      - `prisma/schema.prisma` has a new `Series` model with exactly `id`, `guestName`, `room`, `timeZone` (String), `frequency` (String: `weekdays` | `weekly` | `biweekly`), `until String?` (`YYYY-MM-DD`), `count Int?`, `createdAt`, and the relation `bookings Booking[]`. There is **no status column** on `Series` (ADR-004).
      - `Booking` gets `seriesId Int?`, a relation to `Series` and `@@index([seriesId])`. The change is additive: existing rows get `null`. Apply it with `prisma db push` (no migrations in this repo, never `--force-reset`) and run `npx prisma generate`.
      - `GET /api/bookings` returns every booking with a `seriesId` field (`null` for single bookings). Nothing else in its response changes (R9).
      - `listBookings`, `countUpcomingBookings` and `cancelBooking` get **no** series-specific branches; `POST /api/bookings/{id}/cancel` behaves exactly as today (R10).
      - Integration test cleanup deletes `Booking` rows before `Series` rows (foreign key), wherever tests clean the database.

      ## Covers

      R9, R10 (schema side; occurrence behaviour is tested in T4 and T6) from the spec · follows ADR-001, ADR-002, ADR-004

      ## Tests

      - Integration: a booking created with `createBooking` has `seriesId: null`; `listBookings` returns rows with `seriesId`.
      - Existing unit, integration and e2e tests still pass unchanged.
      - E2E: extend `tests/e2e/bookings-api.spec.ts` so `GET /api/bookings` items have `seriesId: null`.

      ## Out of scope

      Any series repo function, route or validation (T2–T6).

  - key: T2
    title: Recurrence expansion in lib/recurrence.ts
    depends_on: []
    body: |
      Turn a series rule into concrete UTC occurrences, keeping the local wall-clock time across DST, in a pure module using only `Intl`.

      ## Acceptance criteria

      - New `lib/recurrence.ts`, pure (no database, no I/O, no new dependency). It imports nothing from `lib/db`, `lib/repo` or any new package (ADR-005).
      - Exports `isValidTimeZone(tz)`: `true` when `new Intl.DateTimeFormat("en-US", { timeZone: tz })` doesn't throw (e.g. `Europe/London`, `UTC`), `false` otherwise (e.g. `Mars/Olympus`).
      - Exports `expandSeries({ startsAt, endsAt, timeZone, frequency, until?, count? })` returning `{ ok: true, occurrences: { startsAt: Date; endsAt: Date }[] }` or `{ ok: false, path: ("startsAt" | "until" | "count")[], message }`.
      - Follows the algorithm in ADR-005 exactly: read the first occurrence's local date/weekday/`HH:mm` with `formatToParts`; step through local calendar dates with `Date.UTC` arithmetic (`weekly` +7, `biweekly` +14, `weekdays` +1 skipping local Sat/Sun); convert with `localToInstant` (two candidate offsets at ±24h; both valid → earlier instant; neither valid → `guess − offA`, moving forward by the gap); `endsAt = startsAt + (first.endsAt − first.startsAt)`; stop at `count` or once the local date is after `until` (inclusive).
      - The first occurrence is always `startsAt`/`endsAt` as given.
      - Limits and issue paths: `weekdays` whose first occurrence is a local Saturday or Sunday → `path: ["startsAt"]`; `until` before the first local date → `["until"]`; more than 52 occurrences → `["until"]`; last start more than `365 × 24h` after the first start → `["until"]` or `["count"]`, whichever was given.

      ## Covers

      R2, R3, R4 from the spec · follows ADR-005

      ## Tests

      - Unit tests (`tests/unit/recurrence.test.ts`) with fixed 2027 dates for spec examples 1, 2 (DST start), 3, 4, 5, 7, 8, 9, 18 and 19 (spring-forward gap → `01:30Z`, following week back to 01:30 local), plus a fall-back case (e.g. 01:30 local in `Europe/London` on 2027-10-31) that picks the earlier instant, and a `UTC` case.

      ## Out of scope

      zod schemas (T3), anything that touches the database.

  - key: T3
    title: Series input and id validation schemas
    depends_on: [T2]
    body: |
      Validate `POST /api/series` bodies and series id params with zod, reusing the single-booking rules and attaching the expanded occurrences.

      ## Acceptance criteria

      - `lib/validation/booking.ts` exports the shared booking fields (`guestName`, `room`, `startsAt`, `endsAt`) and the time-check function (15-minute boundaries, `endsAt` after `startsAt`, at most 8 hours). `bookingInputSchema` behaves exactly as before (same issues, messages and paths).
      - New `lib/validation/series.ts` exports `seriesInputSchema`:
        - reuses the shared fields and time checks for the first occurrence;
        - `timeZone`: string refined with `isValidTimeZone`;
        - `frequency`: `z.enum(["weekdays", "weekly", "biweekly"])`;
        - `until`: `YYYY-MM-DD` that is a real calendar date (e.g. `2027-02-30` is rejected);
        - `count`: integer 1–52;
        - exactly one of `until` and `count` (both or neither → issue);
        - a `superRefine` that calls `expandSeries` and turns `{ ok: false }` into a custom issue with the returned `path` and `message` (only when the other checks pass);
        - a `transform` that attaches `occurrences` to the output. `SeriesInput` is `z.infer` of the output.
      - `seriesIdParamsSchema` has the same rules as `bookingIdParamsSchema` (digits only, positive, safe integer).

      ## Covers

      R1, R4 (as 400 issues), R8/R11 id rules from the spec · follows ADR-003, ADR-005

      ## Tests

      - Unit tests (`tests/unit/series-validation.test.ts`): a valid weekly body parses with `occurrences`; each broken field rule; unknown `frequency`; bad time zone (example 18); both/neither `until`/`count` (example 6); `count: 53` and `count: 0`; non-calendar `until`; weekend start for `weekdays` with path `["startsAt"]` (example 4); too many / over a year (examples 7, 8); `until` before start (example 9).
      - Unit tests for `seriesIdParamsSchema`: `"abc"`, `"0"`, `"-1"`, `"1.5"` rejected; `"3"` → `3`.
      - Existing `tests/unit/booking-validation.test.ts` passes unchanged.

      ## Out of scope

      Routes and repo functions (T4–T6).

  - key: T4
    title: Create a series with POST /api/series
    depends_on: [T1, T3]
    body: |
      Book a recurring meeting in one request; reject the whole series with every clash listed, all or nothing.

      ## Acceptance criteria

      - `lib/repo/bookings.ts` exports one overlap helper (e.g. `overlapWhere(room, startsAt, endsAt)`) returning the Prisma `where` for "confirmed booking in this room overlapping this range" (touching allowed, cancelled ignored). `createBooking` uses it and its behaviour doesn't change (ADR-006).
      - New `lib/repo/series.ts` with `createSeries(input)` doing every read and write inside one `db.$transaction(async (tx) => …)` using only `tx`: one query for confirmed bookings in the room overlapping `[first.startsAt, last.endsAt)` built from the shared helper, ordered by `startsAt`; in memory, each occurrence's earliest-starting overlapping booking. Any clash → `{ ok: false, error: "overlap", conflicts }` (ordered by occurrence `startsAt`) and nothing is written. Otherwise create the `Series` row, then the occurrences with `seriesId` set (`createMany`), and return `{ ok: true, series, bookings }` with bookings re-read in `startsAt` order.
      - `series` in results/responses has exactly `id, guestName, room, timeZone, frequency, until, count` (a `select`; `createdAt` isn't exposed) (ADR-004).
      - New `app/api/series/route.ts` (`POST`), copying `app/api/bookings/route.ts`, calls `await connection()` first:
        - body that isn't JSON, or fails `seriesInputSchema.safeParse` → `400 { error: "invalid_input", issues }`; no hand-built issue lists (ADR-003, ADR-005);
        - clash → `409 { error: "overlap", conflicts: [{ startsAt, endsAt, conflictingId }] }`;
        - success → `201 { series, bookings }` with header `Location: /api/series/{id}`; every booking is `status: "confirmed"` with `seriesId` set.
      - Occurrences show up in `GET /api/bookings` and in `GET /api/rooms/{room}/bookings/count` like single bookings (R9).

      ## Covers

      R1, R5, R6, R7, R9, R12 from the spec · follows ADR-001, ADR-002, ADR-003, ADR-004, ADR-005, ADR-006

      ## Tests

      - Integration (`tests/integration/series-repo.test.ts`, delete `Booking` before `Series` in cleanup): example 1 creates 4 rows with `seriesId`; example 10 clash creates neither series nor bookings and returns the conflict; examples 11 (touching) and 12 (cancelled booking) succeed; example 13 lists every clashing Monday against series 1's occurrence ids; two concurrent overlapping `createSeries` calls (`Promise.all`) → exactly one `ok`; `createBooking` still rejects overlaps and allows touching.
      - E2E (`tests/e2e/series-api.spec.ts`, following `bookings-api.spec.ts`): `201` with `Location` and body shape; `400` for invalid JSON, both/neither `until`/`count`, bad time zone; `409` with `conflicts`; occurrences appear in `GET /api/bookings` and the room count (example 17, first half).

      ## Out of scope

      Reading or cancelling a series (T5, T6). Any UI.

  - key: T5
    title: Read a series with GET /api/series/{id}
    depends_on: [T4]
    body: |
      Let a client see a series and the status of each of its occurrences.

      ## Acceptance criteria

      - `getSeries(id)` in `lib/repo/series.ts` returns the series (exactly `id, guestName, room, timeZone, frequency, until, count`) plus all of its bookings, any status, ordered by `startsAt`, or `null` (ADR-004, ADR-006).
      - New `app/api/series/[id]/route.ts` (`GET`), calls `await connection()` first:
        - id parsed with `seriesIdParamsSchema`; not a positive integer → `400 { error: "invalid_input", issues }`;
        - unknown id → `404 { error: "not_found" }`;
        - otherwise `200 { series, bookings }` (same shape as `POST /api/series`), including cancelled occurrences with their status.

      ## Covers

      R8 from the spec · follows ADR-001, ADR-002, ADR-003, ADR-004, ADR-006

      ## Tests

      - Integration: `getSeries` returns the series and its bookings in order; includes a cancelled occurrence (cancel one with `cancelBooking`); unknown id → `null`.
      - E2E (`tests/e2e/series-api.spec.ts` or a new `series-read.spec.ts`): create then `GET` → `200` with the same shape; `GET /api/series/abc` → `400`; `GET /api/series/999999` → `404`.

      ## Out of scope

      Cancelling a series (T6), editing a series.

  - key: T6
    title: Cancel a series with POST /api/series/{id}/cancel
    depends_on: [T4]
    body: |
      Cancel the rest of a series in one request, leaving past and in-progress occurrences alone.

      ## Acceptance criteria

      - `cancelSeries(id, now = new Date())` in `lib/repo/series.ts`, all inside one `db.$transaction(async (tx) => …)` using only `tx` (ADR-006): series missing → `{ ok: false, error: "not_found" }`; ids of its bookings with `status: "confirmed"` and `startsAt > now`; none → `{ ok: false, error: "already_cancelled" }`; else `updateMany` where `id in ids` and `status: "confirmed"`, re-read those rows and return `{ ok: true, series, cancelled }` (cancelled ordered by `startsAt`).
      - New `app/api/series/[id]/cancel/route.ts` (`POST`), calls `await connection()` first:
        - id parsed with `seriesIdParamsSchema`; not a positive integer → `400 { error: "invalid_input", issues }`;
        - unknown id → `404 { error: "not_found" }`;
        - nothing left to cancel → `409 { error: "already_cancelled" }`;
        - success → `200 { series, cancelled }`.
      - Past occurrences and one already in progress stay `confirmed`. The single-occurrence cancel (`POST /api/bookings/{id}/cancel`) is unchanged and affects only that occurrence (R10).
      - Cancelled occurrences no longer block new bookings or series (R12).

      ## Covers

      R10, R11, R12 (and R9's count side) from the spec · follows ADR-001, ADR-002, ADR-003, ADR-004, ADR-006

      ## Tests

      - Integration with a pinned `now`: example 15 (now = 2027-01-12 → cancels Jan 18 and 25; Jan 4 and 11 stay confirmed; again → `already_cancelled`); an in-progress occurrence isn't cancelled; unknown id → `not_found`; two concurrent `cancelSeries` calls (`Promise.all`) → exactly one `ok`; example 14 (cancel one occurrence with `cancelBooking`, the others stay confirmed, a new single booking in its slot succeeds); example 17 (`countUpcomingBookings` with now = 2027-01-01 → 4, then 3 after cancelling one).
      - E2E (`tests/e2e/series-cancel.spec.ts`): create a future series then cancel → `200` with `cancelled`; cancel again → `409`; `POST /api/series/abc/cancel` → `400`; `POST /api/series/999999/cancel` → `404` (example 16); cancelling one occurrence through `POST /api/bookings/{id}/cancel` → `200`.

      ## Out of scope

      Un-cancelling, a status column on `Series`, any UI.
---

# Plan: Recurring bookings (brief #9)

Six tickets, following the architecture's sequencing.

| Key | Ticket | Depends on |
|---|---|---|
| T1 | Series model + `Booking.seriesId` | — |
| T2 | `lib/recurrence.ts` (pure `Intl` expansion) | — |
| T3 | `seriesInputSchema` / `seriesIdParamsSchema` | T2 |
| T4 | `createSeries` + `POST /api/series` (shared overlap helper) | T1, T3 |
| T5 | `getSeries` + `GET /api/series/{id}` | T4 |
| T6 | `cancelSeries` + `POST /api/series/{id}/cancel` | T4 |

**Parallel work:** T1 and T2 can start together. T3 can start once T2 is merged (it doesn't need the schema). T5 and T6 can run in parallel after T4.

**Requirement coverage:** R1 (T3, T4) · R2–R3 (T2) · R4 (T2, T3) · R5–R7 (T4) · R8 (T5) · R9 (T1, T4, T6) · R10 (T1, T6) · R11 (T6) · R12 (T4, T6).

**Before marking tickets ready:**
- T1 changes the Prisma schema. It's additive (`prisma db push`, no `--force-reset`); any local or deployed database needs `prisma db push` after merge.
- T4, T5 and T6 all edit `lib/repo/series.ts` and `tests/e2e/series-api.spec.ts`-style files; T5 and T6 in parallel may need a small rebase on each other.
- No new dependencies anywhere (ADR-005 rejects a date library for now).
