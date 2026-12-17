import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";

test.describe("Stage 2.4A CRM & Sales Pipeline End-to-End", () => {
  let salesManager: ProvisionedE2EUser;
  let salesMember: ProvisionedE2EUser;
  let developer: ProvisionedE2EUser;
  const companyName = `E2E Orbit Cloud ${randomUUID().slice(0, 6)}`;
  const querySubject = `E2E Cloud Migration ${randomUUID().slice(0, 6)}`;

  test.beforeAll(async () => {
    salesManager = await createE2ETestUser("crm-sm", "SALES_MANAGER");
    salesMember = await createE2ETestUser("crm-rep", "SALES_MEMBER");
    developer = await createE2ETestUser("crm-dev", "DEVELOPER");
  });

  test.afterAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (connectionString) {
      const db = new Client({ connectionString });
      await db.connect();
      try {
        const queries = await db.query<{ id: string }>(
          "SELECT id FROM client_queries WHERE subject = $1",
          [querySubject],
        );
        const queryIds = queries.rows.map((r) => r.id);
        if (queryIds.length > 0) {
          const deals = await db.query<{ id: string }>(
            "SELECT id FROM deals WHERE query_id = ANY($1::uuid[])",
            [queryIds],
          );
          const dealIds = deals.rows.map((d) => d.id);
          await db.query("DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])", [
            [...queryIds, ...dealIds],
          ]);
          if (dealIds.length > 0) {
            await db.query("DELETE FROM deal_services WHERE deal_id = ANY($1::uuid[])", [dealIds]);
            await db.query("DELETE FROM deals WHERE id = ANY($1::uuid[])", [dealIds]);
          }
          await db.query("DELETE FROM client_interactions WHERE query_id = ANY($1::uuid[])", [
            queryIds,
          ]);
          await db.query("DELETE FROM proposals WHERE query_id = ANY($1::uuid[])", [queryIds]);
          await db.query("DELETE FROM client_queries WHERE id = ANY($1::uuid[])", [queryIds]);
        }
        const clients = await db.query<{ id: string }>(
          "SELECT id FROM clients WHERE company_name = $1",
          [companyName],
        );
        for (const c of clients.rows) {
          await db.query("DELETE FROM audit_logs WHERE entity_id = $1::uuid", [c.id]);
          await db.query("DELETE FROM client_contacts WHERE client_id = $1::uuid", [c.id]);
          await db.query("DELETE FROM clients WHERE id = $1::uuid", [c.id]);
        }
      } finally {
        await db.end();
      }
    }
    if (salesManager) await cleanupE2ETestUser(salesManager.userId);
    if (salesMember) await cleanupE2ETestUser(salesMember.userId);
    if (developer) await cleanupE2ETestUser(developer.userId);
  });

  test("executes complete Client -> Query -> Assignment -> Proposal -> Negotiation -> Confirmed Deal flow and enforces RBAC boundaries", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const notFoundUrls: string[] = [];
    page.on("response", (res) => {
      if (res.status() === 404) notFoundUrls.push(res.url());
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaUi(page, salesManager);

    // 1. Create Client via /clients
    await page.goto("/clients");
    await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
    await page.getByRole("button", { name: "Add Client" }).click();
    await page.getByLabel("Company Name *").fill(companyName);
    await page.getByLabel("Country *").fill("United Kingdom");
    await page.getByLabel("Contact Name").fill("Oliver Vance");
    await page
      .getByLabel("Contact Email")
      .fill(`oliver-${randomUUID().slice(0, 6)}@orbitcloud.example`);
    await page.getByRole("button", { name: "Create Client" }).click();
    await expect(page.getByRole("link", { name: companyName })).toBeVisible({ timeout: 10_000 });

    // Open client detail & add secondary contact
    await page.getByRole("link", { name: companyName }).click();
    await page.waitForURL(/\/clients\/.+/, { timeout: 10_000 });
    await page.getByRole("button", { name: "Add Contact" }).click();
    await page.getByLabel("Full Name *").fill("Emma Patel");
    await page
      .getByLabel("Email Address *")
      .fill(`emma-${randomUUID().slice(0, 6)}@orbitcloud.example`);
    await page.getByRole("button", { name: "Save Contact" }).click();
    await page.getByRole("tab", { name: /Contacts \(2\)/ }).click({ timeout: 10_000 });
    await expect(page.getByText("Emma Patel")).toBeVisible({ timeout: 10_000 });

    // 2. Create Query via /sales/queries
    await page.goto("/sales/queries");
    await page.getByRole("button", { name: "Create Query" }).click();
    await expect(page.getByLabel("Lead Source *")).not.toHaveValue("");
    const existingClientSelect = page.getByLabel("Existing Client");
    await expect(existingClientSelect).toBeVisible();
    await existingClientSelect.selectOption({ label: `${companyName} (United Kingdom)` });
    await page.getByPlaceholder("e.g., Custom B2B Logistics Portal").fill(querySubject);
    await page
      .getByPlaceholder("Summarize technical and business scope...")
      .fill("Full PostgreSQL modernization and Next.js analytics portal.");
    await page.getByRole("dialog").getByRole("button", { name: "Create Query" }).click();
    await expect(page.getByText(querySubject)).toBeVisible({ timeout: 10_000 });

    // Navigate into Query Detail
    await page.getByText(querySubject).click();
    await page.waitForURL(/\/sales\/queries\/.+/);

    // 3. Assign Query to Sales Member
    await page.getByRole("button", { name: "Assign Sales Member" }).click();
    await page
      .locator("dialog, [role='dialog']")
      .getByRole("combobox")
      .selectOption({ label: `${salesMember.name} (E2E QA Engineer)` });
    await page.getByRole("dialog").getByRole("button", { name: "Assign Sales Member" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByText(salesMember.name, { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    // 4. Transition status to QUALIFIED
    await page.getByRole("button", { name: "Update Status" }).click();
    await page.getByRole("dialog").getByRole("combobox").selectOption("QUALIFIED");
    await page.getByRole("button", { name: "Confirm Transition" }).click();
    await expect(page.getByText("Qualified", { exact: true }).first()).toBeVisible();

    // 5. Create Proposal v1 & send immediately
    await page.getByRole("tab", { name: /Proposals/ }).click();
    await page.getByRole("button", { name: /Create Proposal v1/ }).click();
    await page.getByRole("button", { name: "Create Proposal" }).click();
    await expect(page.getByText("v1", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // 5b. Navigate to /sales/proposals directly and create Proposal v2
    await page.goto("/sales/proposals");
    await expect(page.getByRole("heading", { name: "Proposals" })).toBeVisible();
    await page.getByRole("button", { name: "Create Proposal" }).click();
    const proposalQuerySelect = page.getByLabel("Client Query *");
    await expect(proposalQuerySelect).toBeVisible();
    const matchingProposalOption = await proposalQuerySelect
      .locator("option")
      .filter({ hasText: companyName })
      .first()
      .getAttribute("value");
    if (matchingProposalOption) {
      await proposalQuerySelect.selectOption(matchingProposalOption);
    }
    await page.getByRole("button", { name: "Create Proposal" }).last().click();
    await expect(page.getByText("v2", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // 5c. Navigate to /sales/activities directly and log an interaction with contact selection
    await page.goto("/sales/activities");
    await expect(page.getByRole("heading", { name: "Sales Activities" })).toBeVisible();
    await page.getByRole("button", { name: "Log Interaction" }).click();
    const activityQuerySelect = page.getByLabel("Client Query *");
    await expect(activityQuerySelect).toBeVisible();
    const matchingActivityOption = await activityQuerySelect
      .locator("option")
      .filter({ hasText: companyName })
      .first()
      .getAttribute("value");
    if (matchingActivityOption) {
      await activityQuerySelect.selectOption(matchingActivityOption);
    }
    await page.getByLabel("Subject *").fill("Architecture & timeline alignment call");
    await page.getByLabel("Summary *").fill("Reviewed two-phase rollout milestones with Oliver.");
    await page.getByRole("dialog").getByRole("button", { name: "Log Interaction" }).click();
    await expect(page.getByText("Architecture & timeline alignment call")).toBeVisible({
      timeout: 10_000,
    });

    // Return to Query detail for Negotiation + Deal conversion
    await page.goto("/sales/queries");
    await page.getByText(querySubject).click();
    await page.waitForURL(/\/sales\/queries\/.+/);

    // 6. Record Negotiation round
    await page.getByRole("tab", { name: /Negotiations/ }).click();
    await page.getByRole("button", { name: "Record Negotiation" }).click();
    await page
      .getByPlaceholder("Client requested milestone split and revised total...")
      .fill("Client approved two-phase milestone schedule.");
    await page.getByRole("dialog").getByRole("button", { name: "Record Negotiation" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    await expect(
      page.getByRole("tabpanel").getByText("Client approved two-phase milestone schedule."),
    ).toBeVisible({ timeout: 10_000 });

    // 7. Convert to Confirmed Deal & verify /sales/deals list + detail outcome notes
    await page.getByRole("button", { name: "Convert to Deal" }).click();
    await page.getByRole("button", { name: "Save Deal Outcome" }).click();
    await page.waitForURL(/\/sales\/deals\/.+/, { timeout: 10_000 });
    await expect(page.getByText("Conversion Lifecycle")).toBeVisible();
    await expect(page.getByRole("heading", { name: new RegExp(companyName) })).toBeVisible();
    await page.getByRole("button", { name: "Update Outcome / Notes" }).click();
    await page.getByLabel("Commercial Notes").fill("Signed commercial SOW received.");
    await page.getByRole("button", { name: "Save Deal Update" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole("main").getByText("Signed commercial SOW received.")).toBeVisible({
      timeout: 10_000,
    });

    await page.goto("/sales/deals");
    await expect(page.getByRole("heading", { name: "Deals Pipeline" })).toBeVisible();
    await expect(page.getByText(companyName).first()).toBeVisible({ timeout: 10_000 });

    // Mobile responsive check across CRM/Sales pages
    await page.setViewportSize({ width: 375, height: 812 });
    for (const mobileRoute of [
      "/sales/queries",
      "/clients",
      "/sales/activities",
      "/sales/proposals",
      "/sales/deals",
    ]) {
      await page.goto(mobileRoute);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(overflow, `Mobile horizontal overflow on ${mobileRoute}`).toBe(false);
    }

    // 8. Sign out & verify DEVELOPER receives Access Denied (403) even with tampered localStorage preview role
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: new RegExp(salesManager.name, "i") }).click();
    await page.getByRole("menuitem", { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/);

    await signInViaUi(page, developer);
    await expect(page.getByRole("button", { name: /Role:/i })).toHaveCount(0);
    await page.evaluate(() => {
      window.localStorage.setItem("doptortech_pms_preview_role", "ADMIN_CEO");
    });
    await page.reload();

    await page.goto("/sales/queries");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();
    await page.goto("/clients");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();

    expect(notFoundUrls).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
