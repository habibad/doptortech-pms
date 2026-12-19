import { expect, test } from "@playwright/test";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";

let e2eUser: ProvisionedE2EUser;

test.beforeAll(async () => {
  e2eUser = await createE2ETestUser("foundation");
});

test.afterAll(async () => {
  if (e2eUser) {
    await cleanupE2ETestUser(e2eUser.userId);
  }
});

test("enforces login redirect, sign-in, protected dashboard access, health check, and logout", async ({
  page,
  request,
}) => {
  // 1. Unauthenticated access to protected route redirects to /login
  await page.goto("/dashboard");
  await page.waitForURL(/\/login\?next=%2Fdashboard/);
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();

  // 2. Wrong password displays generic invalid credentials error
  await page.getByLabel("Email address").fill(e2eUser.email);
  await page.getByLabel("Password").fill("WrongPassword999");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText("Invalid email or password.")).toBeVisible();

  // 3. Valid sign-in grants workspace access and displays authenticated user name in header
  await signInViaUi(page, e2eUser);
  await expect(page.getByRole("heading", { name: "Agency Operations Dashboard" })).toBeVisible();
  await expect(page.getByText(e2eUser.name)).toBeVisible();

  // 4. Health endpoint remains accessible with minimal Stage C payload
  const healthResponse = await request.get("/api/health");
  expect([200, 503]).toContain(healthResponse.status());
  const payload = (await healthResponse.json()) as Record<string, unknown>;
  expect(["ok", "unavailable"]).toContain(payload.status);
  expect(payload.service).toBe("doptortech-pms");
  expect(typeof payload.timestamp).toBe("string");
  expect(payload.database).toBeUndefined();
  expect(payload.environment).toBeUndefined();
  expect(healthResponse.headers()["cache-control"]).toBe("private, no-store");

  // 5. Logout revokes session and redirects back to /login; protected route blocks again
  await page.getByRole("button", { name: new RegExp(e2eUser.name) }).click();
  await page.getByRole("menuitem", { name: "Sign Out" }).click();
  await page.waitForURL(/\/login/);

  await page.goto("/dashboard");
  await page.waitForURL(/\/login/);
});
