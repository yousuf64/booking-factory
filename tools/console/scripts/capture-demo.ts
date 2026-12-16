// Captures the real factory's current state into demo/ so demo mode matches the contract
// exactly. Run: npm run demo:capture   (uses your `gh` login; writes only to ./demo)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { GitHubSource } from "../lib/data/github-source.ts";
import { config } from "../lib/data/config.ts";

const out = path.join(process.cwd(), "demo");
const src = new GitHubSource(config.repo, config.bots);

const snap = await src.snapshot({ fresh: true });
await mkdir(path.join(out, "runs"), { recursive: true });
await mkdir(path.join(out, "threads"), { recursive: true });
await writeFile(path.join(out, "snapshot.json"), JSON.stringify(snap, null, 1));
console.log(`snapshot: ${snap.tickets.length} tickets, ${snap.agentRuns.length} agent runs`);

for (const r of snap.agentRuns) {
  const d = await src.runDetail(r.runId);
  if (d) await writeFile(path.join(out, "runs", `${r.runId}.json`), JSON.stringify(d, null, 1));
  process.stdout.write(".");
}
console.log(" runs done");

for (const t of snap.tickets) {
  const v = await src.thread(t.number);
  if (v) await writeFile(path.join(out, "threads", `${t.number}.json`), JSON.stringify(v, null, 1));
  console.log(`thread #${t.number}: ${v?.events.length ?? 0} events`);
}
