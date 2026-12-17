import { expect, test } from "@playwright/test";

// Each test uses its own room so tests don't depend on each other's data.
const booking = (room: string, startsAt: string, endsAt: string) => ({
  guestName: "  Ada  ",
  room: `  ${room}  `,
  startsAt,
  endsAt,
});

test("POST /api/bookings creates a booking: 201 + Location", async ({ request }) => {
  const res = await request.post("/api/bookings", {
    data: booking("E2E-Create", "2027-03-01T09:00:00Z", "2027-03-01T10:00:00Z"),
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.booking).toMatchObject({ guestName: "Ada", room: "E2E-Create", status: "confirmed" });
  expect(res.headers()["location"]).toBe(`/api/bookings/${body.booking.id}`);
});

test("GET /api/bookings returns bookings with seriesId null for single bookings", async ({ request }) => {
  const created = await request.post("/api/bookings", {
    data: booking("E2E-List", "2027-03-02T09:00:00Z", "2027-03-02T10:00:00Z"),
  });
  expect(created.status()).toBe(201);
  const { booking: single } = await created.json();

  const res = await request.get("/api/bookings");
  expect(res.status()).toBe(200);
  const { bookings } = await res.json();
  expect(bookings.length).toBeGreaterThan(0);
  for (const b of bookings) expect(b).toHaveProperty("seriesId");
  expect(bookings.find((b: { id: number }) => b.id === single.id)).toMatchObject({
    room: "E2E-List",
    status: "confirmed",
    seriesId: null,
  });
});

test("POST /api/bookings rejects invalid input with 400",async ({ request }) => {
  const res = await request.post("/api/bookings", {
    data: booking("E2E-Invalid", "2027-03-01T09:00:00Z", "2027-03-01T17:15:00Z"),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid_input");
  expect(body.issues[0].path).toEqual(["endsAt"]);
});

test("POST /api/bookings rejects a non-JSON body with 400", async ({ request }) => {
  const res = await request.post("/api/bookings", {
    data: "not json",
    headers: { "content-type": "application/json" },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toBe("invalid_input");
});

test("POST /api/bookings rejects an overlap with 409", async ({ request }) => {
  const first = await request.post("/api/bookings", {
    data: booking("E2E-Overlap", "2027-03-01T09:00:00Z", "2027-03-01T11:00:00Z"),
  });
  expect(first.status()).toBe(201);
  const { booking: created } = await first.json();

  const res = await request.post("/api/bookings", {
    data: booking("E2E-Overlap", "2027-03-01T10:00:00Z", "2027-03-01T12:00:00Z"),
  });
  expect(res.status()).toBe(409);
  expect(await res.json()).toEqual({ error: "overlap", conflictingId: created.id });
});
