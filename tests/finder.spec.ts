import { test, expect, type Page } from "@playwright/test";

const field = (page: Page, n: number) => page.getByRole("combobox", { name: `Person ${n} location` });
const find = (page: Page) => page.getByRole("button", { name: "Find a spot" });

test.beforeEach(async ({ page }) => {
  // No provider traffic, authentication or writes to a hosted database.
  await page.route("https://**", (route) => route.abort());
  await page.route("**/api/suggest?*", (r) => r.fulfill({ json: { suggestions: [] } }));
  await page.route("**/api/reverse?*", (r) => r.fulfill({ json: { label: "New point" } }));
  await page.goto("/");
  await expect(page.locator(".title")).toBeVisible();
  await page.locator(".scene").waitFor({ state: "attached" });
});

test("empty submission focuses the first missing address, radio groups support arrows", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(find(page)).toBeInViewport({ ratio: 1 });
  await find(page).click();
  await expect(field(page, 1)).toBeFocused();
  await expect(page.getByRole("main").getByRole("alert")).toBeInViewport();
  await page.getByRole("radio", { name: "Cafés" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Restaurants" })).toBeChecked();
  await page.getByRole("radio", { name: "Shortest longest trip" }).press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Least total travel" })).toBeChecked();
});

test("mobile pin editor opens in view and returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".leaflet-container")).toHaveCount(0);
  await field(page, 1).fill("12.971, 77.591");
  await page.getByRole("option").click();
  const pin = page.getByRole("button", { name: /Fine-tune person 1/ });
  await pin.click();
  await expect(page.locator(".leaflet-container")).toBeInViewport();
  const done = page.getByRole("button", { name: "Done", exact: true });
  await expect(done).toBeInViewport();
  await done.click();
  await expect(pin).toBeFocused();
  await expect(pin).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("sparse rows, changing goals, retrying routes and invalidating old pins", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/meeting", async (r) => {
    const { people } = r.request().postDataJSON();
    expect(people.map((p: { colorIndex: number }) => p.colorIndex)).toEqual([0, 2]);
    expect(people.map((p: { id: number }) => p.id)).toEqual([0, 2]);
    await r.fulfill({ json: { people, scored: [
      { lat: 12.975, lon: 77.6, name: "Test café", times: [600, 720], distances: [3000, 3600], longest: 720, total: 1320 },
    ] } });
  });
  await page.route("**/api/route?*", async (r) => {
    calls++;
    if (calls <= 2) return r.fulfill({ status: 503 });
    await r.fulfill({ json: { coordinates: [[12.97, 77.59], [12.975, 77.6]] } });
  });
  await page.getByRole("button", { name: "Add person" }).click();
  await field(page, 1).fill("12.97, 77.59");
  await field(page, 3).fill("12.98, 77.61");
  await find(page).click();
  await expect(page.locator(".pin.person")).toHaveText(["1", "3"]);
  await expect(page.locator(".traveller")).toHaveText(["Person 1", "Person 3"]);
  await expect(page.locator(".peak")).toContainText("12 min");
  await page.getByRole("radio", { name: "Least total travel" }).click();
  await expect(page.locator(".peak")).toContainText("22 min");
  await page.getByRole("button", { name: "Retry routes" }).click();
  await expect(page.locator(".route-warning")).toHaveCount(0);
  await expect.poll(() => calls).toBe(4);
  await field(page, 2).fill("12.965, 77.60");
  await expect(page.locator(".pin.person, .card")).toHaveCount(0);
  await expect(page.getByText(/Search again to update/)).toBeVisible();
});

test("a late response after removing someone cannot restore an old result", async ({ page }) => {
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/meeting", async (r) => {
    await waiting;
    await r.fulfill({ json: { people: [], scored: [] } });
  });
  await page.getByRole("button", { name: "Add person" }).click();
  await field(page, 1).fill("12.97, 77.59");
  await field(page, 2).fill("12.98, 77.61");
  const request = page.waitForRequest("**/api/meeting");
  await find(page).click();
  await request;
  const aborted = page.waitForEvent("requestfailed", (r) => r.url().endsWith("/api/meeting"));
  await page.getByRole("button", { name: "Remove person 1" }).click();
  finish();
  await aborted;
  await expect(field(page, 2)).toHaveValue("12.98, 77.61");
  await expect(page.locator(".leaflet-container")).toHaveCount(0);
  await expect(find(page)).toBeEnabled();
});
