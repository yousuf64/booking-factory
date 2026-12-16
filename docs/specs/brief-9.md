# Spec: Recurring bookings (brief #9)

## Problem
Teams book the same room for the same meeting every week, daily or every two weeks (stand-ups, 1:1s, planning). Today they create each booking by hand, forget some, and the room gets double-booked. They need to book a recurring meeting once through the API, find out about clashes before anything is created, and cancel either one occurrence or the rest of the series.

## Behaviour

### Creating a series — `POST /api/series`

**R1 · Input.** The JSON body has:

| Field | Rules |
|---|---|
| `guestName` | same rules as single bookings (trimmed, 1–100 chars) |
| `room` | same rules as single bookings (trimmed, 1–50 chars) |
| `startsAt`, `endsAt` | the **first occurrence**, ISO instants with the same rules as single bookings: on 15-minute boundaries, `endsAt` after `startsAt`, at most 8 hours long |
| `timeZone` | an IANA time zone name (e.g. `Europe/London`, `UTC`) |
| `frequency` | `"weekdays"` (every Monday–Friday), `"weekly"` or `"biweekly"` (every two weeks) |
| `until` | a calendar date `YYYY-MM-DD`, inclusive, read in `timeZone` |
| `count` | an integer from 1 to 52: total number of occurrences, including the first |

Exactly one of `until` and `count` must be given. Any rule broken, an unknown field value, a body that isn't JSON, or both/neither of `until` and `count` → `400` with `{ error: "invalid_input", issues }` (ADR-003). Nothing is created.

**R2 · Occurrence dates.** The first occurrence is `startsAt`–`endsAt`. Its local date, weekday and wall-clock start time are read in `timeZone`.
- `weekly`: the same weekday every 7 days.
- `biweekly`: the same weekday every 14 days.
- `weekdays`: every Monday–Friday (local, in `timeZone`) from the first occurrence on. No holiday calendar. If the first occurrence falls on a Saturday or Sunday → `400` `invalid_input` (issue on `startsAt`).

Occurrences are generated until `count` is reached, or while the local date is on or before `until`.

**R3 · Same local time across DST.** Every occurrence starts at the first occurrence's local wall-clock time in `timeZone`, so a 09:00 stand-up stays at 09:00 local time when daylight saving time starts or ends. Each occurrence lasts exactly as long as the first (`endsAt − startsAt`). If the local start time doesn't exist on a date (the clocks spring forward), the occurrence starts at the first valid instant after the gap: the local time moves forward by the size of the gap. If the local time happens twice (the clocks fall back), the earlier instant is used.

**R4 · Limits.** A series has at most 52 occurrences, and its last occurrence starts at most 1 year (365 days) after the first occurrence's start. An `until` that produces more than 52 occurrences, or an `until`/`count` that ends more than a year out → `400` `invalid_input`. An `until` before the first occurrence's local date → `400` `invalid_input`.

**R5 · Clashes reject the whole series.** Each occurrence is checked against **confirmed** bookings in the same room, including occurrences of other series, using the same rule as single bookings: touching (one ends exactly when the other starts) is allowed, and cancelled bookings are ignored. If one or more occurrences clash, the response is `409`:

```json
{ "error": "overlap",
  "conflicts": [ { "startsAt": "<occurrence start>", "endsAt": "<occurrence end>", "conflictingId": 12 } ] }
```

`conflicts` lists **every** clashing occurrence, ordered by `startsAt`. Each item gives the earliest-starting booking it clashes with. Nothing is created.

**R6 · All or nothing.** Checking for clashes and creating the series and all its occurrences happen atomically. Two requests running at the same time can't both create overlapping bookings, and a failure never leaves a partial series.

**R7 · Success.** `201` with a `Location: /api/series/{id}` header and:

```json
{ "series": { "id": 3, "guestName": "...", "room": "...", "timeZone": "...", "frequency": "weekly",
              "until": "2027-03-31" | null, "count": 10 | null },
  "bookings": [ /* every occurrence, ordered by startsAt */ ] }
```

