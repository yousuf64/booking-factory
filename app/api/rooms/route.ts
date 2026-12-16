import { connection } from "next/server";
import { listRoomsWithUpcoming } from "@/lib/repo/bookings";

// GET /api/rooms → { rooms: [{ room, upcoming }] }
// Every room that appears on a booking (any status), sorted by name.
// `upcoming` = confirmed bookings in the room that start after now.
// No input, so nothing to validate.
export async function GET() {
  await connection();
  const rooms = await listRoomsWithUpcoming();
  return Response.json({ rooms });
}
