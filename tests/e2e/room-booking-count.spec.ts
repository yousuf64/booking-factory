import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";

// Seed the same throwaway e2e database the server uses (see playwright.config.ts).
// The generated Prisma client is ESM-only and can't load in Playwright's test runner,
// and there is no create endpoint yet, so rows are inserted with better-sqlite3 using the
// adapter's default DateTime format (ISO 8601, "+00:00" offset).
const HOUR = 3_600_000;
const ROOM = `E2E Count ${Date.now()}`;

const iso = (d: Date) => d.toISOString().replace("Z", "+00:00");

test.beforeAll(() => {
  const sqlite = new Database("e2e.db");
  const insert = sqlite.prepare(
    `INSERT INTO "Booking" ("guestName", "room", "startsAt", "endsAt", "status", "createdAt")
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const now = Date.now();
  const seed = (guest: string, hours: number, status = "confirmed") =>
    insert.run(guest, ROOM, iso(new Date(now + hours * HOUR)), iso(new Date(now + (hours + 1) * HOUR)), status, iso(new Date(now)));
  seed("Upcoming 1", 24);
  seed("Upcoming 2", 48);
  seed("Past", -48);
  seed("Cancelled", 72, "cancelled");
  sqlite.close();
});

test("counts upcoming confirmed bookings for a room", async ({ request }) => {
  const res = await request.get(`/api/rooms/${encodeURIComponent(ROOM)}/bookings/count`);
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ room: ROOM, upcoming: 2 });
});

test("a room with no bookings returns 0", async ({ request }) => {
  const res = await request.get("/api/rooms/NoSuchRoom/bookings/count");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ room: "NoSuchRoom", upcoming: 0 });
});

test("a too-long room name returns 400 with zod issues", async ({ request }) => {
  const res = await request.get(`/api/rooms/${"a".repeat(51)}/bookings/count`);
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
  expect(body.issues[0].path).toEqual(["room"]);
});

test("a blank room name returns 400 with zod issues", async ({ request }) => {
  const res = await request.get("/api/rooms/%20/bookings/count");
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
});
