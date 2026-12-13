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
  seedE2EConfirmedDeal,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const E2E_STAGE_B_PREFIX = "E2E StageB Workflow";

async function switchSignedInUser(page: Page, user: ProvisionedE2EUser) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await signInViaUi(page, user);
}

test.describe("Stage B End-to-End Project Launch, Assignment & Execution Workflow", () => {
  test.describe.configure({ mode: "serial" });
  let assigner: ProvisionedE2EUser;
  let pm: ProvisionedE2EUser;
  let sm: ProvisionedE2EUser;
  let salesMember: ProvisionedE2EUser;
  let dev1: ProvisionedE2EUser;
  let dev2: ProvisionedE2EUser;
  let dealFixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_STAGE_B_PREFIX);
    assigner = await createE2ETestUser("sb-assigner", "PROJECT_ASSIGNER");
    pm = await createE2ETestUser("sb-pm", "PROJECT_MANAGER");
    sm = await createE2ETestUser("sb-sm", "SALES_MANAGER");
    salesMember = await createE2ETestUser("sb-sales", "SALES_MEMBER");
    dev1 = await createE2ETestUser("sb-dev1", "DEVELOPER");
    dev2 = await createE2ETestUser("sb-dev2", "DEVELOPER");

    dealFixture = await seedE2EConfirmedDeal({
      companyPrefix: E2E_STAGE_B_PREFIX,
      ownerUserId: sm.userId,
    });
  });

  test.afterAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_STAGE_B_PREFIX);
    for (const u of [assigner, pm, sm, salesMember, dev1, dev2]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("executes complete Stage B flow in browser with dynamic developer split, sales brief gate, deliverables, client approval & delivery confirmation", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const pmEmpId = await getEmployeeIdByUserId(pm.userId);
    const smEmpId = await getEmployeeIdByUserId(sm.userId);
    const salesEmpId = await getEmployeeIdByUserId(salesMember.userId);
    const dev1EmpId = await getEmployeeIdByUserId(dev1.userId);
    const dev2EmpId = await getEmployeeIdByUserId(dev2.userId);

    // 1. PROJECT_ASSIGNER launches Confirmed Deal and assigns PM & SM
    await signInViaUi(page, assigner);
    await page.goto("/projects/launches");
    await expect(page.getByRole("heading", { name: "Guided Project Launch" })).toBeVisible();

    await page.locator("#launch-deal").selectOption(dealFixture.dealId);
    await page.locator("#launch-title").fill("E2E StageB Verified Portal");
    await page.locator("#launch-pm").selectOption(pmEmpId);
    await page.locator("#launch-sm").selectOption(smEmpId);
    await page.getByRole("button", { name: /Confirm & Launch Project/i }).click();
    await page.waitForURL(/\/projects\/[0-9a-f-]+$/i);

    const projectId = new URL(page.url()).pathname.split("/").pop()!;

    // Verify Project Assigner cannot assign Developers
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(page.getByRole("button", { name: "Manage Developers (PM Authority)" })).toBeDisabled();

    // 2. SALES_MANAGER assigns dedicated Sales Member
    await switchSignedInUser(page, sm);
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await page.getByRole("button", { name: "Assign Sales Member" }).click();
    const smAssignDlg = page.getByRole("dialog");
    await smAssignDlg.locator("select").nth(1).selectOption(salesEmpId);
    await smAssignDlg.getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(page.getByText(salesMember.name).first()).toBeVisible();

    // 3. SALES_MEMBER views project and prepares Initial Client Sales Brief v1
    await switchSignedInUser(page, salesMember);
    await page.goto("/projects");
    await expect(page.getByText("E2E StageB Verified Portal").first()).toBeVisible();
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("tab", { name: /Sales Brief/i }).click();
    await page.getByRole("button", { name: /Prepare Brief v1/i }).click();
    const briefDialog = page.getByRole("dialog");
    await briefDialog.locator("textarea").nth(0).fill("Build portal with RBAC and milestones.");
    await briefDialog.locator("textarea").nth(1).fill("Core modules + QA handoff.");
    await briefDialog.locator("input").nth(0).fill("USD 18,500");
    await briefDialog
      .getByPlaceholder("Weekly sprint demo on Fridays, staging URL sign-off...")
      .fill("Weekly demo sign-off.");
    await briefDialog.getByRole("button", { name: "Submit Brief Version" }).click();
    await expect(page.getByText("Pending Sales Manager Verification")).toBeVisible();

    // 4. SALES_MANAGER verifies Sales Brief v1
    await switchSignedInUser(page, sm);
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("tab", { name: /Sales Brief/i }).click();
    await page.getByRole("button", { name: /Verify Sales Brief v1/i }).click();
    await expect(page.getByText(/Verified by/i).first()).toBeVisible();

    // 5. PROJECT_MANAGER assigns Developers, creates Milestone, creates weighted Task with 70%/30% dynamic split
    await switchSignedInUser(page, pm);
    await page.goto(`/projects/${projectId}`);

    await page.getByRole("tab", { name: /Team/i }).click();
    await page.getByRole("button", { name: "Manage Developers (PM Authority)" }).click();
    await page.getByRole("dialog").locator("select").nth(0).selectOption("PRIMARY_DEVELOPER");
    await page.getByRole("dialog").locator("select").nth(1).selectOption(dev1EmpId);
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(page.getByText(dev1.name).first()).toBeVisible();

    await page.getByRole("button", { name: "Manage Developers (PM Authority)" }).click();
    await page.getByRole("dialog").locator("select").nth(0).selectOption("SECONDARY_DEVELOPER");
    await page.getByRole("dialog").locator("select").nth(1).selectOption(dev2EmpId);
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(page.getByText(dev2.name).first()).toBeVisible();

    // Create Milestone
    await page.getByRole("tab", { name: /Milestones/i }).click();
    await page.getByRole("button", { name: "Add Milestone" }).click();
    const msDialog = page.getByRole("dialog");
    await msDialog.locator("input").first().fill("Stage B Core Delivery");
    await msDialog.getByRole("button", { name: "Save Milestone" }).click();
    await expect(page.getByText("Stage B Core Delivery").first()).toBeVisible();

    // Create Task & dynamically assign 70% dev1 / 30% dev2 split
    await page.getByRole("tab", { name: /Tasks/i }).click();
    await page.getByRole("button", { name: "Create Task" }).click();
    const taskDlg = page.getByRole("dialog");
    await taskDlg.locator("#new-task-title").fill("Implement Dynamic Share Engine");
    await taskDlg.locator("#new-task-desc").fill("Build and test developer contribution split.");
    await taskDlg.getByRole("button", { name: /Add Developer/i }).click();
    await taskDlg.getByLabel("Select developer 1").selectOption(dev1EmpId);
    await taskDlg.getByRole("button", { name: /Add Developer/i }).click();
    await taskDlg.getByLabel("Select developer 2").selectOption(dev2EmpId);
    const shareInputs = taskDlg.getByLabel(/Contribution percentage for/i);
    await shareInputs.nth(0).fill("70");
    await shareInputs.nth(1).fill("30");
    await expect(taskDlg.getByText(/Total: 100(\.00)?% ✓ Valid/)).toBeVisible();
    await taskDlg.getByRole("button", { name: "Create Task" }).click();
    await expect(page.getByText("Implement Dynamic Share Engine").first()).toBeVisible();

    // Open Task Detail and dynamically rebalance split to 60% / 40%
    await page.getByRole("main").locator('a[href^="/tasks/"]').first().click();
    await page.waitForURL(/\/tasks\/[0-9a-f-]+$/i);
    const taskId = new URL(page.url()).pathname.split("/").pop()!;

    await page.getByRole("button", { name: "Allocate Developers (%)" }).click();
    const editSplitDlg = page.getByRole("dialog");
    const editShares = editSplitDlg.getByLabel(/Contribution percentage for/i);
    await editShares.nth(0).fill("60");
    await editShares.nth(1).fill("40");
    await editSplitDlg.getByRole("button", { name: "Save Contribution Split" }).click();
    await expect(page.getByText(/60(\.00)?%/).first()).toBeVisible();
    await expect(page.getByText(/40(\.00)?%/).first()).toBeVisible();

    // 6. DEVELOPER starts task & submits Deliverable (cannot assign/rebalance devs)
    await switchSignedInUser(page, dev1);
    await page.goto(`/tasks/${taskId}`);
    await expect(page.getByRole("button", { name: "Allocate Developers (%)" })).toHaveCount(0);
    await page.getByRole("button", { name: "Update Status" }).click();
    await page.getByRole("dialog").locator("select").first().selectOption("IN_PROGRESS");
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Transition" }).click();
    await expect(page.getByText("50%").first()).toBeVisible();

    await page.goto("/deliverables");
    await page.getByRole("button", { name: "Submit Deliverable" }).click();
    const dlvDlg = page.getByRole("dialog");
    await dlvDlg.locator("input").nth(0).fill("Contribution Engine PR");
    await dlvDlg.locator("textarea").first().fill("Dynamic contribution split verified.");
    await dlvDlg.getByRole("button", { name: "Submit Deliverable" }).click();
    await expect(page.getByText("Contribution Engine PR").first()).toBeVisible();

    // 7. PROJECT_MANAGER approves Deliverable and marks Task Approved/Completed -> Progress hits 100%, NOT auto-Delivered
    await switchSignedInUser(page, pm);
    await page.goto("/deliverables");
    await page.getByRole("main").locator('a[href^="/deliverables/"]').first().click();
    await page.waitForURL(/\/deliverables\/[0-9a-f-]+$/i);
    await page.getByRole("button", { name: /Review Deliverable/i }).click();
    const revDlg = page.getByRole("dialog");
    await revDlg.locator("textarea").first().fill("Clean code and triggers verified.");
    await revDlg.getByRole("button", { name: "Submit Review" }).click();
    await expect(page.getByText("Approved").first()).toBeVisible();

    await page.goto(`/tasks/${taskId}`);
    await page.getByRole("button", { name: "Update Status" }).click();
    await page.getByRole("dialog").locator("select").first().selectOption("APPROVED_COMPLETED");
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Transition" }).click();
    await expect(page.getByText("100%").first()).toBeVisible();

    await page.goto(`/projects/${projectId}`);
    await expect(page.getByText("100%").first()).toBeVisible();
    await expect(page.getByText("Delivered", { exact: true })).toHaveCount(0);

    // 8. SALES_MEMBER records Client Approval -> PM confirms Final Delivery separately
    await switchSignedInUser(page, salesMember);
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("button", { name: "Record Client Approval" }).click();
    const apprDlg = page.getByRole("dialog");
    await apprDlg.locator("input").first().fill("CLIENT-OK-2026");
    await apprDlg.getByRole("button", { name: "Record Client Decision" }).click();
    await expect(page.getByText("Client Review").first()).toBeVisible();

    await switchSignedInUser(page, pm);
    await page.goto(`/projects/${projectId}`);
    await page.getByRole("button", { name: "Confirm Final Delivery" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm Final Delivery" }).click();
    await expect(page.getByText("Delivered", { exact: true }).first()).toBeVisible();
  });
});
