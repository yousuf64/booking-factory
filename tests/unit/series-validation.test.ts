import { describe, expect, it } from "vitest";
import { seriesIdParamsSchema, seriesInputSchema } from "@/lib/validation/series";

// Example 1: Mon 2027-01-04 09:00–09:15 Europe/London (= Z in winter), weekly, count 4.
const valid = {
  guestName: "Ada",
  room: "A",
  startsAt: "2027-01-04T09:00:00Z",
  endsAt: "2027-01-04T09:15:00Z",
  timeZone: "Europe/London",
  frequency: "weekly",
  count: 4,
};

function issues(body: unknown) {
  const result = seriesInputSchema.safeParse(body);
  expect(result.success).toBe(false);
  return result.error!.issues;
}

function paths(body: unknown) {
  return issues(body).map((i) => i.path);
}

describe("seriesInputSchema · valid bodies", () => {
  it("parses a weekly body and attaches the occurrences (example 1)", () => {
    const parsed = seriesInputSchema.parse(valid);
    expect(parsed.guestName).toBe("Ada");
    expect(parsed.startsAt).toBeInstanceOf(Date);
    expect(parsed.count).toBe(4);
    expect(parsed.occurrences.map((o) => o.startsAt.toISOString())).toEqual([
      "2027-01-04T09:00:00.000Z",
      "2027-01-11T09:00:00.000Z",
      "2027-01-18T09:00:00.000Z",
      "2027-01-25T09:00:00.000Z",
    ]);
    expect(parsed.occurrences[3].endsAt.toISOString()).toBe("2027-01-25T09:15:00.000Z");
  });

  it("trims guest name and room like single bookings", () => {
    const parsed = seriesInputSchema.parse({ ...valid, guestName: "  Ada ", room: " A " });
    expect(parsed.guestName).toBe("Ada");
    expect(parsed.room).toBe("A");
  });

  it("accepts until instead of count (example 5, biweekly)", () => {
    const parsed = seriesInputSchema.parse({
      ...valid,
      startsAt: "2027-01-06T14:00:00Z",
      endsAt: "2027-01-06T15:00:00Z",
      frequency: "biweekly",
      count: undefined,
      until: "2027-02-03",
    });
    expect(parsed.occurrences).toHaveLength(3);
  });

  it("accepts until equal to the first date (example 9)", () => {
    const parsed = seriesInputSchema.parse({
      ...valid,
      startsAt: "2027-01-10T09:00:00Z",
      endsAt: "2027-01-10T09:15:00Z",
      count: undefined,
      until: "2027-01-10",
    });
    expect(parsed.occurrences).toHaveLength(1);
  });

  it("accepts count 52 weekly (example 7)", () => {
    const parsed = seriesInputSchema.parse({ ...valid, count: 52 });
    expect(parsed.occurrences).toHaveLength(52);
  });
});

describe("seriesInputSchema · shared booking rules", () => {
  it.each([
    ["empty guest name", { guestName: "  " }, ["guestName"]],
    ["guest name over 100 chars", { guestName: "x".repeat(101) }, ["guestName"]],
    ["empty room", { room: "" }, ["room"]],
    ["room over 50 chars", { room: "x".repeat(51) }, ["room"]],
    ["start not a date", { startsAt: "soon" }, ["startsAt"]],
    ["start off a 15-minute boundary", { startsAt: "2027-01-04T09:05:00Z" }, ["startsAt"]],
    ["end off a 15-minute boundary", { endsAt: "2027-01-04T09:20:00Z" }, ["endsAt"]],
    ["end before start", { endsAt: "2027-01-04T08:00:00Z" }, ["endsAt"]],
    ["longer than 8 hours", { endsAt: "2027-01-04T17:15:00Z" }, ["endsAt"]],
  ])("rejects %s", (_name, override, path) => {
    expect(paths({ ...valid, ...override })).toContainEqual(path);
  });

  it("uses the same message as single bookings for the 8-hour limit", () => {
    const found = issues({ ...valid, endsAt: "2027-01-04T17:15:00Z" });
    expect(found.map((i) => i.message)).toContain("A booking may last at most 8 hours");
  });
});

