import type { Prisma } from "@/app/generated/prisma/client";
import { db } from "@/lib/db";
import { overlapWhere } from "@/lib/repo/bookings";
import type { SeriesInput } from "@/lib/validation/series";

// Series data access (ADR-002, ADR-004, ADR-006). Occurrences are ordinary Booking rows
// with `seriesId` set, so list, count and single cancel need no series-specific code.

// The fields a series exposes in results and API responses (ADR-004). `createdAt` stays internal.
const seriesSelect = {
  id: true,
  guestName: true,
  room: true,
  timeZone: true,
  frequency: true,
  until: true,
  count: true,
} satisfies Prisma.SeriesSelect;

type Booking = Awaited<ReturnType<typeof db.booking.create>>;
export type Series = Prisma.SeriesGetPayload<{ select: typeof seriesSelect }>;

export type SeriesConflict = { startsAt: Date; endsAt: Date; conflictingId: number };

export type CreateSeriesResult =
  | { ok: true; series: Series; bookings: Booking[] }
  | { ok: false; error: "overlap"; conflicts: SeriesConflict[] };

// Creates a series and all of its occurrences, or nothing (spec R5–R7, ADR-006).
// Every occurrence is checked against confirmed bookings in the room with the shared overlap rule.
// The clash check and every write run in one transaction, so concurrent requests can't both win.
export async function createSeries(input: SeriesInput): Promise<CreateSeriesResult> {
  const occurrences = [...input.occurrences].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
  );
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];
  if (!first || !last) throw new Error("a series has at least one occurrence");

  return db.$transaction(async (tx) => {
    // One query for everything that could clash with any occurrence, earliest first.
    const candidates = await tx.booking.findMany({
      where: overlapWhere(input.room, first.startsAt, last.endsAt),
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true, endsAt: true },
    });

    // Same rule per occurrence, in memory: the earliest-starting booking it overlaps.
    const conflicts: SeriesConflict[] = [];
    for (const occ of occurrences) {
      const hit = candidates.find((b) => b.startsAt < occ.endsAt && b.endsAt > occ.startsAt);
      if (hit) conflicts.push({ startsAt: occ.startsAt, endsAt: occ.endsAt, conflictingId: hit.id });
    }
    if (conflicts.length > 0) return { ok: false, error: "overlap", conflicts };

    const series = await tx.series.create({
      data: {
        guestName: input.guestName,
        room: input.room,
        timeZone: input.timeZone,
        frequency: input.frequency,
        until: input.until ?? null,
        count: input.count ?? null,
      },
      select: seriesSelect,
    });
    await tx.booking.createMany({
      data: occurrences.map((occ) => ({
        guestName: input.guestName,
        room: input.room,
        startsAt: occ.startsAt,
        endsAt: occ.endsAt,
        status: "confirmed",
        seriesId: series.id,
      })),
    });
    const bookings = await tx.booking.findMany({
      where: { seriesId: series.id },
      orderBy: { startsAt: "asc" },
    });
    return { ok: true, series, bookings };
  });
}

export type SeriesWithBookings = { series: Series; bookings: Booking[] };

// A series plus all of its occurrences (any status) ordered by startsAt, or null (spec R8).
// One query, so the series and its bookings are read consistently.
export async function getSeries(id: number): Promise<SeriesWithBookings | null> {
  const row = await db.series.findUnique({
    where: { id },
    select: { ...seriesSelect, bookings: { orderBy: { startsAt: "asc" } } },
  });
  if (!row) return null;
  const { bookings, ...series } = row;
  return { series, bookings };
}

export type CancelSeriesResult =
  | { ok: true; series: Series; cancelled: Booking[] }
  | { ok: false; error: "not_found" | "already_cancelled" };

// Cancels every occurrence of a series that is still confirmed and starts after `now` (spec R11).
// Past and in-progress occurrences are left alone. Every read and write runs in one transaction,
// so of two concurrent cancels exactly one finds something to cancel (ADR-006).
export async function cancelSeries(id: number, now: Date = new Date()): Promise<CancelSeriesResult> {
  return db.$transaction(async (tx) => {
    const series = await tx.series.findUnique({ where: { id }, select: seriesSelect });
    if (!series) return { ok: false, error: "not_found" };

    const pending = await tx.booking.findMany({
      where: { seriesId: id, status: "confirmed", startsAt: { gt: now } },
      select: { id: true },
    });
    if (pending.length === 0) return { ok: false, error: "already_cancelled" };

    const ids = pending.map((b) => b.id);
    await tx.booking.updateMany({
      where: { id: { in: ids }, status: "confirmed" },
      data: { status: "cancelled" },
    });
    const cancelled = await tx.booking.findMany({
      where: { id: { in: ids } },
      orderBy: { startsAt: "asc" },
    });
    return { ok: true, series, cancelled };
  });
}
