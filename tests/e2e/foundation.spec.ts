import { expect, test } from "@playwright/test";

test("dashboard and health endpoint respond", async ({ page, request }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Agency Operations Dashboard" })).toBeVisible();

  const healthResponse = await request.get("/api/health");
  expect([200, 503]).toContain(healthResponse.status());
  const payload = (await healthResponse.json()) as { status: string; database: { status: string } };
  expect(["ok", "unavailable"]).toContain(payload.status);
  expect(["connected", "unconfigured", "unavailable"]).toContain(payload.database.status);
});