Each occurrence is a normal booking (`status: "confirmed"`) that also has a `seriesId`.

### Reading

**R8 · `GET /api/series/{id}`** → `200` `{ series, bookings }` (same shape as R7, including cancelled occurrences with their status). An `id` that isn't a positive integer → `400` `invalid_input`. An unknown id → `404` `{ error: "not_found" }`.

**R9 · Existing lists include occurrences.** `GET /api/bookings` returns occurrences like any other booking. Every booking now has a `seriesId` field (`null` for single bookings). `GET /api/rooms/{room}/bookings/count` counts confirmed upcoming occurrences like single bookings. Otherwise neither endpoint changes.

### Cancelling

**R10 · One occurrence.** The existing `POST /api/bookings/{id}/cancel` cancels a single occurrence, with the same behaviour and responses as today (`200`, `404 not_found`, `409 already_cancelled`, `400` for a bad id). The other occurrences and the series aren't affected.

**R11 · Whole series — `POST /api/series/{id}/cancel`.** This cancels every occurrence of the series that is still `confirmed` and starts after now. Past occurrences, and any occurrence already in progress, are left as they are. Response `200` `{ series, cancelled: [/* the bookings just cancelled, ordered by startsAt */] }`. If nothing is left to cancel (every future occurrence is already cancelled, or all occurrences are in the past) → `409` `{ error: "already_cancelled" }`. Unknown id → `404` `{ error: "not_found" }`. An id that isn't a positive integer → `400` `invalid_input`. If two cancels run at the same time, exactly one succeeds.

**R12 · Freed slots.** Cancelled occurrences no longer block new bookings or series (cancelled bookings are ignored by the clash check).

## Examples

All times are local to `Europe/London` unless they're marked Z.

1. **Weekly by count.** First occurrence Mon 2027-01-04 09:00–09:15 (`2027-01-04T09:00Z`–`09:15Z`), `weekly`, `count: 4`, room A empty → `201`, 4 bookings on Jan 4, 11, 18 and 25, each 09:00–09:15Z.
2. **Weekly across DST.** First occurrence Mon 2027-03-22 09:00 local (`09:00Z`), `weekly`, `count: 3` → occurrences at `2027-03-22T09:00Z`, `2027-03-29T08:00Z` and `2027-04-05T08:00Z` (still 09:00 local; BST started on 28 March).
3. **Weekdays by until.** First occurrence Thu 2027-01-07 09:00, `weekdays`, `until: "2027-01-12"` → 4 occurrences: Thu 7, Fri 8, Mon 11, Tue 12.
4. **Weekdays starting on a weekend.** First occurrence Sat 2027-01-09, `weekdays` → `400` `invalid_input`, issue path `["startsAt"]`.
5. **Biweekly.** First occurrence Wed 2027-01-06 14:00, `biweekly`, `until: "2027-02-03"` → Jan 6, Jan 20, Feb 3 (`until` is inclusive).
6. **Both or neither end given.** `count: 4` and `until: "2027-02-01"` → `400`. Neither → `400`.
7. **Too many.** `weekdays` from 2027-01-04 with `until: "2027-12-31"` (more than 52 occurrences) → `400`. `count: 53` → `400`. `count: 52` with `weekly` → `201` (the last occurrence is 357 days after the first).
8. **Over a year.** `biweekly` with `count: 30` (the last occurrence is 406 days out) → `400`.
9. **`until` before the start.** First occurrence 2027-01-10, `until: "2027-01-09"` → `400`. `until: "2027-01-10"` → `201` with 1 occurrence.
10. **Clash.** Room A has confirmed booking #12 on 2027-01-18 09:00–10:00Z. Example 1's request → `409` with `conflicts: [{ startsAt: "2027-01-18T09:00:00.000Z", endsAt: "2027-01-18T09:15:00.000Z", conflictingId: 12 }]`. No booking or series is created.
11. **Touching isn't a clash.** Booking #12 is instead 08:00–09:00Z on Jan 18 → `201`.
12. **A cancelled booking doesn't block.** Booking #12 is cancelled → `201`.
13. **Clash with another series.** Series 1 holds Mondays 09:00 in room A. A second weekly series on the same Mondays at 09:00 in room A → `409`, with every clashing Monday listed against series 1's occurrence ids.
14. **Cancelling one occurrence.** Cancel the Jan 18 occurrence of example 1 → `200`. `GET /api/series/{id}` shows 3 confirmed and 1 cancelled. A new single booking on Jan 18 09:00–09:15Z in room A → `201`.
15. **Cancelling the series.** Now = 2027-01-12. Series from example 1 → `200`, with `cancelled` = the Jan 18 and Jan 25 occurrences. Jan 4 and Jan 11 stay confirmed. Cancelling again → `409 already_cancelled`.
16. **Series id errors.** `POST /api/series/abc/cancel` → `400`. `POST /api/series/999/cancel` (unknown) → `404`.
17. **Count includes occurrences.** Now = 2027-01-01. After example 1, `GET /api/rooms/A/bookings/count` → `upcoming: 4`. After cancelling one occurrence → `3`.
18. **Bad time zone.** `timeZone: "Mars/Olympus"` → `400`.
19. **Spring-forward gap.** In `Europe/London`, a weekly series at 01:30 local that reaches Sun 2027-03-28 → that occurrence starts at 02:30 BST (`01:30Z`), and the following week's is back to 01:30 local.

