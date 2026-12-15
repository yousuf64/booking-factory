import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createBooking, listBookings, listUpcomingBookings } from "@/lib/repo/bookings";

describe("bookings repository", () => {
  beforeEach(async () => {
    await db.booking.deleteMany();
  });

  it("lists bookings ordered by start time", async () => {
    await createBooking({
      guestName: "Late",
      room: "Orchid",
      startsAt: new Date("2027-01-10T15:00:00Z"),
      endsAt: new Date("2027-01-10T16:00:00Z"),
    });
    await createBooking({
      guestName: "Early",
      room: "Orchid",
      startsAt: new Date("2027-01-10T09:00:00Z"),
      endsAt: new Date("2027-01-10T10:00:00Z"),
    });

    const bookings = await listBookings();
    expect(bookings.map((b) => b.guestName)).toEqual(["Early", "Late"]);
    expect(bookings[0]?.status).toBe("confirmed");
  });

  describe("listUpcomingBookings", () => {
    const now = new Date("2027-01-10T12:00:00Z");

    it("returns only future confirmed bookings, soonest first", async () => {
      await createBooking({
        guestName: "Later",
        room: "Orchid",
        startsAt: new Date("2027-01-12T09:00:00Z"),
        endsAt: new Date("2027-01-12T10:00:00Z"),
      });
      await createBooking({
        guestName: "Past",
        room: "Orchid",
        startsAt: new Date("2027-01-10T09:00:00Z"),
        endsAt: new Date("2027-01-10T10:00:00Z"),
      });
      await createBooking({
        guestName: "Soon",
        room: "Lotus",
        startsAt: new Date("2027-01-11T09:00:00Z"),
        endsAt: new Date("2027-01-11T10:00:00Z"),
      });
      const cancelled = await createBooking({
        guestName: "Cancelled",
        room: "Lotus",
        startsAt: new Date("2027-01-11T08:00:00Z"),
        endsAt: new Date("2027-01-11T09:00:00Z"),
      });
      await db.booking.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });

      const bookings = await listUpcomingBookings(now);
      expect(bookings.map((b) => b.guestName)).toEqual(["Soon", "Later"]);
    });

    it("excludes a booking that starts exactly now", async () => {
      await createBooking({
        guestName: "Now",
        room: "Orchid",
        startsAt: now,
        endsAt: new Date("2027-01-10T13:00:00Z"),
      });

      expect(await listUpcomingBookings(now)).toEqual([]);
    });
  });
});
