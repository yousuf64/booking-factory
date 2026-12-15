import { db } from "@/lib/db";
import type { BookingInput } from "@/lib/validation/booking";

// The only module that talks to the bookings table (ADR-002).
// Routes and pages call these functions; they never import `db` directly.

export async function listBookings() {
  return db.booking.findMany({ orderBy: { startsAt: "asc" } });
}

// Confirmed bookings that start after `now`, soonest first.
export async function listUpcomingBookings(now: Date) {
  return db.booking.findMany({
    where: { status: "confirmed", startsAt: { gt: now } },
    orderBy: { startsAt: "asc" },
  });
}

export async function createBooking(input: BookingInput) {
  return db.booking.create({ data: input });
}
