import { connection } from "next/server";
import { countUpcomingBookings } from "@/lib/repo/bookings";
import { roomParamSchema } from "@/lib/validation/room";

// GET /api/rooms/{room}/bookings/count → { room, upcoming }
// `upcoming` = confirmed bookings in the room that start after now.
export async function GET(_req: Request, ctx: RouteContext<"/api/rooms/[room]/bookings/count">) {
  await connection();
  const parsed = roomParamSchema.safeParse(await ctx.params);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }
  const { room } = parsed.data;
  const upcoming = await countUpcomingBookings(room);
  return Response.json({ room, upcoming });
}
