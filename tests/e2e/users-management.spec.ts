import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  cleanupE2ETestUser,
  cleanupE2ETestUserByEmail,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";

test.describe("Stage C Employee Onboarding, Role Management & Audit Logs E2E", () => {
  let adminUser: ProvisionedE2EUser;
  const onboardedEmail = `e2e-onboarded-${randomUUID().slice(0, 8)}@e2e.doptortech.local`;
  const onboardedPassword = "E2EOnboardedPass99!";

  test.beforeAll(async () => {
    adminUser = await createE2ETestUser("stage-c-admin", "ADMIN_CEO");
  });

  test.afterAll(async () => {
    await cleanupE2ETestUserByEmail(onboardedEmail);
    if (adminUser) await cleanupE2ETestUser(adminUser.userId);
  });

  test("admin can onboard employee, verify employee login, update roles, deactivate account, and inspect audit logs without console errors", async ({
    page,
  }) => {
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
    await signInViaUi(page, adminUser);

    await page.goto("/settings/users");
    await expect(page.getByRole("heading", { name: "Employee & User Management" })).toBeVisible();
    await expect(page.getByText(adminUser.email)).toBeVisible();

    // Open Add Employee modal and onboard new employee with INITIAL_PASSWORD
    await page.getByRole("button", { name: "Add Employee" }).click();
    await page.getByLabel("Full Name *").fill("E2E Onboarded Specialist");
    await page.getByLabel("Work Email *").fill(onboardedEmail);
    await page.getByLabel("Designation *").fill("QA Automation Developer");
    await page.getByLabel("Initial Strong Password *").fill(onboardedPassword);
    await page.getByRole("button", { name: "Create Employee Account" }).click();

    await expect(page.getByText(/Account created for E2E Onboarded Specialist/i)).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // Search directory for newly onboarded employee
    await page
      .getByPlaceholder("Search name, email, designation, department...")
      .fill(onboardedEmail);
    await expect(page.getByText("E2E Onboarded Specialist", { exact: true })).toBeVisible();

    // Mobile viewport check on /settings/users (zero horizontal overflow)
    await page.setViewportSize({ width: 375, height: 812 });
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow).toBe(false);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Admin signs out & newly onboarded employee signs in using provisioned credentials
    await page.getByRole("button", { name: new RegExp(adminUser.name, "i") }).click();
    await page.getByRole("menuitem", { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/);

    await signInViaUi(page, {
      userId: "",
      email: onboardedEmail,
      password: onboardedPassword,
      name: "E2E Onboarded Specialist",
    });
    await expect(page).toHaveURL(/\/dashboard/);

    // Switch back to Admin to update roles and deactivate employee
    await page.getByRole("button", { name: /E2E Onboarded Specialist/i }).click();
    await page.getByRole("menuitem", { name: /Sign Out/i }).click();
    await page.waitForURL(/\/login/);
    await signInViaUi(page, adminUser);

    await page.goto("/settings/users");
    await page
      .getByPlaceholder("Search name, email, designation, department...")
      .fill(onboardedEmail);
    const targetRow = page.locator("tr", { hasText: onboardedEmail });
    await expect(targetRow).toBeVisible();

    // Open Manage Roles modal & grant Project Manager role
    await targetRow.getByRole("button", { name: "Roles" }).click();
    await page.getByRole("checkbox", { name: /^Project Manager\b/i }).click();
    await page.getByRole("button", { name: "Save Role Assignments" }).click();
    await expect(targetRow.getByText("Project Manager")).toBeVisible();

    // Deactivate account
    await targetRow.getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("button", { name: "Deactivate & Revoke Sessions" }).click();
    await expect(targetRow.getByText("Inactive", { exact: true })).toBeVisible();

    // Verify audit logs reflect EMPLOYEE_ONBOARDED, RBAC_ROLE_CHANGED, and EMPLOYEE_DEACTIVATED
    await page.goto("/audit-logs");
    await expect(page.getByRole("heading", { name: "Security & System Audit Logs" })).toBeVisible();
    await expect(page.locator("table").getByText("EMPLOYEE_DEACTIVATED").first()).toBeVisible();
    await expect(page.locator("table").getByText("RBAC_ROLE_CHANGED").first()).toBeVisible();
    await expect(page.locator("table").getByText("EMPLOYEE_ONBOARDED").first()).toBeVisible();

    expect(notFoundUrls).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
