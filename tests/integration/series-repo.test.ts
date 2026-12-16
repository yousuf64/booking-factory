import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelBooking, countUpcomingBookings, createBooking, listBookings } from "@/lib/repo/bookings";
import { createSeries, getSeries } from "@/lib/repo/series";
import { seriesInputSchema } from "@/lib/validation/series";

// Builds a validated series input (with its expanded occurrences) through the real schema.
function seriesInput(overrides: Record<string, unknown> = {}) {
  return seriesInputSchema.parse({
    guestName: "Ada",
    room: "A",
    startsAt: "2027-01-04T09:00:00Z",
    endsAt: "2027-01-04T09:15:00Z",
    timeZone: "Europe/London",
    frequency: "weekly",
    count: 4,
    ...overrides,
  });
}

const iso = (d: Date) => d.toISOString();
const MONDAYS = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"];

async function seedBooking(startsAt: string, endsAt: string, status = "confirmed") {
  return db.booking.create({
    data: { guestName: "Bob", room: "A", startsAt: new Date(startsAt), endsAt: new Date(endsAt), status },
  });
}

describe("createSeries", () => {
  beforeEach(async () => {
    // Booking before Series (foreign key).
    await db.booking.deleteMany();
    await db.series.deleteMany();
  });

  // Example 1.
  it("creates the series and one booking per occurrence, with seriesId set", async () => {
    const result = await createSeries(seriesInput());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.series).toEqual({
      id: expect.any(Number),
      guestName: "Ada",
      room: "A",
      timeZone: "Europe/London",
      frequency: "weekly",
      until: null,
      count: 4,
    });
    expect(result.bookings.map((b) => iso(b.startsAt))).toEqual(
      MONDAYS.map((d) => `${d}T09:00:00.000Z`),
    );
    expect(result.bookings.map((b) => iso(b.endsAt))).toEqual(
      MONDAYS.map((d) => `${d}T09:15:00.000Z`),
    );
    for (const b of result.bookings) {
      expect(b).toMatchObject({ seriesId: result.series.id, status: "confirmed", guestName: "Ada", room: "A" });
    }
    expect(await db.booking.count({ where: { seriesId: result.series.id } })).toBe(4);
  });

  it("stores until and leaves count null when the series ends by date", async () => {
    const result = await createSeries(seriesInput({ count: undefined, until: "2027-01-18" }));
    if (!result.ok) throw new Error("series should succeed");
    expect(result.series).toMatchObject({ until: "2027-01-18", count: null });
    expect(result.bookings).toHaveLength(3);
  });

  // Example 10.
  it("rejects a clash with every conflict and writes nothing", async () => {
    const existing = await seedBooking("2027-01-18T09:00:00Z", "2027-01-18T10:00:00Z");

    const result = await createSeries(seriesInput());

    expect(result).toEqual({
      ok: false,
      error: "overlap",
      conflicts: [
        {
          startsAt: new Date("2027-01-18T09:00:00.000Z"),
          endsAt: new Date("2027-01-18T09:15:00.000Z"),
          conflictingId: existing.id,
        },
      ],
    });
    expect(await db.series.count()).toBe(0);
    expect(await db.booking.count()).toBe(1);
  });

  it("gives each clashing occurrence its earliest-starting conflicting booking", async () => {
    // Seeded later-starting first, so the earliest-starting booking isn't also the lowest id.
    const later = await seedBooking("2027-01-11T09:00:00Z", "2027-01-11T09:15:00Z");
    const earlier = await seedBooking("2027-01-11T08:00:00Z", "2027-01-11T09:15:00Z");

    const result = await createSeries(seriesInput());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts).toEqual([
      { startsAt: new Date("2027-01-11T09:00:00Z"), endsAt: new Date("2027-01-11T09:15:00Z"), conflictingId: earlier.id },
    ]);
    expect(later.id).not.toBe(earlier.id);
  });

  // Example 11.
  it("allows an occurrence that touches an existing booking", async () => {
    await seedBooking("2027-01-18T08:00:00Z", "2027-01-18T09:00:00Z");
    expect((await createSeries(seriesInput())).ok).toBe(true);
  });

  // Example 12.
  it("ignores cancelled bookings", async () => {
    await seedBooking("2027-01-18T09:00:00Z", "2027-01-18T10:00:00Z", "cancelled");
    expect((await createSeries(seriesInput())).ok).toBe(true);
  });

  it("ignores bookings in other rooms", async () => {
    await db.booking.create({
      data: {
        guestName: "Bob",
        room: "B",
        startsAt: new Date("2027-01-18T09:00:00Z"),
        endsAt: new Date("2027-01-18T10:00:00Z"),
      },
    });
    expect((await createSeries(seriesInput())).ok).toBe(true);
  });

  // Example 13.
  it("lists every clash with another series' occurrences", async () => {
    const first = await createSeries(seriesInput());
    if (!first.ok) throw new Error("first series should succeed");

    const second = await createSeries(seriesInput({ guestName: "Grace", count: 6 }));

    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.conflicts).toEqual(
      first.bookings.map((b) => ({ startsAt: b.startsAt, endsAt: b.endsAt, conflictingId: b.id })),
    );
    expect(await db.series.count()).toBe(1);
    expect(await db.booking.count()).toBe(4);
  });

  // R6: the check and the writes are one transaction. Repeat to rule out a lucky interleaving.
  it("lets exactly one of two simultaneous overlapping series succeed", async () => {
    for (let i = 0; i < 10; i++) {
      await db.booking.deleteMany();
      await db.series.deleteMany();

      const results = await Promise.all([
        createSeries(seriesInput({ guestName: "A" })),
        createSeries(seriesInput({ guestName: "B", startsAt: "2027-01-11T09:00:00Z", endsAt: "2027-01-11T09:30:00Z" })),
      ]);

      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toHaveLength(1);
      expect(await db.series.count()).toBe(1);
      expect(await db.booking.count()).toBe(4);
    }
  });

  // R12 + ADR-006: single bookings and series share one clash rule in both directions.
  it("makes createBooking reject overlaps with occurrences and allow touching", async () => {
    const created = await createSeries(seriesInput());
    if (!created.ok) throw new Error("series should succeed");
    const jan18 = created.bookings[2];

    const clash = await createBooking({
      guestName: "Bob",
      room: "A",
      startsAt: new Date("2027-01-18T09:00:00Z"),
      endsAt: new Date("2027-01-18T10:00:00Z"),
    });
    expect(clash).toEqual({ ok: false, error: "overlap", conflictingId: jan18?.id });

    const touching = await createBooking({
      guestName: "Bob",
      room: "A",
      startsAt: new Date("2027-01-18T09:15:00Z"),
      endsAt: new Date("2027-01-18T10:00:00Z"),
    });
    expect(touching.ok).toBe(true);
  });

  // R9 / example 17 (first half).
  it("shows occurrences in listBookings and the room count", async () => {
    const created = await createSeries(seriesInput());
    if (!created.ok) throw new Error("series should succeed");

    const listed = await listBookings();
    expect(listed.map((b) => b.seriesId)).toEqual([1, 2, 3, 4].map(() => created.series.id));
    expect(await countUpcomingBookings("A", new Date("2027-01-01T00:00:00Z"))).toBe(4);
  });
});

