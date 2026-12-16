import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";

// There is no create endpoint yet, so seed the e2e database (see playwright.config.ts)
// directly. The generated Prisma client can't load in Playwright's transform
// (it uses import.meta), so write the row with better-sqlite3, storing dates the way
// the Prisma adapter does (ISO 8601 with "+00:00").
function seedBooking(): { id: number } {
  const sqlite = new Database("e2e.db");
  try {
    const iso = (s: string) => new Date(s).toISOString().replace("Z", "+00:00");
    const info = sqlite
      .prepare(
        `INSERT INTO "Booking" (guestName, room, startsAt, endsAt, status, createdAt)
         VALUES (?, ?, ?, ?, 'confirmed', ?)`,
      )
      .run(
        "E2E guest",
        "Orchid",
        iso("2027-02-01T09:00:00Z"),
        iso("2027-02-01T10:00:00Z"),
        new Date().toISOString().replace("Z", "+00:00"),
      );
    return { id: Number(info.lastInsertRowid) };
  } finally {
    sqlite.close();
  }
}

test("cancelling a booking returns 200 with the cancelled booking, then 409", async ({ request }) => {
  const booking = seedBooking();

  const res = await request.post(`/api/bookings/${booking.id}/cancel`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.booking.id).toBe(booking.id);
  expect(body.booking.status).toBe("cancelled");
  expect(body.booking.startsAt).toBe("2027-02-01T09:00:00.000Z");

  const again = await request.post(`/api/bookings/${booking.id}/cancel`);
  expect(again.status()).toBe(409);
  expect(await again.json()).toEqual({ error: "already_cancelled" });
});

test("cancelling an unknown booking returns 404", async ({ request }) => {
  const res = await request.post("/api/bookings/999999999/cancel");
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});

test("cancelling with a non-numeric id returns 400 with zod issues", async ({ request }) => {
  const res = await request.post("/api/bookings/abc/cancel");
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
  expect(body.issues[0].path).toEqual(["id"]);
});
