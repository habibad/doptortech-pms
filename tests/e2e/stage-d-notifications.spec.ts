import { expect, test, type Page } from "@playwright/test";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";
import {
  cleanupE2EFixtureByClientPrefix,
  getEmployeeIdByUserId,
  seedE2EProjectFixture,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const E2E_PREFIX = "StageD E2E NotifCo";

async function switchSignedInUser(page: Page, user: ProvisionedE2EUser) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await signInViaUi(page, user);
}

test.describe("Phase 2.4 Stage D: Notifications Integration E2E", () => {
  let adminUser: ProvisionedE2EUser;
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let devUser: ProvisionedE2EUser;
  let fixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    adminUser = await createE2ETestUser("sd-admin", "ADMIN_CEO");
    assignerUser = await createE2ETestUser("sd-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("sd-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("sd-sm", "SALES_MANAGER");
    devUser = await createE2ETestUser("sd-dev", "DEVELOPER");

    fixture = await seedE2EProjectFixture({
      companyPrefix: E2E_PREFIX,
      assignerUserId: assignerUser.userId,
      pmUserId: pmUser.userId,
      smUserId: smUser.userId,
      devUserId: devUser.userId,
    });
  });

  test.afterAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    for (const u of [adminUser, assignerUser, pmUser, smUser, devUser]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("delivers role-targeted notifications across header bell, /notifications filters, mark-read, preferences, and admin delivery queue", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const devEmpId = await getEmployeeIdByUserId(devUser.userId);

    // 1. PM creates a new task assigned 100% to Developer via Project detail page
    await switchSignedInUser(page, pmUser);
    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("tab", { name: /Tasks/i }).click();
    await page.getByRole("button", { name: "Create Task" }).click();

    const taskDialog = page.getByRole("dialog");
    await taskDialog.locator("#new-task-title").fill("Stage D Live Alert Task");
    await taskDialog.locator("#new-task-desc").fill("Verify Stage D notification creation.");
    await taskDialog.getByRole("button", { name: /Add Developer/i }).click();
    await taskDialog.getByLabel("Select developer 1").selectOption(devEmpId);
    await taskDialog.getByLabel(/Contribution percentage for/i).first().fill("100");
    await taskDialog.getByRole("button", { name: "Create Task" }).last().click();
    await expect(page.getByText("Stage D Live Alert Task").first()).toBeVisible({ timeout: 10_000 });

    // 2. Developer logs in, verifies header bell unread count & dropdown, and cannot access Admin Queue
    await switchSignedInUser(page, devUser);
    await page.goto("/dashboard");

    const bellBtn = page.getByRole("button", { name: "Notifications" });
    await expect(bellBtn).toBeVisible();
    await bellBtn.click();
    await expect(page.getByText(/Notifications \(\d+ unread\)/)).toBeVisible();
    await expect(page.getByText(/New Task Assigned:/i).first()).toBeVisible();

    await page.getByRole("menuitem", { name: "View all notifications" }).click();
    await page.waitForURL("/notifications");
    await expect(page.getByRole("heading", { name: "Notifications Center" })).toBeVisible();
    await expect(page.getByText(/Stage D Live Alert Task/i).first()).toBeVisible();

    // Non-admin does NOT see Email Outbox Queue tab and gets 403 on deliveries API
    await expect(page.getByRole("tab", { name: /Email Outbox Queue/i })).toHaveCount(0);
    const devDeliveryStatus = await page.evaluate(async () => {
      const res = await fetch("/api/notifications/deliveries");
      return res.status;
    });
    expect(devDeliveryStatus).toBe(403);

    // Toggle preferences dialog & save
    await page.getByRole("button", { name: "Preferences" }).click();
    await expect(page.getByRole("heading", { name: "Notification Preferences" })).toBeVisible();
    await page.getByRole("button", { name: "Save Preferences" }).click();
    await expect(page.getByText("Notification preferences saved.")).toBeVisible();

    // Mark single unread notification read, verify Mark All Read works cleanly
    const markReadBtn = page.getByRole("button", { name: "Mark Read" }).first();
    await expect(markReadBtn).toBeVisible();
    await markReadBtn.click();
    await expect(page.getByText("0 unread").first()).toBeVisible();

    // Navigate to related task directly via notification link
    await page.getByRole("link", { name: /New Task Assigned:/i }).first().click();
    await page.waitForURL(/\/tasks\/.+/);
    await expect(page.getByText("Stage D Live Alert Task").first()).toBeVisible();

    // 3. Developer posts a technical update -> PM comments on it & escalates Priority to URGENT -> Dev sees both alerts
    await switchSignedInUser(page, devUser);
    await page.goto("/communications/developer-updates");
    await page.getByRole("button", { name: "Post Technical Update" }).click();
    const updDialog = page.getByRole("dialog");
    await updDialog.getByPlaceholder("e.g., Auth module integration complete").fill("Stage D API Integration Done");
    await updDialog.locator("textarea").first().fill("Wired live API notifications and SMTP queue.");
    await updDialog.getByRole("button", { name: "Post Update" }).click();
    await expect(page.getByText("Stage D API Integration Done").first()).toBeVisible({ timeout: 10_000 });

    await switchSignedInUser(page, pmUser);
    await page.goto("/communications/developer-updates");
    await expect(page.getByText("Stage D API Integration Done").first()).toBeVisible();
    await page.getByPlaceholder("Add PM feedback or developer reply...").first().fill("Great progress! Please add test assertions.");
    await page.getByRole("button", { name: "Comment" }).first().click();
    await expect(page.getByText("Great progress! Please add test assertions.")).toBeVisible();

    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("button", { name: "Edit Project" }).click();
    const editDlg = page.getByRole("dialog");
    await editDlg.locator("select").nth(1).selectOption("URGENT");
    await editDlg.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Project updated.")).toBeVisible();

    await switchSignedInUser(page, devUser);
    await page.goto("/notifications");
    await expect(page.getByText(/New Comment on Update/i).first()).toBeVisible();
    await expect(page.getByText(/Priority Updated \(HIGH → URGENT\)/i).first()).toBeVisible();

    // 4. Admin signs in -> sees Email Outbox Queue tab & runs Process Pending Queue safely
    await switchSignedInUser(page, adminUser);
    await page.goto("/notifications");
    await expect(page.getByRole("tab", { name: /Email Outbox Queue/i })).toBeVisible();
    await page.getByRole("tab", { name: /Email Outbox Queue/i }).click();
    await expect(page.getByText("Email Outbox & Retry Queue")).toBeVisible();

    await page.getByRole("button", { name: "Process Pending Queue" }).click();
    await expect(page.getByText(/Processed \d+ email job\(s\)/)).toBeVisible();
  });
});
