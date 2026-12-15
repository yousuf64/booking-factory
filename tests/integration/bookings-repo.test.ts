import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { countUpcomingBookings, createBooking, listBookings } from "@/lib/repo/bookings";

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

  it("counts only confirmed bookings in the room that start after now", async () => {
    const now = new Date("2027-01-10T12:00:00Z");
    const at = (iso: string) => ({ startsAt: new Date(iso), endsAt: new Date(new Date(iso).getTime() + 3_600_000) });
    await createBooking({ guestName: "A", room: "Orchid", ...at("2027-01-10T13:00:00Z") });
    await createBooking({ guestName: "B", room: "Orchid", ...at("2027-01-11T09:00:00Z") });
    await createBooking({ guestName: "Past", room: "Orchid", ...at("2027-01-10T09:00:00Z") });
    await createBooking({ guestName: "Other", room: "Lotus", ...at("2027-01-10T13:00:00Z") });
    await db.booking.create({
      data: { guestName: "Cancelled", room: "Orchid", status: "cancelled", ...at("2027-01-12T09:00:00Z") },
    });

    expect(await countUpcomingBookings("Orchid", now)).toBe(2);
    expect(await countUpcomingBookings("Lotus", now)).toBe(1);
    expect(await countUpcomingBookings("Nowhere", now)).toBe(0);
  });
});
