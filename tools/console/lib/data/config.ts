// Console settings, from tools/console/.env.local (see .env.example).
export const config = {
  source: (process.env.FACTORY_SOURCE === "github" ? "github" : "demo") as "github" | "demo",
  repo: process.env.FACTORY_REPO ?? "yousuf64/booking-factory",
  bots: {
    coder: process.env.FACTORY_CODER_BOT ?? "booking-factory-coder[bot]",
    reviewer: process.env.FACTORY_REVIEWER_BOT ?? "booking-factory-reviewer[bot]",
    designer: process.env.FACTORY_DESIGNER_BOT ?? "booking-factory-designer[bot]",
  },
  /** Minimum time between forced refreshes, so the Refresh button can't exhaust the API limit. */
  refreshFloorMs: 10_000,
};
