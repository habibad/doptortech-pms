import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";
import {
  cleanupE2EFixtureByClientPrefix,
  seedE2EConfirmedDeal,
  seedE2EPendingCancellation,
  seedE2EProjectFixture,
  seedE2ESubmittedHandover,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "qa-screenshots");
const QA_FIXTURE_PREFIX = "QA StageB Fixture";
const QA_TEST_COMPANY = `QA Logistics ${randomUUID().slice(0, 6)}`;

let qaUser: ProvisionedE2EUser;
let qaAssignerUser: ProvisionedE2EUser;
let qaDevUser: ProvisionedE2EUser;
let qaPmUser: ProvisionedE2EUser;
let qaSmUser: ProvisionedE2EUser;
let qaSalesMemberUser: ProvisionedE2EUser;
let qaProjectFixture: StageBE2EFixtureIds;
let qaHandoverFixture: { handoverId: string; handoverCode: string };
let qaCancellationFixture: { cancellationId: string; cancellationCode: string };

test.beforeAll(async () => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await cleanupE2EFixtureByClientPrefix(QA_FIXTURE_PREFIX);
  qaUser = await createE2ETestUser("qa", "ADMIN_CEO");
  qaAssignerUser = await createE2ETestUser("qa-assigner", "PROJECT_ASSIGNER");
  qaDevUser = await createE2ETestUser("qa-dev", "DEVELOPER");
  qaPmUser = await createE2ETestUser("qa-pm", "PROJECT_MANAGER");
  qaSmUser = await createE2ETestUser("qa-sm", "SALES_MANAGER");
  qaSalesMemberUser = await createE2ETestUser("qa-sales", "SALES_MEMBER");

  await seedE2EConfirmedDeal({
    companyPrefix: `${QA_FIXTURE_PREFIX} Launch`,
    ownerUserId: qaSmUser.userId,
  });
  qaProjectFixture = await seedE2EProjectFixture({
    companyPrefix: QA_FIXTURE_PREFIX,
    assignerUserId: qaUser.userId,
    pmUserId: qaPmUser.userId,
    smUserId: qaSmUser.userId,
    devUserId: qaDevUser.userId,
  });
  qaHandoverFixture = await seedE2ESubmittedHandover({
    projectId: qaProjectFixture.projectId!,
    outgoingUserId: qaSmUser.userId,
    incomingUserId: qaUser.userId,
  });
  qaCancellationFixture = await seedE2EPendingCancellation({
    projectId: qaProjectFixture.projectId!,
    requestedByUserId: qaPmUser.userId,
    firstEmployeeUserId: qaDevUser.userId,
    secondEmployeeUserId: qaSmUser.userId,
  });
});

test.afterAll(async () => {
  await cleanupE2EFixtureByClientPrefix(QA_FIXTURE_PREFIX);
  const connectionString = process.env.DATABASE_URL;
  if (connectionString) {
    const client = new Client({ connectionString });
    await client.connect();
    try {
      const qRows = await client.query<{ id: string }>(
        "SELECT id FROM client_queries WHERE subject = $1",
        ["QA Verification Query"],
      );
      for (const qRow of qRows.rows) {
        await client.query("DELETE FROM audit_logs WHERE entity_id = $1::uuid", [qRow.id]);
        await client.query("DELETE FROM client_queries WHERE id = $1::uuid", [qRow.id]);
      }
      const cRows = await client.query<{ id: string }>(
        "SELECT id FROM clients WHERE company_name = $1",
        [QA_TEST_COMPANY],
      );
      for (const cRow of cRows.rows) {
        await client.query("DELETE FROM audit_logs WHERE entity_id = $1::uuid", [cRow.id]);
        await client.query("DELETE FROM clients WHERE id = $1::uuid", [cRow.id]);
      }
    } finally {
      await client.end();
    }
  }
  if (qaUser) await cleanupE2ETestUser(qaUser.userId);
  if (qaAssignerUser) await cleanupE2ETestUser(qaAssignerUser.userId);
  if (qaDevUser) await cleanupE2ETestUser(qaDevUser.userId);
  if (qaPmUser) await cleanupE2ETestUser(qaPmUser.userId);
  if (qaSmUser) await cleanupE2ETestUser(qaSmUser.userId);
  if (qaSalesMemberUser) await cleanupE2ETestUser(qaSalesMemberUser.userId);
});

