import { connection } from "next/server";
import { errorResponse, getSnapshot } from "@/lib/data/index.ts";

export async function GET(request: Request) {
  await connection();
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  try {
    return Response.json(await getSnapshot(fresh));
  } catch (e) {
    return errorResponse(e);
  }
}
