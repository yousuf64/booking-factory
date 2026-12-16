# ADR-005: Expand occurrences in a pure module using built-in `Intl`, called from the zod schema

**Status:** proposed · 2026-12-16

## Context

A series has to be turned into concrete UTC instants (spec R2–R4). The instants depend on an IANA time zone, have to keep the local wall-clock time across DST, and need defined behaviour in the spring-forward gap and the fall-back overlap (R3). Several rule violations only show up once the occurrences are known: weekdays starting on a weekend, more than 52 occurrences, more than 365 days, `until` before the first date. All of them must return `400 invalid_input` with zod issues (R1, ADR-003). The repo has no date library, and adding one needs a person's decision. The runtime is Node 24, where `Temporal` isn't available without a flag.

## Decision

- **`lib/recurrence.ts`**: pure functions, no database and no I/O. Uses only `Intl.DateTimeFormat`. It exports:
  - `isValidTimeZone(tz)`: `new Intl.DateTimeFormat("en-US", { timeZone: tz })` doesn't throw.
  - `expandSeries({ startsAt, endsAt, timeZone, frequency, until?, count? })` → `{ ok: true, occurrences: { startsAt: Date; endsAt: Date }[] } | { ok: false, path: ("startsAt" | "until" | "count")[], message }`.
- **Algorithm** (so every coder writes the same one):
  1. Read the first occurrence's local date, weekday and wall time (`HH:mm`) in `timeZone` with `Intl.DateTimeFormat(...).formatToParts`.
  2. Step through **local calendar dates** with UTC date arithmetic (`Date.UTC(y, m, d + n)`). Calendar dates don't depend on the zone. `weekly` steps +7, `biweekly` steps +14, `weekdays` steps +1 and skips local Saturday and Sunday.
  3. Turn each local date + wall time into an instant with `localToInstant(date, time, tz)`. Let `guess = Date.UTC(date, time)`, `offA = offset(tz, guess − 24h)` and `offB = offset(tz, guess + 24h)`. The candidates are `guess − offA` and `guess − offB`. Keep the candidates whose local date and time read back as `(date, time)`. If both are kept, use the **earlier** one (fall-back overlap). If one is kept, use it. If neither is kept (spring-forward gap), use `guess − offA`, the pre-transition offset, which moves the start forward by the size of the gap.
  4. `endsAt = startsAt + (first.endsAt − first.startsAt)` (elapsed duration).
  5. Stop at `count`, or once the local date is after `until`.
- **Limits and issue paths:** weekdays starting on a weekend → `["startsAt"]`. `until` before the first local date → `["until"]`. More than 52 occurrences → `["until"]`. Last start more than `365 × 24h` after the first start → `["until"]` or `["count"]`, whichever was given. The first occurrence is always `startsAt` as given.
- **`lib/validation/series.ts`** owns `seriesInputSchema`. It reuses the single-booking field rules and time checks. `lib/validation/booking.ts` exports the shared fields and the time-check function, and `bookingInputSchema` behaves exactly as before. The schema adds `timeZone` (refined with `isValidTimeZone`), `frequency: z.enum([...])`, `until` (`YYYY-MM-DD` that's a real calendar date), `count` (int 1–52) and the exactly-one-of rule. Then a `superRefine` calls `expandSeries` and turns `{ ok: false }` into an issue. A `transform` attaches `occurrences` to the parsed output, so the route hands the repo a ready list. The repo never expands rules.

## Options considered

1. **Pure `Intl` module, called from zod (chosen).** No new dependency. Easy to unit-test with fixed dates (spec examples 2, 3, 5, 7, 8, 19). Every 400 comes from one schema in the ADR-003 shape.
2. **Add a date library (`date-fns-tz`, `luxon`).** Gap and overlap handling would come built in, but it's a new dependency, which needs a person's decision. The algorithm above is about 40 lines. Not now.
3. **Expand in the repository layer and return a `{ ok: false, error: "invalid_input" }` result.** The route would need a second, hand-built issue list, so there would be two sources of 400s, against ADR-003's intent. No.
4. **`Temporal`.** Not available unflagged on Node 24. Revisit once the runtime ships it.

## Consequences

- DST correctness depends on the ICU data bundled with Node (full ICU is the default in official builds). Tests use `Europe/London` and `UTC`, which are always present.
- The schema's output type includes `occurrences`. `SeriesInput` is `z.infer` of the output.
- A future frequency (out of scope) is a new step rule in `expandSeries`.

## How the reviewer checks it

- `lib/recurrence.ts` imports nothing from `lib/db`, `lib/repo` or any new package.
- Unit tests cover spec examples 2 (DST start), 3, 4, 5, 7, 8, 9, 18 and 19 (gap), plus a fall-back case that picks the earlier instant.
- `POST /api/series` gets all of its 400s from `seriesInputSchema.safeParse`. No hand-built issue lists in the route or repo.