test.beforeEach(async ({ page }) => {
  await signInViaUi(page, qaUser);
});

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `${label}: horizontal overflow detected (${overflow.scrollWidth} > ${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

async function assertProductionShellClean(page: Page) {
  await expect(page.getByRole("button", { name: /Role:/i })).toHaveCount(0);
}

test.describe("DoptorTech PMS — Comprehensive Frontend QA & Business Workflow Validation", () => {
  test.describe.configure({ mode: "serial" });
  test("captures all 17 desktop screenshots and validates zero runtime/console errors & zero overflow", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() === 404) {
        errors.push(`404: ${res.url()}`);
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Dashboard
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Agency Operations Dashboard" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Dashboard 1440px");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-dashboard.png"), fullPage: true });

    // 2. Client Query List + Dialog interaction
    await page.goto("/sales/queries");
    await expect(page.getByRole("heading", { name: "Client Queries" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Client Query List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-client-query-list.png") });

    await page.getByRole("button", { name: "Create Query" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByLabel("Lead Source *")).not.toHaveValue("");
    const switchNewClientBtn = page.getByRole("button", { name: "+ New Client Instead" });
    if (await switchNewClientBtn.isVisible()) {
      await switchNewClientBtn.click();
    }
    const newCompanyInput = page.getByLabel("New Company Name *");
    if (await newCompanyInput.isVisible()) {
      await newCompanyInput.fill(QA_TEST_COMPANY);
    }
    await page.getByPlaceholder("e.g., Custom B2B Logistics Portal").fill("QA Verification Query");
    await page
      .getByPlaceholder("Summarize technical and business scope...")
      .fill("Automated QA validation scope entry.");
    await page.getByRole("dialog").getByRole("button", { name: "Create Query" }).click();
    await expect(page.getByText("QA Verification Query")).toBeVisible();

    // 3. Project List (Table + Cards toggle)
    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: "All Projects" })).toBeVisible();
    await expect(page.getByText(qaProjectFixture.projectCode!).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-project-list.png") });
    await page.getByRole("button", { name: "Card view" }).click();
    await expect(page.getByText(qaProjectFixture.projectCode!).first()).toBeVisible();
    await page.getByRole("button", { name: "Table view" }).click();

    // 4. Project Launch
    await page.goto("/projects/launches");
    await expect(page.getByRole("heading", { name: "Guided Project Launch" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Launch");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-project-launch.png") });

    // 5, 6, 7. Project Detail Overview, Team, Tasks (real PostgreSQL fixture)
    await page.goto(`/projects/${qaProjectFixture.projectId}`);
    await expect(page.getByText("1. Initial Client Sales Brief")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Overview");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-project-detail-overview.png"),
      fullPage: true,
    });

    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByText("Assignment Governance:")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Team");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-project-detail-team.png") });

    await page.getByRole("tab", { name: /Tasks/i }).click();
    await expect(page.getByText(qaProjectFixture.taskCode!).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Tasks");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-project-detail-tasks.png") });

    // 8. Task Board
    await page.goto("/tasks");
    await expect(page.getByText(qaProjectFixture.taskCode!).first()).toBeVisible();
    await page.getByRole("button", { name: "Board" }).click();
    await expect(
      page.locator('[data-slot="card-title"]', { hasText: "Submitted / Under Review" }).first(),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "Task Board");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-task-board.png") });

    // 9. Task Detail
    await page.goto(`/tasks/${qaProjectFixture.taskId}`);
    await expect(page.getByText("Acceptance Criteria", { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Task Detail");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "09-task-detail.png") });

    // 10. Team List
    await page.goto("/teams");
    await expect(page.getByRole("heading", { name: "Agency Teams" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Team List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10-team-list.png") });

    // 11. Member List
    await page.goto("/members");
    await expect(page.getByRole("heading", { name: "Agency Members" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Member List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "11-member-list.png") });

    // 12. Sales Updates
    await page.goto("/communications/sales-updates");
    await expect(page.getByRole("heading", { name: "Sales Project Updates" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Sales Updates");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "12-sales-updates.png") });

    // 13. Developer Updates
    await page.goto("/communications/developer-updates");
    await expect(page.getByRole("heading", { name: "Developer Technical Updates" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Developer Updates");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "13-developer-updates.png") });

    // 14. Shift Handover + Acknowledgement
    await page.goto("/handovers");
    await expect(page.getByRole("heading", { name: "Sales Shift Handovers" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Shift Handover List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "14-shift-handover.png") });

    await page.goto(`/handovers/${qaHandoverFixture.handoverId}`);
    await page.getByRole("button", { name: "Acknowledge Incoming Handover" }).click();
    await page.getByRole("button", { name: "Confirm Acknowledgement" }).click();
    await expect(page.getByText("Acknowledged", { exact: false }).first()).toBeVisible();

    // 15. Performance Dashboard + KPI verification (no QA Pass Rate)
    await page.goto("/performance");
    await expect(page.getByRole("heading", { name: "Employee Performance & KPI" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Performance Dashboard");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "15-performance-dashboard.png") });

    await page.goto("/performance/kpis");
    await expect(page.getByText("Approved Deliverable Completion")).toBeVisible();
    await expect(page.getByText("On-time Task Completion")).toBeVisible();
    await expect(page.getByText("Revision / Rework Score")).toBeVisible();
    await expect(page.getByText("Responsibility-based Cancellation Impact")).toBeVisible();
    await expect(page.getByText(/QA Pass Rate/i)).toHaveCount(0);

    // 16. Cancellation Detail + 100% validation
    await page.goto(`/cancellations/${qaCancellationFixture.cancellationId}`);
    await expect(page.getByText("Total: 100.00% ✓ Valid")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Cancellation Detail");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "16-cancellation-detail.png") });

    const firstInput = page.getByLabel("Responsibility share 1");
    await firstInput.fill("40");
    await expect(page.getByText("Total: 90.00% (Must equal 100%)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save 100% Allocation" })).toBeDisabled();
    await firstInput.fill("50");
    await expect(page.getByText("Total: 100.00% ✓ Valid")).toBeVisible();

    // 17. Monthly Reports
    await page.goto("/reports/monthly");
    await expect(page.getByRole("heading", { name: "Monthly Executive Reports" })).toBeVisible();
    await expect(page.getByText(/Cohort Conversion \(/)).toBeVisible();
    await assertNoHorizontalOverflow(page, "Monthly Reports");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "17-monthly-reports.png"),
      fullPage: true,
    });

    expect(errors, `Runtime/console errors encountered: ${errors.join(" | ")}`).toEqual([]);
  });

  test("validates responsive viewports: Laptop 1280x800, Tablet 768x1024, Mobile 375x812", async ({
    page,
  }) => {
    const viewports = [
      { name: "laptop", width: 1280, height: 800 },
      { name: "tablet", width: 768, height: 1024 },
      { name: "mobile", width: 375, height: 812 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of [
        "/dashboard",
        "/projects",
        `/projects/${qaProjectFixture.projectId}`,
        "/tasks",
        "/handovers",
      ]) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page, `${vp.name} (${vp.width}x${vp.height}) ${route}`);
      }
      await page.goto("/dashboard");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `responsive-${vp.name}-dashboard.png`),
      });
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Open navigation drawer" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("link", { name: "Shift Handovers" })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "responsive-mobile-drawer.png") });
  });

  test("validates all 6 authenticated canonical role profiles and business role restrictions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Admin / CEO (from beforeEach): Full system visibility including Audit Logs & Notifications dropdown
    await assertProductionShellClean(page);
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Notifications" }).click();
    await expect(page.getByText(/Notifications \(\d+ unread\)/)).toBeVisible();
    await page.keyboard.press("Escape");

    // 2. Project Assigner: Can launch confirmed deal, CANNOT assign Developers
    await signInViaUi(page, qaAssignerUser);
    await page.goto("/projects/launches");
    await expect(
      page.getByRole("button", { name: /Confirm & Launch Project/i }),
    ).toBeEnabled();
    await page.goto(`/projects/${qaProjectFixture.projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeDisabled();

    // 3. Project Manager: Can manage Developers (Primary/Secondary/Additional), CANNOT launch project
    await signInViaUi(page, qaPmUser);
    await page.goto(`/projects/${qaProjectFixture.projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeEnabled();
    await page.getByRole("button", { name: "Manage Developers (PM Authority)" }).click();
    await expect(page.getByRole("heading", { name: "Assign Project Team Member" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    // 4. Sales Manager: Can assign Sales Member & inspect Sales Brief tab
    await signInViaUi(page, qaSmUser);
    await page.goto(`/projects/${qaProjectFixture.projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByRole("button", { name: "Assign Sales Member" })).toBeVisible();
    await page.getByRole("tab", { name: /Sales Brief/i }).click();
    await expect(page.getByText("Initial Client Sales Brief", { exact: true })).toBeVisible();

    // 5. Sales Member: Can view all projects, cannot access System Audit Logs in sidebar
    await signInViaUi(page, qaSalesMemberUser);
    await expect(nav.getByRole("link", { name: "All Projects", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Shift Handovers", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toHaveCount(0);

    // 6. Developer: Can submit deliverables, CANNOT assign Developers
    await signInViaUi(page, qaDevUser);
    await page.goto(`/projects/${qaProjectFixture.projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeDisabled();
    await page.goto("/deliverables");
    await expect(page.getByRole("button", { name: "Submit Deliverable" })).toBeEnabled();
  });
});
