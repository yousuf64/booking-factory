import { expect, test } from "@playwright/test";

// Each test uses its own room (unique per run) so tests don't depend on each other's data.
const RUN = Date.now();
const roomFor = (name: string) => `E2E-SeriesCancel-${name}-${RUN}`;

// Example 1 in a fresh room: Mondays 2027-01-04 … 01-25, 09:00–09:15Z (all in the future).
async function createSeries(request: import("@playwright/test").APIRequestContext, room: string) {
  const res = await request.post("/api/series", {
    data: {
      guestName: "Ada",
      room,
      startsAt: "2027-01-04T09:00:00Z",
      endsAt: "2027-01-04T09:15:00Z",
      timeZone: "Europe/London",
      frequency: "weekly",
      count: 4,
    },
  });
  expect(res.status()).toBe(201);
  return (await res.json()) as {
    series: { id: number };
    bookings: { id: number; startsAt: string }[];
  };
}

test("POST /api/series/{id}/cancel cancels the series, then 409 on repeat", async ({ request }) => {
  const room = roomFor("Whole");
  const { series } = await createSeries(request, room);

  const res = await request.post(`/api/series/${series.id}/cancel`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(["cancelled", "series"]);
  expect(body.series).toMatchObject({ id: series.id, room, frequency: "weekly", count: 4 });
  expect(body.cancelled.map((b: { startsAt: string }) => b.startsAt)).toEqual(
    ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"].map((d) => `${d}T09:00:00.000Z`),
  );
  for (const b of body.cancelled) expect(b).toMatchObject({ status: "cancelled", seriesId: series.id });

  const count = await request.get(`/api/rooms/${encodeURIComponent(room)}/bookings/count`);
  expect((await count.json()).upcoming).toBe(0);

  const again = await request.post(`/api/series/${series.id}/cancel`);
  expect(again.status()).toBe(409);
  expect(await again.json()).toEqual({ error: "already_cancelled" });
});

test("POST /api/series/abc/cancel returns 400", async ({ request }) => {
  const res = await request.post("/api/series/abc/cancel");
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
});

test("POST /api/series/999999/cancel returns 404", async ({ request }) => {
  const res = await request.post("/api/series/999999/cancel");
  expect(res.status()).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});

test("cancelling one occurrence via /api/bookings/{id}/cancel leaves the others", async ({ request }) => {
  const room = roomFor("One");
  const { bookings } = await createSeries(request, room);
  const jan18 = bookings[2];

  const res = await request.post(`/api/bookings/${jan18.id}/cancel`);
  expect(res.status()).toBe(200);
  expect((await res.json()).booking).toMatchObject({ id: jan18.id, status: "cancelled" });

  const count = await request.get(`/api/rooms/${encodeURIComponent(room)}/bookings/count`);
  expect((await count.json()).upcoming).toBe(3);
});
