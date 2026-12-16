import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelBooking, createBooking } from "@/lib/repo/bookings";

function aBooking() {
  return createBooking({
    guestName: "Ada",
    room: "Orchid",
    startsAt: new Date("2027-01-10T09:00:00Z"),
    endsAt: new Date("2027-01-10T10:00:00Z"),
  });
}

describe("cancelBooking", () => {
  beforeEach(async () => {
    await db.booking.deleteMany();
  });

  it("cancels a confirmed booking and returns it", async () => {
    const created = await aBooking();
    expect(created.status).toBe("confirmed");

    const result = await cancelBooking(created.id);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.booking.id).toBe(created.id);
    expect(result.booking.status).toBe("cancelled");
    const stored = await db.booking.findUnique({ where: { id: created.id } });
    expect(stored?.status).toBe("cancelled");
  });

  it("returns not_found for an unknown id", async () => {
    const result = await cancelBooking(999_999);
    expect(result).toEqual({ ok: false, error: "not_found" });
  });

  it("returns already_cancelled for a cancelled booking", async () => {
    const created = await aBooking();
    await cancelBooking(created.id);

    const result = await cancelBooking(created.id);

    expect(result).toEqual({ ok: false, error: "already_cancelled" });
  });

  it("leaves other bookings untouched", async () => {
    const a = await aBooking();
    const b = await aBooking();

    await cancelBooking(a.id);

    const other = await db.booking.findUnique({ where: { id: b.id } });
    expect(other?.status).toBe("confirmed");
  });
});
