import { expect, test } from "@playwright/test";

test("foundation landing page and health endpoint respond", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("Phase 1 — Foundation")).toBeVisible();

  const healthResponse = await request.get("/api/health");
  expect([200, 503]).toContain(healthResponse.status());
  const payload = (await healthResponse.json()) as { status: string; database: { status: string } };
  expect(["ok", "unavailable"]).toContain(payload.status);
  expect(["connected", "unconfigured", "unavailable"]).toContain(payload.database.status);
});
