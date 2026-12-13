import { expect, test, type Page } from "@playwright/test";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";
import {
  cleanupE2EFixtureByClientPrefix,
  seedE2EConfirmedDeal,
  seedE2EProjectFixture,
  type StageBE2EFixtureIds,
} from "./helpers/stage-b-test-helper";

const RBAC_PREFIX = "RBAC StageB";

async function switchPreviewRole(page: Page, roleLabel: string) {
  await page.getByRole("button", { name: /Role:/i }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${roleLabel}`, "i") }).click();
}

test.describe("Stage B RBAC Frontend & Server Boundary Enforcement", () => {
  test.describe.configure({ mode: "serial" });
  let devUser: ProvisionedE2EUser;
  let assignerUser: ProvisionedE2EUser;
  let pmUser: ProvisionedE2EUser;
  let smUser: ProvisionedE2EUser;
  let projectFixture: StageBE2EFixtureIds;

  test.beforeAll(async () => {
    await cleanupE2EFixtureByClientPrefix(RBAC_PREFIX);
    devUser = await createE2ETestUser("rbac-dev", "DEVELOPER");
    assignerUser = await createE2ETestUser("rbac-assigner", "PROJECT_ASSIGNER");
    pmUser = await createE2ETestUser("rbac-pm", "PROJECT_MANAGER");
    smUser = await createE2ETestUser("rbac-sm", "SALES_MANAGER");

    await seedE2EConfirmedDeal({
      companyPrefix: `${RBAC_PREFIX} Queue`,
      ownerUserId: smUser.userId,
    });
    projectFixture = await seedE2EProjectFixture({
      companyPrefix: RBAC_PREFIX,
      assignerUserId: assignerUser.userId,
      pmUserId: pmUser.userId,
      smUserId: smUser.userId,
      devUserId: devUser.userId,
    });
  });

  test.afterAll(async () => {
    await cleanupE2EFixtureByClientPrefix(RBAC_PREFIX);
    if (devUser) await cleanupE2ETestUser(devUser.userId);
    if (assignerUser) await cleanupE2ETestUser(assignerUser.userId);
    if (pmUser) await cleanupE2ETestUser(pmUser.userId);
    if (smUser) await cleanupE2ETestUser(smUser.userId);
  });

  test("restricts DEVELOPER navigation & routes and prevents Role Preview from elevating access", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaUi(page, devUser);

    const nav = page.getByRole("navigation", { name: "Main navigation" });

    // Permitted developer navigation visible
    await expect(nav.getByRole("link", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "My Assigned Projects", exact: true })).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Deliverables & Reviews", exact: true }),
    ).toBeVisible();

    // Unauthorized links hidden by real DB permissions
    await expect(nav.getByRole("link", { name: "All Projects", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Project Launches", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "User Management", exact: true })).toHaveCount(0);

    // Attempt to elevate UI via Role Preview Switcher to "Admin / CEO"
    await switchPreviewRole(page, "Admin / CEO");

    // Unauthorized nav items MUST remain hidden (Role Preview cannot elevate permissions)
    await expect(nav.getByRole("link", { name: "Audit Logs", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "User Management", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Project Launches", exact: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "All Projects", exact: true })).toHaveCount(0);

    // Direct navigation to protected pages returns Access Denied (403)
    for (const restrictedPath of ["/audit-logs", "/settings/users", "/projects/launches", "/projects"]) {
      await page.goto(restrictedPath);
      await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();
    }

    // Permitted deliverable submission UI remains enabled when viewing as DEVELOPER
    await switchPreviewRole(page, "Developer");
    await page.goto("/deliverables");
    await expect(page.getByRole("button", { name: "Submit Deliverable" })).toBeEnabled();
  });

  test("enforces PROJECT_ASSIGNER project launch access while blocking developer assignment authority", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaUi(page, assignerUser);

    await page.goto("/projects/launches");
    await expect(
      page.getByRole("button", { name: /Confirm & Launch Project/i }),
    ).toBeEnabled();

    // Even when previewing "Project Manager", PROJECT_ASSIGNER lacks `projects:assign_developers`
    await switchPreviewRole(page, "Project Manager");
    await page.goto(`/projects/${projectFixture.projectId}`);
    await page.getByRole("tab", { name: /Team/i }).click();
    await expect(
      page.getByRole("button", { name: "Manage Developers (PM Authority)" }),
    ).toBeDisabled();

    // Direct admin route still blocked by DB permission guard
    await page.goto("/audit-logs");
    await expect(page.getByRole("main").getByText(/Access Denied \(403\)/i)).toBeVisible();
  });
});
