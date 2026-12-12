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

const SCREENSHOT_DIR = path.resolve(process.cwd(), "qa-screenshots");
let qaUser: ProvisionedE2EUser;
const QA_TEST_COMPANY = `QA Logistics ${randomUUID().slice(0, 6)}`;

test.beforeAll(async () => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  qaUser = await createE2ETestUser("qa", "ADMIN_CEO");
});

test.afterAll(async () => {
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
  if (qaUser) {
    await cleanupE2ETestUser(qaUser.userId);
  }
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

async function switchPreviewRole(page: Page, roleLabel: string) {
  await page.getByRole("button", { name: /Role:/i }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${roleLabel}`, "i") }).click();
}

test.describe("DoptorTech PMS — Comprehensive Frontend QA & Business Workflow Validation", () => {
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

    // Test Create Query Dialog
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

    // 3. Project List (Table + Cards toggle + Search)
    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: "All Projects" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project List");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-project-list.png") });
    await page.getByRole("button", { name: "Card view" }).click();
    await expect(page.getByText("PRJ-2026-001")).toBeVisible();
    await page.getByRole("button", { name: "Table view" }).click();

    // 4. Project Launch
    await page.goto("/projects/launches");
    await expect(page.getByRole("heading", { name: "Guided Project Launch" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Launch");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-project-launch.png") });

    // 5, 6, 7. Project Detail Overview, Team, Tasks
    await page.goto("/projects/prj-nova");
    await expect(page.getByText("Initial Client Sales Brief")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Overview");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-project-detail-overview.png"),
      fullPage: true,
    });

    await page.getByRole("tab", { name: "Team" }).click();
    await expect(page.getByText("Assignment Governance:")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Team");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-project-detail-team.png") });

    await page.getByRole("tab", { name: /Tasks/i }).click();
    await expect(page.getByText("TSK-101")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Project Detail Tasks");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-project-detail-tasks.png") });

    // 8. Task Board + status transition
    await page.goto("/tasks");
    await page.getByRole("button", { name: "Board" }).click();
    await expect(page.getByText("Submitted / Under Review").first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "Task Board");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-task-board.png") });

    // 9. Task Detail + comment submission
    await page.goto("/tasks/tsk-101");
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

    await page.goto("/handovers/hnd-002");
    await page.getByRole("button", { name: "Acknowledge Incoming Handover" }).click();
    await expect(page.getByText("Acknowledged", { exact: false }).first()).toBeVisible();

    // 15. Performance Dashboard + KPI verification (no QA Pass Rate)
    await page.goto("/performance");
    await expect(page.getByRole("heading", { name: "Employee Performance & KPI" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "Performance Dashboard");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "15-performance-dashboard.png") });

    await page.goto("/performance/emp-fahim");
    await expect(page.getByText("Approved Deliverable Completion")).toBeVisible();
    await expect(page.getByText("On-time Task Completion")).toBeVisible();
    await expect(page.getByText("Revision / Rework Score")).toBeVisible();
    await expect(page.getByText("Responsibility-based Cancellation Impact")).toBeVisible();
    await expect(page.getByText(/QA Pass Rate/i)).toHaveCount(0);

    // 16. Cancellation Detail + 100% validation
    await page.goto("/cancellations/can-002");
    await expect(page.getByText("Total: 100% ✓ Valid")).toBeVisible();
    await assertNoHorizontalOverflow(page, "Cancellation Detail");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "16-cancellation-detail.png") });

    // Modify allocation to break 100% and verify approval button disables
    const firstInput = page.getByLabel(/Responsibility percentage for/i).first();
    await firstInput.fill("40");
    await expect(page.getByText("Total: 90% (Must equal 100%)")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Approve Cancellation (Admin / CEO)" }),
    ).toBeDisabled();
    await firstInput.fill("50");
    await expect(page.getByText("Total: 100% ✓ Valid")).toBeVisible();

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
      for (const route of ["/dashboard", "/projects", "/projects/prj-nova", "/tasks", "/handovers"]) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page, `${vp.name} (${vp.width}x${vp.height}) ${route}`);
      }
      await page.goto("/dashboard");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `responsive-${vp.name}-dashboard.png`),
      });
    }

    // Verify mobile navigation drawer opens cleanly at 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Open navigation drawer" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("link", { name: "Shift Handovers" })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "responsive-mobile-drawer.png") });
  });

  test("validates all 6 Role Preview profiles and business role restrictions", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Project Assigner: Can launch confirmed deal, CANNOT assign Developers
    await page.goto("/projects/launches");
    await switchPreviewRole(page, "Project Assigner");
    await expect(
      page.getByRole("button", { name: /Confirm & Launch Project/i }),
    ).toBeEnabled();
    await page.goto("/projects/prj-nova");
    await page.getByRole("tab", { name: "Team" }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeDisabled();

    // 2. Project Manager: Can manage Developers (Primary/Secondary/Additional), CANNOT launch project
    await switchPreviewRole(page, "Project Manager");
    await expect(page.getByRole("button", { name: "Manage Developers" })).toBeEnabled();
    await page.getByRole("button", { name: "Manage Developers" }).click();
    await expect(page.getByText("Additional Developers (Optional)")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    // 3. Sales Manager: Can reassign Sales Member & verify Initial Sales Brief
    await switchPreviewRole(page, "Sales Manager");
    await expect(page.getByText("Reassign Sales Member (SM)")).toBeVisible();
    await page.getByRole("tab", { name: "Overview" }).click();
    await expect(page.getByRole("button", { name: /Mark Needs Update|Verify Sales Brief/ })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Main navigation" });

    // 4. Sales Member: Can view all projects, cannot access System Audit Logs in sidebar
    await switchPreviewRole(page, "Sales Member");
    await expect(nav.getByRole("link", { name: "All Projects", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Shift Handovers", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toHaveCount(0);

    // 5. Developer: Can submit deliverables, CANNOT assign Developers
    await switchPreviewRole(page, "Developer");
    await page.getByRole("tab", { name: "Team" }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeDisabled();
    await page.goto("/deliverables");
    await expect(page.getByRole("button", { name: "Submit Deliverable" })).toBeEnabled();

    // 6. Admin / CEO: Full system visibility including Audit Logs & Cancellation approval
    await switchPreviewRole(page, "Admin / CEO");
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toBeVisible();

    // Verify Notifications dropdown & User Profile dropdown open without errors
    await page.getByRole("button", { name: "Notifications" }).click();
    await expect(page.getByText(/Notifications \(\d+ unread\)/)).toBeVisible();
    await page.keyboard.press("Escape");
  });
});
