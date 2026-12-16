import { connection } from "next/server";
import { errorResponse, getRunDetail } from "@/lib/data/index.ts";

export async function GET(_req: Request, ctx: RouteContext<"/api/runs/[id]">) {
  await connection();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "bad run id" }, { status: 400 });
  try {
    const detail = await getRunDetail(id);
    return detail ? Response.json(detail) : Response.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    return errorResponse(e);
  }
}
