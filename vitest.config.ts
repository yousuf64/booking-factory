import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    globalSetup: ["tests/setup/test-db.ts"],
    env: { DATABASE_URL: "file:./test.db" },
    fileParallelism: false, // integration tests share one SQLite file
  },
});
