import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";
import {
  cleanupE2EFixtureByClientPrefix,
  seedE2EProjectFixture,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const E2E_PREFIX = "StageF E2E Analytics";

async function switchSignedInUser(page: Page, user: ProvisionedE2EUser) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await signInViaUi(page, user);
}

async function cleanupStageFE2EReportsByActor(userId: string) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !userId) return;
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const empRes = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid",
      [userId],
    );
    const empId = empRes.rows[0]?.id;
    if (empId) {
      const repRes = await client.query<{ id: string; period_id: string }>(
        "SELECT id, period_id FROM monthly_reports WHERE generated_by = $1::uuid OR published_by = $1::uuid",
        [empId],
      );
      const repIds = repRes.rows.map((r) => r.id);
      if (repIds.length > 0) {
        await client.query("DELETE FROM monthly_employee_reports WHERE report_id = ANY($1::uuid[])", [
          repIds,
        ]);
        await client.query("DELETE FROM monthly_report_metrics WHERE report_id = ANY($1::uuid[])", [
          repIds,
        ]);
        await client.query("DELETE FROM monthly_reports WHERE id = ANY($1::uuid[])", [repIds]);
      }
      // Clean empty Monthly periods auto-created only if no reports or KPI results reference them
      for (const pId of new Set(repRes.rows.map((r) => r.period_id))) {
        await client.query(
          `DELETE FROM reporting_periods rp
           WHERE rp.id = $1::uuid
             AND NOT EXISTS (SELECT 1 FROM monthly_reports mr WHERE mr.period_id = rp.id)
             AND NOT EXISTS (SELECT 1 FROM employee_kpi_results ekr WHERE ekr.period_id = rp.id)`,
          [pId],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

test.describe("Phase 2.4 Stage F: Monthly Reports, Analytics & Dashboard E2E", () => {
  let adminUser: ProvisionedE2EUser;
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let devUser: ProvisionedE2EUser;
  let fixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    adminUser = await createE2ETestUser("sf-admin", "ADMIN_CEO");
    assignerUser = await createE2ETestUser("sf-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("sf-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("sf-sm", "SALES_MANAGER");
    devUser = await createE2ETestUser("sf-dev", "DEVELOPER");

    fixture = await seedE2EProjectFixture({
      companyPrefix: E2E_PREFIX,
      assignerUserId: assignerUser.userId,
      pmUserId: pmUser.userId,
      smUserId: smUser.userId,
      devUserId: devUser.userId,
    });
  });

  test.afterAll(async () => {
    if (adminUser) await cleanupStageFE2EReportsByActor(adminUser.userId);
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    for (const u of [adminUser, assignerUser, pmUser, smUser, devUser]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("renders live PostgreSQL dashboard & /reports/* modules, versions & publishes immutable report snapshots, and enforces RBAC", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Live Agency Operations Dashboard
    await switchSignedInUser(page, adminUser);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Agency Operations Dashboard" })).toBeVisible();
    await expect(page.getByText("Timezone: Asia/Dhaka")).toBeVisible();
    await expect(page.getByText(fixture.projectCode!).first()).toBeVisible({ timeout: 10_000 });

    // 2. Monthly Executive Reports -> Generate Draft -> Publish -> Create v2 Correction Version
    await page.goto("/reports/monthly");
    await expect(page.getByRole("heading", { name: "Monthly Executive Reports" })).toBeVisible();
    await expect(page.getByText(/Same-Month Operational Activity/)).toBeVisible();
    await expect(page.getByText(/Cohort Conversion \(/)).toBeVisible();

    await page.getByRole("button", { name: "Generate / Refresh Draft" }).click();
    await expect(page.getByText(/Saved .* v\d+ \(DRAFT\)/)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("tab", { name: /Saved Versions/i }).click();
    await expect(page.getByText("Editable Draft").first()).toBeVisible();
    await page.getByRole("button", { name: "Publish" }).first().click();
    await expect(page.getByText(/Published v\d+ — historical snapshot is now immutable/)).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: /New Version \(v\d+\)/ }).first().click();
    await expect(page.getByText(/Created correction draft v\d+/)).toBeVisible({ timeout: 10_000 });

    // Cancellations & Refunds Tab
    await page.getByRole("tab", { name: /Cancellations & Refunds/i }).click();
    await expect(page.getByText("Responsibility Attribution by Employee")).toBeVisible();
    await expect(page.getByText("Staged Refund Ledger Reconciliation")).toBeVisible();

    // 3. Sales, Projects & Employee Performance live report pages
    await page.goto("/reports/sales");
    await expect(page.getByRole("heading", { name: "Sales & CRM Reports" })).toBeVisible();
    await expect(page.getByText("Operational Deal Ratio")).toBeVisible();

    await page.goto("/reports/projects");
    await expect(page.getByRole("heading", { name: "Project Delivery Reports" })).toBeVisible();
    await expect(page.getByText("100% Tasks Awaiting Delivery")).toBeVisible();

    await page.goto("/reports/employees");
    await expect(page.getByRole("heading", { name: "Employee Performance Reports" })).toBeVisible();
    await expect(page.getByText("Approved Deliverable Completion")).toBeVisible();
    await expect(page.getByText("40%")).toBeVisible();
    await expect(page.getByText(/QA Pass Rate/i)).toHaveCount(0);

    // 4. Role isolation: PM sees Project Delivery Reports, blocked from Sales Reports API & /reports/sales
    await switchSignedInUser(page, pmUser);
    await page.goto("/reports/projects");
    await expect(page.getByRole("heading", { name: "Project Delivery Reports" })).toBeVisible();
    await page.goto("/reports/sales");
    await expect(page.getByText("Sales report unavailable")).toBeVisible();

    // 5. Developer cannot access any /reports/* API endpoint
    await switchSignedInUser(page, devUser);
    const devMonthlyStatus = await page.evaluate(async () => {
      const res = await fetch("/api/reports/overview");
      return res.status;
    });
    expect(devMonthlyStatus).toBe(403);
  });
});
