# ADR-004: A recurring series is a `Series` row plus ordinary `Booking` rows

**Status:** proposed · 2026-12-16

## Context

Brief #9 adds recurring bookings (`docs/specs/brief-9.md`). Occurrences have to show up in `GET /api/bookings` and the room count (R9). They have to block other bookings and series in the clash check (R5, R13), be cancellable one at a time through the existing cancel endpoint (R10), and keep their own status. A series has to keep its settings so `GET /api/series/{id}` can return them (R7, R8). A series can't be edited after it's created, and it has at most 52 occurrences (R4).

## Decision

- New model `Series`: `id`, `guestName`, `room`, `timeZone` (IANA name, stored as given), `frequency` (`"weekdays" | "weekly" | "biweekly"`, a string like `Booking.status`), `until` (`String?`, the `YYYY-MM-DD` from the request), `count` (`Int?`), `createdAt`. Exactly one of `until` and `count` is set. **No status column**: a series counts as "cancelled" when it has nothing left in the future to cancel (spec assumption).
- `Booking` gets `seriesId Int?` with a relation to `Series` and `@@index([seriesId])`. Single bookings have `seriesId = null`.
- Every occurrence is **materialised** as a `Booking` row (`status: "confirmed"`, same `guestName`/`room` as the series) when the series is created. After that it's a normal booking. The existing list, count, cancel and clash queries see it without any changes.
- API responses return a series with exactly these fields: `id, guestName, room, timeZone, frequency, until, count` (repo uses a `select`; `createdAt` isn't exposed). Bookings are returned as whole rows, so they now include `seriesId`.

## Options considered

1. **Materialised rows (chosen).** The clash check, list, count and single cancel all keep working because an occurrence is just a booking. There are at most 52 rows per series. The cost is storage, which is trivial here.
2. **Store only the rule and expand occurrences when they're read.** Clash checks would need to expand every series in the room, and cancelling one occurrence would need an "exceptions" table. List and count queries would have to merge real and virtual rows. Much more code in every existing query, so no.
3. **No `Series` table, only a shared `seriesKey` on bookings.** There would be nowhere to keep `timeZone`, `frequency`, `until` and `count` for `GET /api/series/{id}`, and no real id to put in `Location`. No.

## Consequences

- Schema change. It's applied with `prisma db push` (there are no migrations in this repo) and then `npx prisma generate`. It's additive: existing rows get `seriesId = null`.
- Tests that clean the database must delete `Booking` rows before `Series` rows, because of the foreign key.
- Editing a series later (out of scope) would mean rewriting rows. That's acceptable because editing is explicitly out of scope.

## How the reviewer checks it

- `prisma/schema.prisma` has a `Series` model as above and `Booking.seriesId Int?` with an index. There's no status column on `Series`.
- Creating a series inserts one `Booking` row per occurrence, with `seriesId` set.
- `listBookings`, `countUpcomingBookings` and `cancelBooking` don't get series-specific branches.
