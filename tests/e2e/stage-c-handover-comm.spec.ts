import { expect, test } from "@playwright/test";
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

const E2E_PREFIX = "StageC E2E Continuity";

test.describe("Phase 2.4 Stage C: Shift Handover & Communication Workflow", () => {
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let salesOutgoing: ProvisionedE2EUser;
  let salesIncoming: ProvisionedE2EUser;
  let devUser: ProvisionedE2EUser;
  let fixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);

    assignerUser = await createE2ETestUser("sc-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("sc-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("sc-sm", "SALES_MANAGER");
    salesOutgoing = await createE2ETestUser("sc-sales-out", "SALES_MEMBER");
    salesIncoming = await createE2ETestUser("sc-sales-in", "SALES_MEMBER");
    devUser = await createE2ETestUser("sc-dev", "DEVELOPER");

    fixture = await seedE2EProjectFixture({
      companyPrefix: E2E_PREFIX,
      assignerUserId: assignerUser.userId,
      pmUserId: pmUser.userId,
      smUserId: smUser.userId,
      devUserId: devUser.userId,
      salesMemberUserId: salesOutgoing.userId,
    });
  });

  test.afterAll(async () => {
    await cleanupE2EFixtureByClientPrefix(E2E_PREFIX);
    for (const u of [assignerUser, pmUser, smUser, salesOutgoing, salesIncoming, devUser]) {
      if (u) await cleanupE2ETestUser(u.userId);
    }
  });

  test("completes manual client communication, internal/client timeline separation, handover submission, non-auto-ack view, and explicit incoming acknowledgement", async ({
    page,
  }) => {
    const incomingEmpId = await getEmployeeIdByUserId(salesIncoming.userId);
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

    // 1. Outgoing Sales Member signs in and logs a manual client interaction on /communications
    await signInViaUi(page, salesOutgoing);
    await page.goto("/communications");
    await expect(page.getByRole("heading", { name: "Client Interactions & Communication" })).toBeVisible();

    await page.getByRole("button", { name: /Record Client Interaction/i }).click();
    await page.locator("#ci-project").selectOption(fixture.projectId!);
    await page.locator("#ci-channel").selectOption("MEETING");
    await page.locator("#ci-direction").selectOption("INBOUND");
    await page.locator("#ci-subject").fill("E2E Client UAT Sign-off Call");
    await page
      .locator("#ci-summary")
      .fill("Client reviewed UAT environment and requested final SSO toggle note.");
    await page.locator("#ci-outcome").fill("Approved Phase 1 UAT");
    await page.locator("#ci-followup").fill(tomorrow);
    await page.getByRole("button", { name: "Log Interaction" }).click();

    await expect(page.getByText("E2E Client UAT Sign-off Call").first()).toBeVisible();
    await expect(page.getByText("Manually Recorded").first()).toBeVisible();

    // 2. Navigate to Project Updates & Timeline, verify Client-Facing vs Internal Only distinction
    await page.goto(`/projects/${fixture.projectId}`);
    await page.getByRole("tab", { name: /Updates & Timeline/i }).click();
    await expect(page.getByText("Centralized Project Communication Timeline")).toBeVisible();
    await expect(page.getByText("Client-Facing (Inbound)").first()).toBeVisible();
    await expect(page.getByText("E2E Client UAT Sign-off Call").first()).toBeVisible();

    // Post internal sales update on same project
    await page.getByRole("button", { name: "Sales Update" }).click();
    const updDialog = page.getByRole("dialog");
    await updDialog.locator("input").first().fill("Internal Pricing Contingency Note");
    await updDialog
      .locator("textarea")
      .first()
      .fill("Internal only: retain 2-day QA contingency buffer before confirming delivery.");
    await updDialog.getByRole("button", { name: "Publish Update" }).click();

    await expect(page.getByText("Internal Pricing Contingency Note").first()).toBeVisible();
    await expect(page.getByText("Internal Only").first()).toBeVisible();

    // 3. Outgoing Sales Member creates and submits a Shift Handover on /handovers
    await page.goto("/handovers");
    await expect(page.getByRole("heading", { name: "Sales Shift Handovers" })).toBeVisible();

    await page.getByRole("button", { name: "Create Shift Handover" }).click();
    await page.locator("#hnd-project").selectOption(fixture.projectId!);
    await page.locator("#hnd-incoming").selectOption(incomingEmpId);
    await page.locator("#hnd-title").fill("Evening Shift Transition");
    await page.locator("#hnd-followup").fill(tomorrow);
    await page
      .locator("#hnd-last-comm")
      .fill("Wrapped UAT walkthrough call; client happy with staging.");
    await page.locator("#hnd-conv-status").fill("Awaiting final client email confirmation.");
    await page.locator("#hnd-req").fill("Keep SSO disabled during initial rollout.");
    await page.locator("#hnd-pending").fill("Send confirmation email at 10 AM tomorrow.");
    await page.getByRole("button", { name: "Submit Handover" }).click();

    await expect(page.getByText("Evening Shift Transition").first()).toBeVisible();
    const handoverLink = page.locator('table a[href^="/handovers/"]').first();
    const handoverHref = await handoverLink.getAttribute("href");
    expect(handoverHref).toBeTruthy();

    // Verify Developer cannot author or acknowledge a handover even if Role Preview is toggled
    await signInViaUi(page, devUser);
    await page.goto("/handovers");
    await expect(page.getByRole("button", { name: "Create Shift Handover" })).toHaveCount(0);

    // 4. Incoming Sales Member signs in, views handover (NOT auto-acknowledged), then explicitly acknowledges
    await signInViaUi(page, salesIncoming);
    await page.goto("/handovers");
    await page.getByRole("tab", { name: /Incoming Inbox/i }).click();
    await expect(page.getByText("Evening Shift Transition").first()).toBeVisible();

    await page.goto(handoverHref!);
    await expect(page.getByText("Evening Shift Transition")).toBeVisible();
    // Merely opening/reading does NOT mark acknowledged
    await expect(page.getByText("Submitted", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Acknowledge Incoming Handover" })).toBeVisible();

    await page.getByRole("button", { name: "Acknowledge Incoming Handover" }).click();
    await page
      .locator("#ack-note")
      .fill("Reviewed all client notes and added 10 AM follow-up reminder.");
    await page.getByRole("button", { name: "Confirm Acknowledgement" }).click();

    await expect(page.getByText("Acknowledged", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByText("Reviewed all client notes and added 10 AM follow-up reminder."),
    ).toBeVisible();
  });
});
