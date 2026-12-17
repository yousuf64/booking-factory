import { expect, test } from "@playwright/test";

// GET /api/series/{id} (spec R8). Each test uses its own room so tests don't depend on each other.
const RUN = Date.now();
const roomFor = (name: string) => `E2E-SeriesRead-${name}-${RUN}`;

const series = (room: string) => ({
  guestName: "Ada",
  room,
  startsAt: "2027-01-04T09:00:00Z",
  endsAt: "2027-01-04T09:15:00Z",
  timeZone: "Europe/London",
  frequency: "weekly",
  count: 4,
});

test("GET /api/series/{id} returns the created series with its occurrences and statuses", async ({ request }) => {
  const room = roomFor("Read");
  const created = await request.post("/api/series", { data: series(room) });
  expect(created.status()).toBe(201);
  const createdBody = await created.json();

  // Cancel one occurrence: it must still be listed, with its status.
  const cancelledId = createdBody.bookings[1].id;
  const cancel = await request.post(`/api/bookings/${cancelledId}/cancel`);
  expect(cancel.status()).toBe(200);

  const res = await request.get(created.headers()["location"]);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(["bookings", "series"]);
  expect(body.series).toEqual(createdBody.series);
  expect(body.bookings).toEqual(
    createdBody.bookings.map((b: { id: number }) =>
      b.id === cancelledId ? { ...b, status: "cancelled" } : b,
    ),
  );
});

test("GET /api/series/abc returns 400 invalid_input", async ({ request }) => {
  const res = await request.get("/api/series/abc");
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
});

test("GET /api/series/999999 returns 404 not_found", async ({ request }) => {
  const res = await request.get("/api/series/999999");
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
