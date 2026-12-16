import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelBooking, createBooking } from "@/lib/repo/bookings";

// createBooking returns { ok, booking } and rejects overlaps (#5), so each call
// takes its own slot and unwraps the created booking.
async function aBooking(startHour = 9) {
  const hh = (h: number) => String(h).padStart(2, "0");
  const result = await createBooking({
    guestName: "Ada",
    room: "Orchid",
    startsAt: new Date(`2027-01-10T${hh(startHour)}:00:00Z`),
    endsAt: new Date(`2027-01-10T${hh(startHour + 1)}:00:00Z`),
  });
  if (!result.ok) throw new Error(`seed booking overlapped #${result.conflictingId}`);
  return result.booking;
}

describe("cancelBooking", () => {
  beforeEach(async () => {
    // Booking before Series (foreign key).
    await db.booking.deleteMany();
    await db.series.deleteMany();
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
    const a = await aBooking(9);
    const b = await aBooking(10);

    await cancelBooking(a.id);

    const other = await db.booking.findUnique({ where: { id: b.id } });
    expect(other?.status).toBe("confirmed");
  });
});