describe("getSeries", () => {
  beforeEach(async () => {
    await db.booking.deleteMany();
    await db.series.deleteMany();
  });

  // R8.
  it("returns the series and all of its bookings ordered by startsAt, cancelled ones included", async () => {
    const created = await createSeries(seriesInput());
    if (!created.ok) throw new Error("series should succeed");
    // Another series in another room must not leak in.
    const other = await createSeries(seriesInput({ room: "B" }));
    if (!other.ok) throw new Error("other series should succeed");

    const second = created.bookings[1];
    const cancelled = await cancelBooking(second.id);
    expect(cancelled.ok).toBe(true);

    const result = await getSeries(created.series.id);

    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.series).toEqual(created.series);
    expect(Object.keys(result.series).sort()).toEqual(
      ["count", "frequency", "guestName", "id", "room", "timeZone", "until"],
    );
    expect(result.bookings.map((b) => iso(b.startsAt))).toEqual(
      MONDAYS.map((d) => `${d}T09:00:00.000Z`),
    );
    expect(result.bookings.map((b) => b.status)).toEqual([
      "confirmed",
      "cancelled",
      "confirmed",
      "confirmed",
    ]);
    for (const b of result.bookings) expect(b.seriesId).toBe(created.series.id);
  });

  it("returns null for an unknown id", async () => {
    expect(await getSeries(999999)).toBeNull();
  });
});