## Out of scope
- Changing the time of one occurrence, or editing a series after it's created (brief: not now).
- Calendar invites or email (brief: not now).
- A UI for creating or cancelling series. The API is enough. Existing pages show occurrences as ordinary bookings, if they list bookings at all.
- Holiday calendars, or skipping specific dates when creating a series.
- Frequencies other than weekdays, weekly and two-weekly (monthly, custom days of the week, and so on).
- Creating a series with its clashing occurrences skipped.
- Un-cancelling occurrences or series.

## Assumptions
- Endpoint paths are `POST /api/series`, `GET /api/series/{id}` and `POST /api/series/{id}/cancel`. The frequency values are `weekdays`, `weekly` and `biweekly`.
- `GET /api/series/{id}` isn't asked for in the brief. It's added so a person or client can see a series and which of its occurrences are cancelled.
- The first occurrence follows the same rules as a single booking (15-minute boundaries, at most 8 hours). As with single bookings today, there's no rule against starting in the past.
- `count: 1`, or an `until` equal to the first date, is allowed and creates a one-occurrence series.
- "1 year" means the last occurrence starts at most 365 days after the first one.
- Each occurrence lasts exactly as long as the first, in elapsed time. When the local start time doesn't exist, it moves forward by the size of the DST gap; when it happens twice, the earlier instant is used.
- Each `conflicts` item gives one conflicting booking (the earliest-starting one), matching today's single-booking `conflictingId`.
- Cancelling a series only touches occurrences that start after now. One already in progress isn't cancelled. A series has no stored status of its own: it's "cancelled" when nothing in its future is left to cancel.
- Cancelling a single occurrence keeps today's endpoint and responses, with no series-specific behaviour.
- Single bookings gain `seriesId: null` in API responses. That's the only change to existing response shapes.

## Answers
Asked on the brief (round 1):
1. Clashes: reject the whole series with 409 and list every clashing occurrence?
2. End of series: `until` or `count`, exactly one, with a cap of 52 occurrences and 1 year?
3. Time zone: an IANA time zone in the request, keeping the local wall-clock time across DST?
4. Weekdays: Mon–Fri in the series' time zone, with no holiday calendar? The weekday for weekly/biweekly comes from the first occurrence?
5. Cancelling a series: only future confirmed occurrences, `409 already_cancelled` if none are left, single occurrences through the existing cancel endpoint?

Answer: "defaults are fine" (all defaults accepted).

## Architecture

