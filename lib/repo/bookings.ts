import { db } from "@/lib/db";
import type { BookingInput } from "@/lib/validation/booking";

// The only module that talks to the bookings table (ADR-002).
// Routes and pages call these functions; they never import `db` directly.

export async function listBookings() {
  return db.booking.findMany({ orderBy: { startsAt: "asc" } });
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
      where: {
        room: input.room,
        status: "confirmed",
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
      },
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
