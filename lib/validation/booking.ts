import { z } from "zod";

export const MAX_BOOKING_MS = 8 * 60 * 60 * 1000; // a booking lasts at most 8 hours
const SLOT_MS = 15 * 60 * 1000; // start and end fall on 15-minute boundaries

// True when the date is exactly on :00, :15, :30 or :45 with zero seconds and milliseconds.
export function isOnQuarterHour(date: Date): boolean {
  return date.getTime() % SLOT_MS === 0;
}

// Field rules shared by single bookings and a series' first occurrence.
export const bookingFields = {
  guestName: z.string().trim().min(1, "Guest name is required").max(100),
  room: z.string().trim().min(1, "Room is required").max(50),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
};

// Time checks shared by single bookings and series: 15-minute boundaries,
// `endsAt` after `startsAt`, at most 8 hours long.
export function checkBookingTimes(
  b: { startsAt: Date; endsAt: Date },
  ctx: z.RefinementCtx,
): void {
  const fail = (message: string, field: "startsAt" | "endsAt") => {
    ctx.addIssue({ code: "custom", message, path: [field] });
  };
  if (!isOnQuarterHour(b.startsAt)) {
    fail("Start time must fall on a 15-minute boundary", "startsAt");
  }
  if (!isOnQuarterHour(b.endsAt)) {
    fail("End time must fall on a 15-minute boundary", "endsAt");
  }
  if (b.endsAt <= b.startsAt) {
    fail("End time must be after start time", "endsAt");
  } else if (b.endsAt.getTime() - b.startsAt.getTime() > MAX_BOOKING_MS) {
    fail("A booking may last at most 8 hours", "endsAt");
  }
}

// Validation happens at the API boundary with zod (ADR-003).
export const bookingInputSchema = z.object(bookingFields).superRefine(checkBookingTimes);

export type BookingInput = z.infer<typeof bookingInputSchema>;

// Route param `[id]` for /api/bookings/{id}/...: a positive integer written in digits.
export const bookingIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, "Booking id must be a positive integer")
    .transform(Number)
    .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)),
});
