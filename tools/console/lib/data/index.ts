// The one place route handlers get factory data from. Server-only: the GitHub token stays here.
import "server-only";
import { config } from "./config.ts";
import { DemoSource } from "./demo-source.ts";
import { GitHubSource } from "./github-source.ts";
import type { FactorySource } from "./types.ts";

const source: FactorySource =
  config.source === "github" ? new GitHubSource(config.repo, config.bots) : new DemoSource();

let lastForced = 0;

export async function getSnapshot(fresh: boolean) {
  // Forced refreshes are limited to one per refreshFloorMs; others use the 30s cache.
  if (fresh && Date.now() - lastForced >= config.refreshFloorMs) {
    lastForced = Date.now();
    return source.snapshot({ fresh: true });
  }
  return source.snapshot();
}

export const getRunDetail = (runId: number) => source.runDetail(runId);
export const getThread = (n: number) => source.thread(n);

export function errorResponse(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  return Response.json({ error: message }, { status: 502 });
}
