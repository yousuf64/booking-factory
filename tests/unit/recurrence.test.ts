import { describe, expect, it } from "vitest";
import { expandSeries, isValidTimeZone, type SeriesRule } from "@/lib/recurrence";

const LONDON = "Europe/London";

function rule(overrides: Partial<SeriesRule> & Pick<SeriesRule, "startsAt" | "endsAt">): SeriesRule {
  return { timeZone: LONDON, frequency: "weekly", ...overrides };
}

function starts(result: ReturnType<typeof expandSeries>): string[] {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.occurrences.map((o) => o.startsAt.toISOString());
}

describe("isValidTimeZone", () => {
  it("accepts IANA names and UTC", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });

  it("rejects unknown zones (example 18)", () => {
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });
});

describe("expandSeries", () => {
  it("example 1: weekly by count", () => {
    const result = expandSeries(
      rule({
        startsAt: new Date("2027-01-04T09:00:00Z"),
        endsAt: new Date("2027-01-04T09:15:00Z"),
        count: 4,
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.occurrences.map((o) => [o.startsAt.toISOString(), o.endsAt.toISOString()])).toEqual([
      ["2027-01-04T09:00:00.000Z", "2027-01-04T09:15:00.000Z"],
      ["2027-01-11T09:00:00.000Z", "2027-01-11T09:15:00.000Z"],
      ["2027-01-18T09:00:00.000Z", "2027-01-18T09:15:00.000Z"],
      ["2027-01-25T09:00:00.000Z", "2027-01-25T09:15:00.000Z"],
    ]);
  });

  it("example 2: weekly across DST start keeps 09:00 local", () => {
    const result = expandSeries(
      rule({
        startsAt: new Date("2027-03-22T09:00:00Z"),
        endsAt: new Date("2027-03-22T09:30:00Z"),
        count: 3,
      }),
    );
    expect(starts(result)).toEqual([
      "2027-03-22T09:00:00.000Z",
      "2027-03-29T08:00:00.000Z",
      "2027-04-05T08:00:00.000Z",
    ]);
    if (result.ok) {
      expect(result.occurrences[1].endsAt.toISOString()).toBe("2027-03-29T08:30:00.000Z");
    }
  });

  it("example 3: weekdays by until skips the weekend", () => {
    const result = expandSeries(
      rule({
        frequency: "weekdays",
        startsAt: new Date("2027-01-07T09:00:00Z"),
        endsAt: new Date("2027-01-07T09:15:00Z"),
        until: "2027-01-12",
      }),
    );
    expect(starts(result)).toEqual([
      "2027-01-07T09:00:00.000Z",
      "2027-01-08T09:00:00.000Z",
      "2027-01-11T09:00:00.000Z",
      "2027-01-12T09:00:00.000Z",
    ]);
  });

  it("example 4: weekdays starting on a Saturday → startsAt issue", () => {
    const result = expandSeries(
      rule({
        frequency: "weekdays",
        startsAt: new Date("2027-01-09T09:00:00Z"),
        endsAt: new Date("2027-01-09T09:15:00Z"),
        count: 3,
      }),
    );
    expect(result).toMatchObject({ ok: false, path: ["startsAt"] });
  });

  it("weekdays: the weekend is read in the series' time zone", () => {
    // Fri 2027-01-08 23:30Z is Sat 08:30 in Tokyo.
    const result = expandSeries({
      frequency: "weekdays",
      timeZone: "Asia/Tokyo",
      startsAt: new Date("2027-01-08T23:30:00Z"),
      endsAt: new Date("2027-01-08T23:45:00Z"),
      count: 2,
    });
    expect(result).toMatchObject({ ok: false, path: ["startsAt"] });
  });

  it("example 5: biweekly with inclusive until", () => {
    const result = expandSeries(
      rule({
        frequency: "biweekly",
        startsAt: new Date("2027-01-06T14:00:00Z"),
        endsAt: new Date("2027-01-06T15:00:00Z"),
        until: "2027-02-03",
      }),
    );
    expect(starts(result)).toEqual([
      "2027-01-06T14:00:00.000Z",
      "2027-01-20T14:00:00.000Z",
      "2027-02-03T14:00:00.000Z",
    ]);
  });

  describe("example 7: too many", () => {
    const base = {
      startsAt: new Date("2027-01-04T09:00:00Z"),
      endsAt: new Date("2027-01-04T09:15:00Z"),
    };

    it("weekdays until year end (> 52) → until issue", () => {
      const result = expandSeries(rule({ ...base, frequency: "weekdays", until: "2027-12-31" }));
      expect(result).toMatchObject({ ok: false, path: ["until"] });
    });

    it("count 53 → count issue", () => {
      const result = expandSeries(rule({ ...base, count: 53 }));
      expect(result).toMatchObject({ ok: false, path: ["count"] });
    });

    it("weekly count 52 is fine (last is 357 days out)", () => {
      const result = expandSeries(rule({ ...base, count: 52 }));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.occurrences).toHaveLength(52);
      expect(result.occurrences[51].startsAt.toISOString()).toBe("2027-12-27T09:00:00.000Z");
    });

    it("weekdays with exactly 52 occurrences by until is fine", () => {
      // Mon 2027-01-04 + 10 full weeks (50) + Mon/Tue 2027-03-15/16 = 52.
      const result = expandSeries(rule({ ...base, frequency: "weekdays", until: "2027-03-16" }));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.occurrences).toHaveLength(52);
      const over = expandSeries(rule({ ...base, frequency: "weekdays", until: "2027-03-17" }));
      expect(over).toMatchObject({ ok: false, path: ["until"] });
    });
  });

  describe("example 8: over a year", () => {
    const base = {
      frequency: "biweekly" as const,
      startsAt: new Date("2027-01-04T09:00:00Z"),
      endsAt: new Date("2027-01-04T09:15:00Z"),
    };

    it("biweekly count 30 (406 days) → count issue", () => {
      expect(expandSeries(rule({ ...base, count: 30 }))).toMatchObject({ ok: false, path: ["count"] });
    });

    it("biweekly until more than a year out → until issue", () => {
      expect(expandSeries(rule({ ...base, until: "2028-02-14" }))).toMatchObject({
        ok: false,
        path: ["until"],
      });
    });
  });

  describe("example 9: until before the start", () => {
    const base = {
      startsAt: new Date("2027-01-10T09:00:00Z"),
      endsAt: new Date("2027-01-10T09:15:00Z"),
    };

    it("until the day before → until issue", () => {
      expect(expandSeries(rule({ ...base, until: "2027-01-09" }))).toMatchObject({
        ok: false,
        path: ["until"],
      });
    });

    it("until the same day → one occurrence", () => {
      expect(starts(expandSeries(rule({ ...base, until: "2027-01-10" })))).toEqual([
        "2027-01-10T09:00:00.000Z",
      ]);
    });
  });

  it("example 19: spring-forward gap moves forward, then back to 01:30 local", () => {
    const result = expandSeries(
      rule({
        startsAt: new Date("2027-03-21T01:30:00Z"),
        endsAt: new Date("2027-03-21T02:00:00Z"),
        count: 3,
      }),
    );
    expect(starts(result)).toEqual([
      "2027-03-21T01:30:00.000Z", // 01:30 GMT
      "2027-03-28T01:30:00.000Z", // 01:30 doesn't exist → 02:30 BST
      "2027-04-04T00:30:00.000Z", // 01:30 BST
    ]);
  });

  it("fall-back overlap picks the earlier instant", () => {
    const result = expandSeries(
      rule({
        startsAt: new Date("2027-10-24T00:30:00Z"), // 01:30 BST
        endsAt: new Date("2027-10-24T01:00:00Z"),
        count: 3,
      }),
    );
    expect(starts(result)).toEqual([
      "2027-10-24T00:30:00.000Z",
      "2027-10-31T00:30:00.000Z", // first 01:30 (BST), not 01:30Z (GMT)
      "2027-11-07T01:30:00.000Z", // 01:30 GMT
    ]);
    if (result.ok) {
      expect(result.occurrences[1].endsAt.toISOString()).toBe("2027-10-31T01:00:00.000Z");
    }
  });

  it("UTC: weekly stays on the same UTC time", () => {
    const result = expandSeries({
      timeZone: "UTC",
      frequency: "weekly",
      startsAt: new Date("2027-03-22T09:00:00Z"),
      endsAt: new Date("2027-03-22T10:00:00Z"),
      count: 3,
    });
    expect(starts(result)).toEqual([
      "2027-03-22T09:00:00.000Z",
      "2027-03-29T09:00:00.000Z",
      "2027-04-05T09:00:00.000Z",
    ]);
  });

  it("the first occurrence is returned exactly as given", () => {
    const startsAt = new Date("2027-01-04T09:00:00Z");
    const endsAt = new Date("2027-01-04T17:00:00Z");
    const result = expandSeries(rule({ startsAt, endsAt, count: 1 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.occurrences).toHaveLength(1);
    expect(result.occurrences[0].startsAt.getTime()).toBe(startsAt.getTime());
    expect(result.occurrences[0].endsAt.getTime()).toBe(endsAt.getTime());
  });

  it("local date is read in the time zone, not UTC", () => {
    // Mon 2027-01-04 23:30 in New York is Tue 04:30Z; weekly keeps Monday 23:30 local.
    const result = expandSeries({
      timeZone: "America/New_York",
      frequency: "weekly",
      startsAt: new Date("2027-01-05T04:30:00Z"),
      endsAt: new Date("2027-01-05T05:00:00Z"),
      until: "2027-01-11",
    });
    expect(starts(result)).toEqual(["2027-01-05T04:30:00.000Z", "2027-01-12T04:30:00.000Z"]);
  });
});
