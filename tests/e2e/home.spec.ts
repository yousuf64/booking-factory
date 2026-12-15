import { expect, test } from "@playwright/test";

test("home page shows the bookings heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Bookings" })).toBeVisible();
});

test("home page shows No upcoming bookings on a fresh database", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No upcoming bookings")).toBeVisible();
});

test("bookings API returns a list", async ({ request }) => {
  const res = await request.get("/api/bookings");
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(Array.isArray(body.bookings)).toBe(true);
});
