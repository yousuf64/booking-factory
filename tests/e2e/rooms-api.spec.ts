import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";

// Seeds the shared e2e database with raw SQL, like room-booking-count.spec.ts (the generated
// Prisma client can't load in Playwright's runner). Other specs add rows too, so the
// assertions look at this spec's own rooms and at the ordering of the whole list.
const HOUR = 3_600_000;
const PREFIX = `E2E Rooms ${Date.now()}`;
const BUSY = `${PREFIX} A busy`;
const QUIET = `${PREFIX} B quiet`;

const iso = (d: Date) => d.toISOString().replace("Z", "+00:00");

test.beforeAll(() => {
  const sqlite = new Database("e2e.db");
  const insert = sqlite.prepare(
    `INSERT INTO "Booking" ("guestName", "room", "startsAt", "endsAt", "status", "createdAt")
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const now = Date.now();
  const seed = (room: string, hours: number, status = "confirmed") =>
    insert.run("Guest", room, iso(new Date(now + hours * HOUR)), iso(new Date(now + (hours + 1) * HOUR)), status, iso(new Date(now)));
  seed(BUSY, 24);
  seed(BUSY, 48);
  seed(BUSY, -48);
  seed(BUSY, 72, "cancelled");
  seed(QUIET, -24);
  seed(QUIET, 96, "cancelled");
  sqlite.close();
});

test("lists booked rooms sorted by name with upcoming counts", async ({ request }) => {
  const res = await request.get("/api/rooms");
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { rooms: { room: string; upcoming: number }[] };
  expect(Array.isArray(body.rooms)).toBe(true);

  const names = body.rooms.map((r) => r.room);
  expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  expect(new Set(names).size).toBe(names.length);

  expect(body.rooms.filter((r) => r.room.startsWith(PREFIX))).toEqual([
    { room: BUSY, upcoming: 2 },
    { room: QUIET, upcoming: 0 },
  ]);
});
