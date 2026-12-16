// Demo mode: serves a snapshot captured from the real factory (npm run demo:capture), so the
// console can be shown and developed without a GitHub token or a running factory.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FactorySource, RunDetail, Snapshot, ThreadView } from "./types.ts";

const DIR = path.join(process.cwd(), "demo");

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path.join(DIR, file), "utf8")) as T;
  } catch {
    return null;
  }
}

export class DemoSource implements FactorySource {
  async snapshot(): Promise<Snapshot> {
    const s = await readJson<Snapshot>("snapshot.json");
    if (!s) throw new Error("No demo data: run `npm run demo:capture` first.");
    return { ...s, source: "demo" };
  }

  runDetail(runId: number): Promise<RunDetail | null> {
    return readJson<RunDetail>(`runs/${runId}.json`);
  }

  thread(number: number): Promise<ThreadView | null> {
    return readJson<ThreadView>(`threads/${number}.json`);
  }
}
