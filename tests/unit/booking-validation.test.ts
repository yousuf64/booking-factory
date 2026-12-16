import { describe, expect, it } from "vitest";
import { bookingInputSchema } from "@/lib/validation/booking";

const valid = {
  guestName: "Ada",
  room: "Orchid",
  startsAt: "2027-01-10T09:00:00Z",
  endsAt: "2027-01-10T10:00:00Z",
};

describe("bookingInputSchema", () => {
  it("accepts a valid booking and parses dates", () => {
    const parsed = bookingInputSchema.parse(valid);
    expect(parsed.startsAt).toBeInstanceOf(Date);
  });

  it("rejects an empty guest name", () => {
    const result = bookingInputSchema.safeParse({ ...valid, guestName: "  " });
    expect(result.success).toBe(false);
  });

  it("rejects an end time before the start time", () => {
    const result = bookingInputSchema.safeParse({ ...valid, endsAt: "2027-01-10T08:00:00Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["endsAt"]);
  });
});

describe("bookingInputSchema · 8-hour limit", () => {
  it("accepts exactly 8 hours", () => {
    const result = bookingInputSchema.safeParse({ ...valid, endsAt: "2027-01-10T17:00:00Z" });
    expect(result.success).toBe(true);
  });

  it("rejects longer than 8 hours with the issue on endsAt", () => {
    const result = bookingInputSchema.safeParse({ ...valid, endsAt: "2027-01-10T17:15:00Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["endsAt"]]);
  });
});

describe("bookingInputSchema · 15-minute boundaries", () => {
  it.each(["00", "15", "30", "45"])("accepts a start at :%s", (minute) => {
    const result = bookingInputSchema.safeParse({
      ...valid,
      startsAt: `2027-01-10T08:${minute}:00Z`,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a start off the boundary with the issue on startsAt", () => {
    const result = bookingInputSchema.safeParse({ ...valid, startsAt: "2027-01-10T09:10:00Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["startsAt"]]);
  });

  it("rejects an end off the boundary with the issue on endsAt", () => {
    const result = bookingInputSchema.safeParse({ ...valid, endsAt: "2027-01-10T10:20:00Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([["endsAt"]]);
  });

  it("rejects non-zero seconds", () => {
    const result = bookingInputSchema.safeParse({ ...valid, startsAt: "2027-01-10T09:00:30Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["startsAt"]);
  });

  it("rejects non-zero milliseconds", () => {
    const result = bookingInputSchema.safeParse({ ...valid, endsAt: "2027-01-10T10:00:00.500Z" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["endsAt"]);
  });
});

describe("bookingInputSchema · trimming", () => {
  it("trims guestName and room", () => {
    const parsed = bookingInputSchema.parse({ ...valid, guestName: "  Ada ", room: " Orchid  " });
    expect(parsed.guestName).toBe("Ada");
    expect(parsed.room).toBe("Orchid");
  });
});
