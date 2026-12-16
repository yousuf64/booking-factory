import { connection } from "next/server";
import { errorResponse, getThread } from "@/lib/data/index.ts";

export async function GET(_req: Request, ctx: RouteContext<"/api/threads/[n]">) {
  await connection();
  const n = Number((await ctx.params).n);
  if (!Number.isInteger(n)) return Response.json({ error: "bad thread" }, { status: 400 });
  try {
    const view = await getThread(n);
    return view ? Response.json(view) : Response.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    return errorResponse(e);
  }
}
