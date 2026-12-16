import { connection } from "next/server";
import { createSeries } from "@/lib/repo/series";
import { seriesInputSchema } from "@/lib/validation/series";

// POST /api/series: create a recurring series, all or nothing (spec R1–R7).
// Follows app/api/bookings/route.ts: connection() first, zod at the boundary, data via lib/repo.
export async function POST(request: Request) {
  await connection();

  // A body that isn't JSON is parsed as `undefined`, so zod reports it like any other bad input.
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = seriesInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }

  const result = await createSeries(parsed.data);
  if (!result.ok) {
    return Response.json({ error: "overlap", conflicts: result.conflicts }, { status: 409 });
  }

  return Response.json(
    { series: result.series, bookings: result.bookings },
    { status: 201, headers: { Location: `/api/series/${result.series.id}` } },
  );
}
