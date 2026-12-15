import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

// Start each test run from a brand-new throwaway database file, then apply the schema.
// (No `--force-reset`: the file is new, so nothing is destroyed. This also keeps the
// setup safe for agents running tests unattended.)
export default function setup() {
  for (const f of ["test.db", "test.db-journal"]) rmSync(f, { force: true });
  execSync("npx prisma db push", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
  });
}
