import type { Prisma } from "@/app/generated/prisma/client";
import { db } from "@/lib/db";
import type { BookingInput } from "@/lib/validation/booking";

// The only module that talks to the bookings table (ADR-002).
// Routes and pages call these functions; they never import `db` directly.

export async function listBookings() {
  return db.booking.findMany({ orderBy: { startsAt: "asc" } });
}

// The one overlap rule (ADR-006): a confirmed booking in `room` whose range overlaps
// [startsAt, endsAt). Touching (one ends exactly when the other starts) is allowed;
// cancelled bookings are ignored. createBooking and createSeries both use it.
export function overlapWhere(room: string, startsAt: Date, endsAt: Date) {
  return {
    room,
    status: "confirmed",
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
  } satisfies Prisma.BookingWhereInput;
}

type Booking = Awaited<ReturnType<typeof db.booking.create>>;

export type CreateBookingResult =
  | { ok: true; booking: Booking }
  | { ok: false; error: "overlap"; conflictingId: number };

// Creates a confirmed booking unless it overlaps another confirmed booking in the same room.
// Touching (one ends exactly when the other starts) is allowed; cancelled bookings are ignored.
// The overlap check and the insert run in one transaction so concurrent requests can't both win.
export async function createBooking(input: BookingInput): Promise<CreateBookingResult> {
  return db.$transaction(async (tx) => {
    const conflict = await tx.booking.findFirst({
      where: overlapWhere(input.room, input.startsAt, input.endsAt),
      orderBy: { startsAt: "asc" },
      select: { id: true },
    });
    if (conflict) return { ok: false, error: "overlap", conflictingId: conflict.id };

    const booking = await tx.booking.create({
      data: {
        guestName: input.guestName,
        room: input.room,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        status: "confirmed",
      },
    });
    return { ok: true, booking };
  });
}

// Confirmed bookings in `room` that start after `now`. Unknown rooms count 0.
export async function countUpcomingBookings(room: string, now: Date = new Date()) {
  return db.booking.count({
    where: { room, status: "confirmed", startsAt: { gt: now } },
  });
}

// Every room that appears on at least one booking (any status), sorted by name, with its
// upcoming count: the same rule as `countUpcomingBookings` (confirmed, starts after `now`).
export async function listRoomsWithUpcoming(now: Date = new Date()) {
  const [rooms, upcoming] = await Promise.all([
    db.booking.findMany({ distinct: ["room"], select: { room: true }, orderBy: { room: "asc" } }),
    db.booking.groupBy({
      by: ["room"],
      where: { status: "confirmed", startsAt: { gt: now } },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(upcoming.map((g) => [g.room, g._count._all]));
  return rooms.map(({ room }) => ({ room, upcoming: counts.get(room) ?? 0 }));
}

// Cancel a booking. The status check and the write are one conditional update,
// so two concurrent cancels can't both succeed.
export async function cancelBooking(id: number) {
  const { count } = await db.booking.updateMany({
    where: { id, status: { not: "cancelled" } },
    data: { status: "cancelled" },
  });
  const booking = await db.booking.findUnique({ where: { id } });
  if (!booking) return { ok: false as const, error: "not_found" as const };
  if (count === 0) return { ok: false as const, error: "already_cancelled" as const };
  return { ok: true as const, booking };
}
