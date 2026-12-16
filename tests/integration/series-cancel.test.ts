import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelBooking, countUpcomingBookings, createBooking } from "@/lib/repo/bookings";
import { cancelSeries, createSeries } from "@/lib/repo/series";
import { seriesInputSchema } from "@/lib/validation/series";

// Example 1: Mondays 2027-01-04, 11, 18, 25 at 09:00–09:15Z in room A.
async function createExampleSeries(overrides: Record<string, unknown> = {}) {
  const result = await createSeries(
    seriesInputSchema.parse({
      guestName: "Ada",
      room: "A",
      startsAt: "2027-01-04T09:00:00Z",
      endsAt: "2027-01-04T09:15:00Z",
      timeZone: "Europe/London",
      frequency: "weekly",
      count: 4,
      ...overrides,
    }),
  );
  if (!result.ok) throw new Error("series should succeed");
  return result;
}

const iso = (d: Date) => d.toISOString();

describe("cancelSeries", () => {
  beforeEach(async () => {
    // Booking before Series (foreign key).
    await db.booking.deleteMany();
    await db.series.deleteMany();
  });

  // Example 15.
  it("cancels only future confirmed occurrences, then reports already_cancelled", async () => {
    const created = await createExampleSeries();
    const now = new Date("2027-01-12T00:00:00Z");

    const result = await cancelSeries(created.series.id, now);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.series).toEqual(created.series);
    expect(result.cancelled.map((b) => iso(b.startsAt))).toEqual([
      "2027-01-18T09:00:00.000Z",
      "2027-01-25T09:00:00.000Z",
    ]);
    for (const b of result.cancelled) {
      expect(b).toMatchObject({ status: "cancelled", seriesId: created.series.id });
    }

    const rows = await db.booking.findMany({ where: { seriesId: created.series.id }, orderBy: { startsAt: "asc" } });
    expect(rows.map((b) => b.status)).toEqual(["confirmed", "confirmed", "cancelled", "cancelled"]);

    expect(await cancelSeries(created.series.id, now)).toEqual({ ok: false, error: "already_cancelled" });
  });

  it("leaves an in-progress occurrence confirmed", async () => {
    const created = await createExampleSeries();
    // During the Jan 18 occurrence (09:00–09:15Z).
    const now = new Date("2027-01-18T09:05:00Z");

    const result = await cancelSeries(created.series.id, now);

    if (!result.ok) throw new Error("cancel should succeed");
    expect(result.cancelled.map((b) => iso(b.startsAt))).toEqual(["2027-01-25T09:00:00.000Z"]);
    const jan18 = await db.booking.findFirst({ where: { startsAt: new Date("2027-01-18T09:00:00Z") } });
    expect(jan18?.status).toBe("confirmed");
  });

  it("reports already_cancelled when every occurrence is in the past", async () => {
    const created = await createExampleSeries();
    expect(await cancelSeries(created.series.id, new Date("2027-02-01T00:00:00Z"))).toEqual({
      ok: false,
      error: "already_cancelled",
    });
  });

  it("skips occurrences that were already cancelled one by one", async () => {
    const created = await createExampleSeries();
    const jan18 = created.bookings[2];
    if (!jan18) throw new Error("missing occurrence");
    await cancelBooking(jan18.id);

    const result = await cancelSeries(created.series.id, new Date("2027-01-12T00:00:00Z"));

    if (!result.ok) throw new Error("cancel should succeed");
    expect(result.cancelled.map((b) => iso(b.startsAt))).toEqual(["2027-01-25T09:00:00.000Z"]);
  });

  it("returns not_found for an unknown series", async () => {
    expect(await cancelSeries(999999, new Date("2027-01-01T00:00:00Z"))).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  // R11: exactly one of two concurrent cancels wins. Repeat to rule out a lucky interleaving.
  it("lets exactly one of two concurrent cancels succeed", async () => {
    for (let i = 0; i < 10; i++) {
      await db.booking.deleteMany();
      await db.series.deleteMany();
      const created = await createExampleSeries();
      const now = new Date("2027-01-01T00:00:00Z");

      const results = await Promise.all([
        cancelSeries(created.series.id, now),
        cancelSeries(created.series.id, now),
      ]);

      const ok = results.filter((r) => r.ok);
      expect(ok).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "already_cancelled" }]);
      expect(ok[0]?.ok && ok[0].cancelled).toHaveLength(4);
    }
  });

  // R12: freed slots accept new bookings and series.
  it("frees cancelled slots for new bookings and series", async () => {
    const created = await createExampleSeries();
    await cancelSeries(created.series.id, new Date("2027-01-12T00:00:00Z"));

    const single = await createBooking({
      guestName: "Bob",
      room: "A",
      startsAt: new Date("2027-01-18T09:00:00Z"),
      endsAt: new Date("2027-01-18T09:15:00Z"),
    });
    expect(single.ok).toBe(true);

    const clashOnPast = await createBooking({
      guestName: "Bob",
      room: "A",
      startsAt: new Date("2027-01-11T09:00:00Z"),
      endsAt: new Date("2027-01-11T09:15:00Z"),
    });
    expect(clashOnPast.ok).toBe(false);

    const second = await createSeries(
      seriesInputSchema.parse({
        guestName: "Grace",
        room: "A",
        startsAt: "2027-01-25T09:00:00Z",
        endsAt: "2027-01-25T09:15:00Z",
        timeZone: "Europe/London",
        frequency: "weekly",
        count: 2,
      }),
    );
    expect(second.ok).toBe(true);
  });
});

describe("single occurrence cancel (R10)", () => {
  beforeEach(async () => {
    await db.booking.deleteMany();
    await db.series.deleteMany();
  });

  // Example 14.
  it("cancels one occurrence only and frees its slot", async () => {
    const created = await createExampleSeries();
    const jan18 = created.bookings[2];
    if (!jan18) throw new Error("missing occurrence");

    const result = await cancelBooking(jan18.id);
    expect(result.ok).toBe(true);

    const rows = await db.booking.findMany({ where: { seriesId: created.series.id }, orderBy: { startsAt: "asc" } });
    expect(rows.map((b) => b.status)).toEqual(["confirmed", "confirmed", "cancelled", "confirmed"]);

    const single = await createBooking({
      guestName: "Bob",
      room: "A",
      startsAt: new Date("2027-01-18T09:00:00Z"),
      endsAt: new Date("2027-01-18T09:15:00Z"),
    });
    expect(single.ok).toBe(true);
  });

  // Example 17.
  it("counts occurrences as upcoming and drops a cancelled one", async () => {
    const created = await createExampleSeries();
    const now = new Date("2027-01-01T00:00:00Z");
    expect(await countUpcomingBookings("A", now)).toBe(4);

    const first = created.bookings[0];
    if (!first) throw new Error("missing occurrence");
    await cancelBooking(first.id);
    expect(await countUpcomingBookings("A", now)).toBe(3);
  });
});
