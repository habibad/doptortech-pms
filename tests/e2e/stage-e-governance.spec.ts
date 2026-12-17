import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";
import {
  cleanupE2EFixtureByClientPrefix,
  cleanupE2EKpiArtifacts,
  getEmployeeIdByUserId,
  seedE2EProjectFixture,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const E2E_PREFIX = "StageE E2E GovCorp";
const PERIOD_PREFIX = "StageE E2E Period";

async function switchSignedInUser(page: Page, user: ProvisionedE2EUser) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await signInViaUi(page, user);
}

test.describe("Phase 2.4 Stage E: Cancellation, Responsibility, Refund & KPI E2E", () => {
  let adminUser: ProvisionedE2EUser;
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let devAUser: ProvisionedE2EUser;
  let devBUser: ProvisionedE2EUser;
  let fixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    adminUser = await createE2ETestUser("se-admin", "ADMIN_CEO");
    assignerUser = await createE2ETestUser("se-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("se-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("se-sm", "SALES_MANAGER");
    devAUser = await createE2ETestUser("se-deva", "DEVELOPER");
    devBUser = await createE2ETestUser("se-devb", "DEVELOPER");

    await cleanupE2EKpiArtifacts({
      employeeUserIds: [devAUser.userId, devBUser.userId],
      periodNamePrefix: PERIOD_PREFIX,
    });

    fixture = await seedE2EProjectFixture({
      companyPrefix: E2E_PREFIX,
      assignerUserId: assignerUser.userId,
      pmUserId: pmUser.userId,
      smUserId: smUser.userId,
      devUserId: devAUser.userId,
    });
  });

  test.afterAll(async () => {
    await cleanupE2EKpiArtifacts({
      employeeUserIds: [devAUser?.userId, devBUser?.userId].filter(Boolean) as string[],
      periodNamePrefix: PERIOD_PREFIX,
    });
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    for (const u of [adminUser, assignerUser, pmUser, smUser, devAUser, devBUser]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("executes cancellation request -> 100% responsibility -> Admin approval -> staged refund -> KPI snapshot & privacy", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const devAEmpId = await getEmployeeIdByUserId(devAUser.userId);
    const pmEmpId = await getEmployeeIdByUserId(pmUser.userId);

    // 1. PM requests cancellation via /cancellations
    await switchSignedInUser(page, pmUser);
    await page.goto("/cancellations");
    await expect(page.getByRole("heading", { name: "Project Cancellations" })).toBeVisible();
    await page.getByRole("button", { name: "Request Cancellation" }).click();

    const reqDialog = page.getByRole("dialog");
    await reqDialog.locator("select").first().selectOption(fixture.projectId!);
    await reqDialog.locator('input[type="number"]').fill("400");
    await reqDialog
      .locator("textarea")
      .fill("E2E verified cancellation triggered by client contract pivot.");
    await reqDialog.getByRole("button", { name: "Submit Request" }).click();

    await page.waitForURL(/\/cancellations\/[0-9a-f-]+$/i, { timeout: 15_000 });
    const cancellationUrl = page.url();
    const cancellationId = cancellationUrl.split("/").pop()!;

    // 2. PM drafts responsibility allocations: 90% must block Save, 100% unlocks Save
    await page.getByRole("button", { name: "Add Employee Share" }).click();
    await page.getByLabel("Select employee 1").selectOption(devAEmpId);
    await page.getByLabel("Responsibility share 1").fill("60");
    await page
      .getByPlaceholder("Explicit justification & evidence for responsibility attribution *")
      .first()
      .fill("Primary backend delivery delay.");

    await page.getByRole("button", { name: "Add Employee Share" }).click();
    await page.getByLabel("Select employee 2").selectOption(pmEmpId);
    await page.getByLabel("Responsibility share 2").fill("30");
    await page
      .getByPlaceholder("Explicit justification & evidence for responsibility attribution *")
      .nth(1)
      .fill("Milestone escalation lag.");

    await expect(page.getByText("Total: 90.00% (Must equal 100%)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save 100% Allocation" })).toBeDisabled();

    await page.getByLabel("Responsibility share 2").fill("40");
    await expect(page.getByText("Total: 100.00% ✓ Valid")).toBeVisible();
    await page.getByRole("button", { name: "Save 100% Allocation" }).click();
    await expect(page.getByText("Responsibility allocations saved (100% validated).")).toBeVisible({
      timeout: 10_000,
    });

    // PM cannot see Admin approval button
    await expect(
      page.getByRole("button", { name: "Approve Cancellation (Admin / CEO)" }),
    ).toHaveCount(0);

    // 3. Admin approves cancellation & locks responsibility allocations
    await switchSignedInUser(page, adminUser);
    await page.goto(cancellationUrl);
    await expect(
      page.getByRole("button", { name: "Approve Cancellation (Admin / CEO)" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Approve Cancellation (Admin / CEO)" }).click();

    const approveDialog = page.getByRole("dialog");
    await approveDialog.locator("textarea").fill("Verified 60/40 responsibility and $400 refund limit.");
    await approveDialog.getByRole("button", { name: "Confirm Approval" }).click();
    await expect(page.getByText("Responsibility Allocation Audit History")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("APPROVED", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Save 100% Allocation" })).toHaveCount(0);

    // 4. Admin creates & processes staged refund on /refunds
    await page.goto("/refunds");
    await expect(page.getByRole("heading", { name: "Refund Tracking" })).toBeVisible();
    await page.getByRole("button", { name: "New Staged Refund" }).click();

    const refundDialog = page.getByRole("dialog");
    await refundDialog.locator("select").first().selectOption(cancellationId);
    await refundDialog.locator('input[type="number"]').fill("250");
    await refundDialog.locator("textarea").fill("Tranche 1 E2E verified client refund.");
    await refundDialog.getByRole("button", { name: "Create Refund Request" }).click();

    const refundRow = page.locator("tr", { hasText: "$250.00" }).first();
    await expect(refundRow).toBeVisible({ timeout: 10_000 });

    await refundRow.getByRole("button", { name: "Approve" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expect(refundRow.getByRole("button", { name: "Process" })).toBeVisible({ timeout: 10_000 });

    await refundRow.getByRole("button", { name: "Process" }).click();
    const processDialog = page.getByRole("dialog");
    await processDialog.getByPlaceholder("e.g., WIRE-2026-99145").fill("E2E-WIRE-250");
    await processDialog.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("E2E-WIRE-250")).toBeVisible({ timeout: 10_000 });

    // 5. Verify Developer KPI Formula page excludes QA Pass Rate & calculates/publishes snapshot
    await page.goto("/performance/kpis");
    await expect(page.getByText("Approved Deliverable Completion")).toBeVisible();
    await expect(page.getByText("On-time Task Completion")).toBeVisible();
    await expect(page.getByText("Revision / Rework Score")).toBeVisible();
    await expect(page.getByText("Responsibility-based Cancellation Impact")).toBeVisible();
    await expect(page.getByText(/QA Pass Rate/i)).toHaveCount(0);

    await page.goto("/performance");
    await page.getByRole("button", { name: "New Period" }).click();
    const periodName = `${PERIOD_PREFIX} ${randomUUID().slice(0, 6)}`;
    const periodDialog = page.getByRole("dialog");
    await periodDialog.getByPlaceholder("e.g., 2027-01 Monthly").fill(periodName);
    await periodDialog.locator('input[type="date"]').first().fill("2026-01-01");
    await periodDialog.locator('input[type="date"]').nth(1).fill("2027-12-31");
    await periodDialog.getByRole("button", { name: "Create Period" }).click();
    await expect(page.getByText(`Reporting period "${periodName}" created.`)).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: "Calculate Developer KPI" }).click();
    const calcDialog = page.getByRole("dialog");
    await calcDialog.locator("select").first().selectOption(devAEmpId);
    const periodOptionValue = await calcDialog
      .locator("select")
      .nth(1)
      .locator("option", { hasText: periodName })
      .getAttribute("value");
    await calcDialog.locator("select").nth(1).selectOption(periodOptionValue!);
    await calcDialog.getByRole("button", { name: "Run Calculation" }).click();

    await expect(calcDialog).toBeHidden({ timeout: 10_000 });
    await page.locator(`a[href="/performance/${devAEmpId}"]`, { hasText: "Breakdown" }).first().click();
    await page.waitForURL(new RegExp(`/performance/${devAEmpId}`), { timeout: 15_000 });
    await expect(page.getByText(devAUser.name).first()).toBeVisible();

    // 6. Developer cross-employee privacy check: devB cannot view devA's KPI
    await switchSignedInUser(page, devBUser);
    await page.goto(`/performance/${devAEmpId}`);
    await expect(page.getByText("Employee KPI Unavailable")).toBeVisible({ timeout: 10_000 });
  });
});
