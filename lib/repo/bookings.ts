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