### Data model (ADR-004)
- New `Series` model: `id`, `guestName`, `room`, `timeZone`, `frequency` (string: `weekdays` | `weekly` | `biweekly`), `until String?` (`YYYY-MM-DD`), `count Int?`, `createdAt`, `bookings Booking[]`. It has no status column.
- `Booking` gets `seriesId Int?`, a relation to `Series` and `@@index([seriesId])`. The change is additive: existing rows get `null`. Apply it with `prisma db push` (the repo has no migrations) and then `npx prisma generate`.
- Each occurrence is stored as an ordinary `Booking` row. Nothing changes in `listBookings`, `countUpcomingBookings` or `cancelBooking`. R9 and R10 hold because the rows include `seriesId`.

### Modules
| Path | New / changed | What |
|---|---|---|
| `lib/recurrence.ts` | new | Pure functions `isValidTimeZone` and `expandSeries`, using only `Intl`. The DST algorithm and the limit issue paths are fixed in ADR-005. |
| `lib/validation/booking.ts` | changed | Exports the shared booking fields and the time-check function so the series schema can reuse them. `bookingInputSchema` behaves exactly as before. |
| `lib/validation/series.ts` | new | `seriesInputSchema` handles field rules, exactly one of `until`/`count`, and `expandSeries` in `superRefine`. Its output includes `occurrences`. Also `seriesIdParamsSchema`, with the same rules as `bookingIdParamsSchema`. |
| `lib/repo/bookings.ts` | changed | Exports the shared overlap `where` helper (ADR-006). `createBooking` uses it, and its behaviour doesn't change. |
| `lib/repo/series.ts` | new | `createSeries`, `getSeries` and `cancelSeries(id, now)`, each in one `db.$transaction` (ADR-006). |

### Routes (each calls `await connection()` first and copies `app/api/bookings/route.ts`)
| Route | File | Responses |
|---|---|---|
| `POST /api/series` | `app/api/series/route.ts` | `201` `{ series, bookings }` + `Location` · `400` invalid_input · `409` `{ error: "overlap", conflicts }` |
| `GET /api/series/{id}` | `app/api/series/[id]/route.ts` | `200` `{ series, bookings }` · `400` · `404` not_found |
| `POST /api/series/{id}/cancel` | `app/api/series/[id]/cancel/route.ts` | `200` `{ series, cancelled }` · `400` · `404` · `409` already_cancelled |

`series` in a response always has exactly `id, guestName, room, timeZone, frequency, until, count`. No pages change: the spec has no UI.

### ADRs that apply
- New: **ADR-004** (Series and materialised occurrence rows), **ADR-005** (recurrence expansion with `Intl`, called from zod, no new dependency), **ADR-006** (series writes in one transaction, one shared overlap rule).
- Existing: ADR-001 (`connection()`, Prisma + SQLite), ADR-002 (only `lib/repo/` touches the database; `lib/recurrence.ts` is pure and doesn't touch it), ADR-003 (every 400 comes from a zod schema in the `{ error: "invalid_input", issues }` shape).
- No ADR is superseded.

### Sequencing for the planner
1. **Schema first:** the `Series` model and `Booking.seriesId`. Check that the existing tests still pass and that `GET /api/bookings` shows `seriesId: null`.
2. **`lib/recurrence.ts` + unit tests.** It's pure, so it can run in parallel with step 1.
3. **`seriesInputSchema` / `seriesIdParamsSchema`**, after step 2. This step includes the shared-fields refactor of `booking.ts`.
4. **`createSeries` + `POST /api/series`**, after steps 1 and 3. This step includes the shared overlap helper in `bookings.ts`.
5. **`getSeries` + `GET /api/series/{id}`**, after step 4 (it needs a way to create series in tests).
6. **`cancelSeries` + `POST /api/series/{id}/cancel`**, after step 4, and can run in parallel with step 5. The integration tests cover R10–R12 and examples 14, 15 and 17 with a pinned `now`.

Notes for every ticket: integration tests that clean the database must delete `Booking` before `Series` (foreign key). Tests pin dates in 2027 and pass `now` explicitly where it matters. Each API ticket adds an e2e spec in `tests/e2e/`, following `bookings-api.spec.ts`.
