import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createBooking, listBookings } from "@/lib/repo/bookings";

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
});
