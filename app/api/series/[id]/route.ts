import { connection } from "next/server";
import { getSeries } from "@/lib/repo/series";
import { seriesIdParamsSchema } from "@/lib/validation/series";

// GET /api/series/{id}: a series and every occurrence with its status (spec R8).
export async function GET(_request: Request, ctx: RouteContext<"/api/series/[id]">) {
  await connection();

  const parsed = seriesIdParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) {
    return Response.json({ error: "invalid_input", issues: parsed.error.issues }, { status: 400 });
  }

  const result = await getSeries(parsed.data.id);
  if (!result) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  return Response.json({ series: result.series, bookings: result.bookings });
}
