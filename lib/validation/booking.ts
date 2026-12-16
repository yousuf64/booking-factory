import { z } from "zod";

// Validation happens at the API boundary with zod (ADR-003).
export const bookingInputSchema = z
  .object({
    guestName: z.string().trim().min(1, "Guest name is required").max(100),
    room: z.string().trim().min(1, "Room is required").max(50),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
  })
  .refine((b) => b.endsAt > b.startsAt, {
    message: "End time must be after start time",
    path: ["endsAt"],
  });

export type BookingInput = z.infer<typeof bookingInputSchema>;

// Route param `[id]` for /api/bookings/{id}/...: a positive integer written in digits.
export const bookingIdParamsSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, "Booking id must be a positive integer")
    .transform(Number)
    .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)),
});
