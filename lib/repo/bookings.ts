import { db } from "@/lib/db";
import type { BookingInput } from "@/lib/validation/booking";

// The only module that talks to the bookings table (ADR-002).
// Routes and pages call these functions; they never import `db` directly.

export async function listBookings() {
  return db.booking.findMany({ orderBy: { startsAt: "asc" } });
}

export async function createBooking(input: BookingInput) {
  return db.booking.create({ data: input });
}

// Confirmed bookings in `room` that start after `now`. Unknown rooms count 0.
export async function countUpcomingBookings(room: string, now: Date = new Date()) {
  return db.booking.count({
    where: { room, status: "confirmed", startsAt: { gt: now } },
  });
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
