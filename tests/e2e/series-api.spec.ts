import { expect, test } from "@playwright/test";

// Each test uses its own room (unique per run) so tests don't depend on each other's data.
const RUN = Date.now();
const roomFor = (name: string) => `E2E-Series-${name}-${RUN}`;

// Example 1: Mondays 2027-01-04 … 01-25, 09:00–09:15 Europe/London (= UTC in winter).
const series = (room: string, extra: Record<string, unknown> = {}) => ({
  guestName: "  Ada  ",
  room: `  ${room}  `,
  startsAt: "2027-01-04T09:00:00Z",
  endsAt: "2027-01-04T09:15:00Z",
  timeZone: "Europe/London",
  frequency: "weekly",
  count: 4,
  ...extra,
});

const MONDAYS = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"];

test("POST /api/series creates a series: 201 + Location + body shape", async ({ request }) => {
  const room = roomFor("Create");
  const res = await request.post("/api/series", { data: series(room) });

  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(["bookings", "series"]);
  expect(body.series).toEqual({
    id: expect.any(Number),
    guestName: "Ada",
    room,
    timeZone: "Europe/London",
    frequency: "weekly",
    until: null,
    count: 4,
  });
  expect(res.headers()["location"]).toBe(`/api/series/${body.series.id}`);
  expect(body.bookings.map((b: { startsAt: string }) => b.startsAt)).toEqual(
    MONDAYS.map((d) => `${d}T09:00:00.000Z`),
  );
  for (const b of body.bookings) {
    expect(b).toMatchObject({ room, guestName: "Ada", status: "confirmed", seriesId: body.series.id });
  }
});

test("POST /api/series rejects a non-JSON body with 400", async ({ request }) => {
  const res = await request.post("/api/series", {
    data: "not json",
    headers: { "content-type": "application/json" },
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(Array.isArray(body.issues)).toBe(true);
});

test("POST /api/series rejects both until and count with 400", async ({ request }) => {
  const res = await request.post("/api/series", {
    data: series(roomFor("Both"), { until: "2027-02-01" }),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(body.issues.length).toBeGreaterThan(0);
});

test("POST /api/series rejects neither until nor count with 400", async ({ request }) => {
  const res = await request.post("/api/series", {
    data: series(roomFor("Neither"), { count: undefined }),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(body.issues.length).toBeGreaterThan(0);
});

test("POST /api/series rejects an unknown time zone with 400", async ({ request }) => {
  const res = await request.post("/api/series", {
    data: series(roomFor("Zone"), { timeZone: "Mars/Olympus" }),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(body.issues.map((i: { path: string[] }) => i.path)).toContainEqual(["timeZone"]);
});

test("POST /api/series rejects a clash with 409 and lists the conflicts", async ({ request }) => {
  const room = roomFor("Clash");
  const single = await request.post("/api/bookings", {
    data: { guestName: "Bob", room, startsAt: "2027-01-18T09:00:00Z", endsAt: "2027-01-18T10:00:00Z" },
  });
  expect(single.status()).toBe(201);
  const { booking } = await single.json();

  const res = await request.post("/api/series", { data: series(room) });

  expect(res.status()).toBe(409);
  expect(await res.json()).toEqual({
    error: "overlap",
    conflicts: [
      { startsAt: "2027-01-18T09:00:00.000Z", endsAt: "2027-01-18T09:15:00.000Z", conflictingId: booking.id },
    ],
  });
  // Nothing was created: the room still has only the single booking.
  const count = await request.get(`/api/rooms/${encodeURIComponent(room)}/bookings/count`);
  expect((await count.json()).upcoming).toBe(1);
});

test("occurrences appear in GET /api/bookings and the room count", async ({ request }) => {
  const room = roomFor("Listed");
  const created = await request.post("/api/series", { data: series(room) });
  expect(created.status()).toBe(201);
  const { series: s } = await created.json();

  const list = await request.get("/api/bookings");
  expect(list.status()).toBe(200);
  const { bookings } = await list.json();
  const mine = bookings.filter((b: { room: string }) => b.room === room);
  expect(mine).toHaveLength(4);
  for (const b of mine) expect(b).toMatchObject({ seriesId: s.id, status: "confirmed" });

  const count = await request.get(`/api/rooms/${encodeURIComponent(room)}/bookings/count`);
  expect(count.status()).toBe(200);
  expect(await count.json()).toEqual({ room, upcoming: 4 });
});
