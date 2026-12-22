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

const E2E_PREFIX = "HpCtrl E2E Co";

async function switchSignedInUser(page: Page, user: ProvisionedE2EUser) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await signInViaUi(page, user);
}

test.describe("High Priority Escalation, Developer Acknowledgement, Dashboard Block & Resolution E2E", () => {
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let devUser: ProvisionedE2EUser;
  let fixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    assignerUser = await createE2ETestUser("hp-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("hp-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("hp-sm", "SALES_MANAGER");
    devUser = await createE2ETestUser("hp-dev", "DEVELOPER");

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
    for (const u of [assignerUser, pmUser, smUser, devUser]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("escalates with reason -> shows on dashboard -> dev acknowledges -> Sales Manager resolves with solver & summary -> removed from dashboard", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const devEmpId = await getEmployeeIdByUserId(devUser.userId);

    // 1. PM escalates project to High Priority with reason
    await switchSignedInUser(page, pmUser);
    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("button", { name: "Escalate to High Priority" }).click();

    const escDialog = page.getByRole("dialog");
    await escDialog
      .locator("textarea")
      .fill("Urgent production SSL cert renewal blocking client demo.");
    await escDialog.getByRole("button", { name: "Confirm High Priority" }).click();

    await expect(page.getByText("Active High Priority Escalation")).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByText("Urgent production SSL cert renewal blocking client demo.").first(),
    ).toBeVisible();

    // PM does NOT see Resolve High Priority button
    await expect(page.getByRole("button", { name: "Resolve High Priority" })).toHaveCount(0);

    // 2. Developer sees logical Developer Workspace Dashboard, Active High Priority Projects block & acknowledges
    await switchSignedInUser(page, devUser);
    await expect(page.getByRole("heading", { name: "Developer Workspace Dashboard" })).toBeVisible();
    await expect(page.getByText("My Active Projects")).toBeVisible();
    await expect(page.getByText("Projects Delivered")).toHaveCount(0);
    await expect(page.getByText("Active Client Queries")).toHaveCount(0);
    await expect(page.getByText("Recent Shift Handovers")).toHaveCount(0);
    const devHpCard = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "Active High Priority Projects" })
      .first();
    await expect(devHpCard).toBeVisible();
    await expect(devHpCard.getByText(fixture.projectCode!).first()).toBeVisible();
    await expect(devHpCard.getByText("Needs Your Ack")).toBeVisible();

    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("button", { name: "Acknowledge High Priority" }).first().click();
    const ackDialog = page.getByRole("dialog");
    await ackDialog.locator("textarea").fill("Renewing certificate now.");
    await ackDialog.getByRole("button", { name: "Acknowledge" }).click();

    await expect(page.getByText(/Acknowledged/).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Acknowledge High Priority" })).toHaveCount(0);

    // 3. Sales Manager resolves High Priority by assigning solver developer & writing summary
    await switchSignedInUser(page, smUser);
    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("button", { name: "Resolve High Priority" }).first().click();

    const resolveDialog = page.getByRole("dialog");
    await resolveDialog.locator("select").first().selectOption(devEmpId);
    await resolveDialog
      .locator("textarea")
      .fill("Installed renewed Let's Encrypt certificate and verified HTTPS endpoint.");
    await resolveDialog.getByRole("button", { name: "Mark Resolved" }).click();

    await expect(page.getByText("Active High Priority Escalation")).toHaveCount(0);
    await expect(
      page
        .getByText("Installed renewed Let's Encrypt certificate and verified HTTPS endpoint.")
        .first(),
    ).toBeVisible({ timeout: 10_000 });

    // 4. Dashboard High Priority block no longer lists the resolved project
    await page.goto("/dashboard");
    const hpCard = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "Active High Priority Projects" })
      .first();
    await expect(hpCard).toBeVisible();
    await expect(hpCard.getByText(fixture.projectCode!)).toHaveCount(0);
    await expect(
      hpCard.getByText("Urgent production SSL cert renewal blocking client demo."),
    ).toHaveCount(0);
  });
});
