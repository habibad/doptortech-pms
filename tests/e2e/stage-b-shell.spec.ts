import { expect, test } from "@playwright/test";
import { Client } from "pg";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";

async function getEmployeeIdForUser(userId: string): Promise<string> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const res = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid",
      [userId],
    );
    if (!res.rows[0]?.id) throw new Error(`Missing employee for user ${userId}`);
    return res.rows[0].id;
  } finally {
    await client.end();
  }
}

test.describe("Phase 2.5 Stage B — Production Shell, Navigation & Route Alignment", () => {
  test.describe.configure({ mode: "serial" });

  let adminUser: ProvisionedE2EUser;
  let devUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let adminEmpId: string;
  let devEmpId: string;

  test.beforeAll(async () => {
    adminUser = await createE2ETestUser("stageb-admin", "ADMIN_CEO");
    devUser = await createE2ETestUser("stageb-dev", "DEVELOPER");
    smUser = await createE2ETestUser("stageb-sm", "SALES_MANAGER");
    adminEmpId = await getEmployeeIdForUser(adminUser.userId);
    devEmpId = await getEmployeeIdForUser(devUser.userId);
  });

  test.afterAll(async () => {
    if (adminUser) await cleanupE2ETestUser(adminUser.userId);
    if (devUser) await cleanupE2ETestUser(devUser.userId);
    if (smUser) await cleanupE2ETestUser(smUser.userId);
  });

  test("repairs header links with real employee UUID, hides Role Preview/Demo badge, and protects self vs directory routes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaUi(page, devUser);

    // Role Preview switcher and Demo badge are absent in production build
    await expect(page.getByRole("button", { name: /Role:/i })).toHaveCount(0);
    await expect(page.getByText("Demo", { exact: true })).toHaveCount(0);

    // Header user menu routes to real employee UUID and omits Workspace Settings
    await page.getByRole("button", { name: new RegExp(devUser.name, "i") }).click();
    const profileItem = page.getByRole("menuitem", { name: /My Member Profile/i });
    const kpiItem = page.getByRole("menuitem", { name: /My Performance & KPI/i });
    await expect(profileItem).toHaveAttribute("href", `/members/${devEmpId}`);
    await expect(kpiItem).toHaveAttribute("href", `/performance/${devEmpId}`);
    await expect(page.getByRole("menuitem", { name: /Workspace Settings/i })).toHaveCount(0);

    // Self profile works
    await profileItem.click();
    await page.waitForURL(new RegExp(`/members/${devEmpId}`));
    await expect(page.getByRole("heading", { name: devUser.name })).toBeVisible();

    // Cross-employee profile & full directory are blocked (403) for Developer
    await page.goto(`/members/${adminEmpId}`);
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    await page.goto("/members");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    await page.goto("/teams");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    await page.goto(`/performance/${adminEmpId}`);
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    // Self KPI page works
    await page.goto(`/performance/${devEmpId}`);
    await expect(page.getByRole("heading", { name: new RegExp(devUser.name, "i") })).toBeVisible();

    // Clean logout
    await page.getByRole("button", { name: new RegExp(devUser.name, "i") }).click();
    await page.getByRole("menuitem", { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/);
  });

  test("aligns cancellation allocation guard and verifies PostgreSQL-backed settings, roles, permissions, members, and teams", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Sales Manager cannot directly access /cancellations/allocations or /settings/*
    await signInViaUi(page, smUser);
    await page.goto("/cancellations/allocations");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    // Admin / CEO sees real DB-backed directory, teams, settings, roles, and permission matrix
    await signInViaUi(page, adminUser);
    await page.goto("/members");
    await expect(page.getByRole("heading", { name: "Agency Members" })).toBeVisible();
    await expect(page.getByText(devUser.name)).toBeVisible();

    await page.goto("/teams");
    await expect(page.getByRole("heading", { name: "Agency Teams & Departments" })).toBeVisible();
    await expect(page.getByText("Engineering")).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "System Administration" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Save General Settings/i })).toHaveCount(0);

    await page.goto("/settings/roles");
    await expect(page.getByRole("heading", { name: "Canonical Role Directory" })).toBeVisible();
    await expect(page.getByText("ADMIN_CEO", { exact: true })).toBeVisible();
    await expect(page.getByText("DEVELOPER", { exact: true })).toBeVisible();

    await page.goto("/settings/permissions");
    await expect(page.getByRole("heading", { name: "Database Permission Matrix" })).toBeVisible();
    await expect(page.getByText("19 Seeded Permissions")).toBeVisible();
    await expect(page.getByText("projects:launch")).toBeVisible();
  });
});
