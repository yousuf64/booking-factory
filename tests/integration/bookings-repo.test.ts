import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { countUpcomingBookings, createBooking, listBookings } from "@/lib/repo/bookings";

const at = (time: string) => new Date(`2027-01-10T${time}:00Z`);

function input(room: string, start: string, end: string, guestName = "Ada") {
  return { guestName, room, startsAt: at(start), endsAt: at(end) };
}

describe("bookings repository", () => {
  beforeEach(async () => {
    // Booking before Series (foreign key).
    await db.booking.deleteMany();
    await db.series.deleteMany();
  });

  it("lists bookings ordered by start time", async () => {
    await createBooking(input("Orchid", "15:00", "16:00", "Late"));
    await createBooking(input("Orchid", "09:00", "10:00", "Early"));

    const bookings = await listBookings();
    expect(bookings.map((b) => b.guestName)).toEqual(["Early", "Late"]);
    expect(bookings[0]?.status).toBe("confirmed");
  });

  // ADR-004: single bookings have seriesId null.
  it("creates single bookings with seriesId null", async () => {
    const result = await createBooking(input("Orchid", "09:00", "10:00"));
    if (!result.ok) throw new Error("booking should succeed");
    expect(result.booking.seriesId).toBeNull();
  });

  // R9: occurrences are ordinary bookings, so listBookings returns them with their seriesId.
  it("lists bookings with their seriesId", async () => {
    await createBooking(input("Orchid", "09:00", "10:00", "Single"));
    const series = await db.series.create({
      data: { guestName: "Ada", room: "Orchid", timeZone: "UTC", frequency: "weekly", count: 1 },
    });
    await db.booking.create({ data: { ...input("Orchid", "11:00", "12:00", "Occurrence"), seriesId: series.id } });

    const bookings = await listBookings();
    expect(bookings.map((b) => [b.guestName, b.seriesId])).toEqual([
      ["Single", null],
      ["Occurrence", series.id],
    ]);
  });

  it("counts only confirmed bookings in the room that start after now", async () => {
    const now = new Date("2027-01-10T12:00:00Z");
    const slot = (iso: string) => ({ startsAt: new Date(iso), endsAt: new Date(new Date(iso).getTime() + 3_600_000) });
    await createBooking({ guestName: "A", room: "Orchid", ...slot("2027-01-10T13:00:00Z") });
    await createBooking({ guestName: "B", room: "Orchid", ...slot("2027-01-11T09:00:00Z") });
    await createBooking({ guestName: "Past", room: "Orchid", ...slot("2027-01-10T09:00:00Z") });
    await createBooking({ guestName: "Other", room: "Lotus", ...slot("2027-01-10T13:00:00Z") });
    await db.booking.create({
      data: { guestName: "Cancelled", room: "Orchid", status: "cancelled", ...slot("2027-01-12T09:00:00Z") },
    });

    expect(await countUpcomingBookings("Orchid", now)).toBe(2);
    expect(await countUpcomingBookings("Lotus", now)).toBe(1);
    expect(await countUpcomingBookings("Nowhere", now)).toBe(0);
  });

  it("creates a confirmed booking", async () => {
    const result = await createBooking(input("Orchid", "09:00", "10:00"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.booking.id).toBeTypeOf("number");
    expect(result.booking.status).toBe("confirmed");
    expect(await db.booking.count()).toBe(1);
  });

  it("rejects an overlapping booking in the same room", async () => {
    const first = await createBooking(input("Orchid", "09:00", "11:00"));
    if (!first.ok) throw new Error("first booking should succeed");

    const result = await createBooking(input("Orchid", "10:00", "12:00"));
    expect(result).toEqual({ ok: false, error: "overlap", conflictingId: first.booking.id });
    expect(await db.booking.count()).toBe(1);
  });

  it("rejects a booking inside or around another one", async () => {
    await createBooking(input("Orchid", "09:00", "11:00"));
    expect((await createBooking(input("Orchid", "09:30", "10:30"))).ok).toBe(false);
    expect((await createBooking(input("Orchid", "08:00", "12:00"))).ok).toBe(false);
  });

  it("allows touching bookings (end equals start)", async () => {
    await createBooking(input("Orchid", "09:00", "10:00"));
    expect((await createBooking(input("Orchid", "10:00", "11:00"))).ok).toBe(true);
    expect((await createBooking(input("Orchid", "08:00", "09:00"))).ok).toBe(true);
  });

  it("allows the same time in a different room", async () => {
    await createBooking(input("Orchid", "09:00", "10:00"));
    expect((await createBooking(input("Lotus", "09:00", "10:00"))).ok).toBe(true);
  });

  it("ignores cancelled bookings", async () => {
    await db.booking.create({ data: { ...input("Orchid", "09:00", "10:00"), status: "cancelled" } });
    expect((await createBooking(input("Orchid", "09:00", "10:00"))).ok).toBe(true);
  });

  // Acceptance criterion 7: the overlap check and insert are one transaction, so two
  // simultaneous requests can't both succeed. Repeat the race to rule out a lucky interleaving.
  it("lets exactly one of two simultaneous overlapping requests succeed", async () => {
    for (let i = 0; i < 20; i++) {
      await db.booking.deleteMany();
      await db.series.deleteMany();

      const results = await Promise.all([
        createBooking(input("Orchid", "09:00", "10:00", "A")),
        createBooking(input("Orchid", "09:30", "10:30", "B")),
      ]);

      const winners = results.filter((r) => r.ok);
      const losers = results.filter((r) => !r.ok);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      const winner = winners[0];
      if (!winner?.ok) throw new Error("expected a winner");
      expect(losers[0]).toEqual({ ok: false, error: "overlap", conflictingId: winner.booking.id });
      expect(await db.booking.count()).toBe(1);
    }
  });
});