describe("seriesInputSchema · series fields", () => {
  it("rejects an unknown frequency", () => {
    expect(paths({ ...valid, frequency: "monthly" })).toEqual([["frequency"]]);
  });

  it("rejects a missing frequency", () => {
    expect(paths({ ...valid, frequency: undefined })).toEqual([["frequency"]]);
  });

  it("rejects a bad time zone (example 18)", () => {
    expect(paths({ ...valid, timeZone: "Mars/Olympus" })).toEqual([["timeZone"]]);
  });

  it("accepts UTC as a time zone", () => {
    expect(seriesInputSchema.safeParse({ ...valid, timeZone: "UTC" }).success).toBe(true);
  });

  it("rejects both until and count (example 6)", () => {
    const found = issues({ ...valid, count: 4, until: "2027-02-01" });
    expect(found.map((i) => i.message)).toContain("Give exactly one of until and count");
  });

  it("rejects neither until nor count (example 6)", () => {
    const found = issues({ ...valid, count: undefined });
    expect(found.map((i) => i.message)).toContain("Give exactly one of until and count");
  });

  it.each([0, 53, 1.5, -1])("rejects count %j", (count) => {
    expect(paths({ ...valid, count })).toEqual([["count"]]);
  });

  it("rejects count given as a string", () => {
    expect(paths({ ...valid, count: "4" })).toEqual([["count"]]);
  });

  it.each(["2027-02-30", "2027-13-01", "2027-1-5", "2027-01-05T00:00:00Z", "tomorrow"])(
    "rejects until %j",
    (until) => {
      expect(paths({ ...valid, count: undefined, until })).toContainEqual(["until"]);
    },
  );
});

describe("seriesInputSchema · expansion issues", () => {
  it("rejects a weekdays series starting on a Saturday (example 4)", () => {
    const found = issues({
      ...valid,
      startsAt: "2027-01-09T09:00:00Z",
      endsAt: "2027-01-09T09:15:00Z",
      frequency: "weekdays",
    });
    expect(found).toHaveLength(1);
    expect(found[0].path).toEqual(["startsAt"]);
    expect(found[0].code).toBe("custom");
  });

  it("rejects more than 52 occurrences (example 7)", () => {
    const found = issues({
      ...valid,
      frequency: "weekdays",
      count: undefined,
      until: "2027-12-31",
    });
    expect(found.map((i) => i.path)).toEqual([["until"]]);
  });

  it("rejects a series over a year (example 8)", () => {
    const found = issues({ ...valid, frequency: "biweekly", count: 30 });
    expect(found.map((i) => i.path)).toEqual([["count"]]);
  });

  it("rejects until before the first date (example 9)", () => {
    const found = issues({
      ...valid,
      startsAt: "2027-01-10T09:00:00Z",
      endsAt: "2027-01-10T09:15:00Z",
      count: undefined,
      until: "2027-01-09",
    });
    expect(found.map((i) => i.path)).toEqual([["until"]]);
  });

  it("doesn't expand when another check already failed", () => {
    // Weekend start for weekdays, but the end time is also broken: only the time issue is reported.
    const found = issues({
      ...valid,
      startsAt: "2027-01-09T09:00:00Z",
      endsAt: "2027-01-09T08:00:00Z",
      frequency: "weekdays",
    });
    expect(found.map((i) => i.path)).toEqual([["endsAt"]]);
  });
});

describe("seriesIdParamsSchema", () => {
  it("parses a numeric id to a number", () => {
    expect(seriesIdParamsSchema.parse({ id: "3" })).toEqual({ id: 3 });
  });

  it.each(["abc", "0", "-1", "1.5", "", "1e3", " 7", "99999999999999999999"])(
    "rejects %j",
    (id) => {
      const result = seriesIdParamsSchema.safeParse({ id });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["id"]);
    },
  );
});
