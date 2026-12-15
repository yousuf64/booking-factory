import { connection } from "next/server";
import { createBooking, listBookings } from "@/lib/repo/bookings";
import { bookingInputSchema } from "@/lib/validation/booking";

// Example route: the pattern new endpoints should follow.
// - `await connection()` first: this reads the database, so it must run at request time
//   (Cache Components is on in next.config.ts).
// - Data access only through lib/repo (ADR-002).
// - Validate any input with the zod schemas in lib/validation (ADR-003).
export async function GET() {
  await connection();
  const bookings = await listBookings();
  return Response.json({ bookings });
}

export async function POST(request: Request) {
  await connection();

  // A body that isn't JSON is parsed as `undefined`, so zod reports it like any other bad input.
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = bookingInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }

  const result = await createBooking(parsed.data);
  if (!result.ok) {
    return Response.json({ error: "overlap", conflictingId: result.conflictingId }, { status: 409 });
  }

  return Response.json(
    { booking: result.booking },
    { status: 201, headers: { Location: `/api/bookings/${result.booking.id}` } },
  );
}
