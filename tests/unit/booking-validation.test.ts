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
