import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { listRoomsWithUpcoming } from "@/lib/repo/bookings";

const now = new Date("2027-01-10T12:00:00Z");

function slot(iso: string) {
  const startsAt = new Date(iso);
  return { startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) };
}

async function seed(room: string, iso: string, status = "confirmed") {
  await db.booking.create({ data: { guestName: "Ada", room, status, ...slot(iso) } });
}

describe("listRoomsWithUpcoming", () => {
  beforeEach(async () => {
    await db.booking.deleteMany();
  });

  it("returns an empty list when there are no bookings", async () => {
    expect(await listRoomsWithUpcoming(now)).toEqual([]);
  });

  it("lists every booked room sorted by name with its upcoming confirmed count", async () => {
    await seed("Orchid", "2027-01-10T13:00:00Z");
    await seed("Orchid", "2027-01-11T09:00:00Z");
    await seed("Orchid", "2027-01-10T09:00:00Z"); // past
    await seed("Orchid", "2027-01-12T09:00:00Z", "cancelled");
    await seed("Lotus", "2027-01-10T14:00:00Z");
    await seed("Aster", "2027-01-10T08:00:00Z"); // only past
    await seed("Tulip", "2027-01-13T09:00:00Z", "cancelled"); // only cancelled
    await seed("Begonia", "2027-01-10T12:00:00Z"); // starts exactly now: not upcoming

    expect(await listRoomsWithUpcoming(now)).toEqual([
      { room: "Aster", upcoming: 0 },
      { room: "Begonia", upcoming: 0 },
      { room: "Lotus", upcoming: 1 },
      { room: "Orchid", upcoming: 2 },
      { room: "Tulip", upcoming: 0 },
    ]);
  });
});
