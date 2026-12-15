import { connection } from "next/server";
import { listBookings } from "@/lib/repo/bookings";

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
