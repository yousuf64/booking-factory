import { connection } from "next/server";
import { cancelBooking } from "@/lib/repo/bookings";
import { bookingIdParamsSchema } from "@/lib/validation/booking";

// POST /api/bookings/{id}/cancel: set a booking's status to "cancelled".
export async function POST(_request: Request, ctx: RouteContext<"/api/bookings/[id]/cancel">) {
  await connection();

  const parsed = bookingIdParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }

  const result = await cancelBooking(parsed.data.id);
  if (!result.ok) {
    const status = result.error === "not_found" ? 404 : 409;
    return Response.json({ error: result.error }, { status });
  }
  return Response.json({ booking: result.booking });
}
