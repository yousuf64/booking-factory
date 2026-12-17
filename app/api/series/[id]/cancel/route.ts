import { connection } from "next/server";
import { cancelSeries } from "@/lib/repo/series";
import { seriesIdParamsSchema } from "@/lib/validation/series";

// POST /api/series/{id}/cancel: cancel every future, still-confirmed occurrence of a series (spec R11).
// Follows app/api/bookings/[id]/cancel/route.ts.
export async function POST(_request: Request, ctx: RouteContext<"/api/series/[id]/cancel">) {
  await connection();

  const parsed = seriesIdParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }

  const result = await cancelSeries(parsed.data.id);
  if (!result.ok) {
    const status = result.error === "not_found" ? 404 : 409;
    return Response.json({ error: result.error }, { status });
  }
  return Response.json({ series: result.series, cancelled: result.cancelled });
}
