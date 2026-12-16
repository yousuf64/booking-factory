// Recurrence expansion for booking series (ADR-005).
// Pure: no database, no I/O, no dependencies beyond the built-in `Intl`.

export type Frequency = "weekdays" | "weekly" | "biweekly";

export type SeriesRule = {
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  frequency: Frequency;
  /** Inclusive local calendar date `YYYY-MM-DD`, read in `timeZone`. */
  until?: string;
  /** Total number of occurrences, including the first. */
  count?: number;
};

export type Occurrence = { startsAt: Date; endsAt: Date };

export type ExpandResult =
  | { ok: true; occurrences: Occurrence[] }
  | { ok: false; path: ("startsAt" | "until" | "count")[]; message: string };

export const MAX_OCCURRENCES = 52;
export const MAX_SPAN_MS = 365 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    formatters.set(tz, f);
  }
  return f;
}

type LocalParts = {
  /** Local calendar date as UTC midnight milliseconds. */
  date: number;
  /** Minutes since local midnight. */
  minutes: number;
};

function localParts(tz: string, instant: number): LocalParts {
  const parts = formatterFor(tz).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    date: Date.UTC(get("year"), get("month") - 1, get("day")),
    minutes: get("hour") * 60 + get("minute"),
  };
}

/** Zone offset (local − UTC) in ms at `instant`, to the minute. */
function offset(tz: string, instant: number): number {
  const { date, minutes } = localParts(tz, instant);
  const floored = Math.floor(instant / MINUTE_MS) * MINUTE_MS;
  return date + minutes * MINUTE_MS - floored;
}

/** Local date (UTC midnight ms) + wall time (minutes) in `tz` → instant (ms). */
export function localToInstant(date: number, minutes: number, tz: string): number {
  const guess = date + minutes * MINUTE_MS;
  const offA = offset(tz, guess - DAY_MS);
  const offB = offset(tz, guess + DAY_MS);
  const kept = [guess - offA, guess - offB].filter((candidate) => {
    const back = localParts(tz, candidate);
    return back.date === date && back.minutes === minutes;
  });
  if (kept.length > 0) return Math.min(...kept);
  // Spring-forward gap: the pre-transition offset moves the start forward by the gap.
  return guess - offA;
}

function parseLocalDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(y, m - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

function isWeekend(date: number): boolean {
  const day = new Date(date).getUTCDay();
  return day === 0 || day === 6;
}

function nextDate(date: number, frequency: Frequency): number {
  if (frequency === "weekly") return date + 7 * DAY_MS;
  if (frequency === "biweekly") return date + 14 * DAY_MS;
  let next = date + DAY_MS;
  while (isWeekend(next)) next += DAY_MS;
  return next;
}

export function expandSeries(rule: SeriesRule): ExpandResult {
  const { startsAt, endsAt, timeZone, frequency, until, count } = rule;
  const first = startsAt.getTime();
  const duration = endsAt.getTime() - first;
  const local = localParts(timeZone, first);
  const endPath: "until" | "count" = until !== undefined ? "until" : "count";

  if (frequency === "weekdays" && isWeekend(local.date)) {
    return {
      ok: false,
      path: ["startsAt"],
      message: "A weekdays series must start on a Monday to Friday in its time zone",
    };
  }

  if ((until === undefined) === (count === undefined)) {
    return { ok: false, path: [endPath], message: "Give exactly one of until and count" };
  }

  let untilDate: number | null = null;
  if (until !== undefined) {
    untilDate = parseLocalDate(until);
    if (untilDate === null) {
      return { ok: false, path: ["until"], message: "until must be a date YYYY-MM-DD" };
    }
    if (untilDate < local.date) {
      return {
        ok: false,
        path: ["until"],
        message: "until must not be before the first occurrence's date",
      };
    }
  } else {
    const n = count ?? 0;
    if (!Number.isInteger(n) || n < 1 || n > MAX_OCCURRENCES) {
      return {
        ok: false,
        path: ["count"],
        message: `count must be an integer from 1 to ${MAX_OCCURRENCES}`,
      };
    }
  }

  const occurrences: Occurrence[] = [{ startsAt: new Date(first), endsAt: new Date(endsAt.getTime()) }];
  let date = local.date;
  for (;;) {
    if (count !== undefined && occurrences.length >= count) break;
    date = nextDate(date, frequency);
    if (untilDate !== null && date > untilDate) break;
    if (occurrences.length >= MAX_OCCURRENCES) {
      return {
        ok: false,
        path: ["until"],
        message: `A series has at most ${MAX_OCCURRENCES} occurrences`,
      };
    }
    const start = localToInstant(date, local.minutes, timeZone);
    occurrences.push({ startsAt: new Date(start), endsAt: new Date(start + duration) });
  }

  const last = occurrences[occurrences.length - 1].startsAt.getTime();
  if (last - first > MAX_SPAN_MS) {
    return {
      ok: false,
      path: [endPath],
      message: "The last occurrence must start at most 365 days after the first",
    };
  }

  return { ok: true, occurrences };
}
