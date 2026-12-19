import { expect, test } from "@playwright/test";
import { Client } from "pg";
import {
  cleanupE2ETestUser,
  createE2ETestUser,
  signInViaUi,
  type ProvisionedE2EUser,
} from "./helpers/auth-test-helper";

async function getEmployeeIdForUser(userId: string): Promise<string> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const res = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid",
      [userId],
    );
    if (!res.rows[0]?.id) throw new Error(`Missing employee for user ${userId}`);
    return res.rows[0].id;
  } finally {
    await client.end();
  }
}

function assertProductionSecurityHeaders(headers: Record<string, string>) {
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");

  const csp = headers["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).not.toContain("'unsafe-eval'");

  // Playwright runs next start over plain HTTP (127.0.0.1:3105), so HSTS must stay omitted over non-HTTPS
  expect(headers["strict-transport-security"]).toBeUndefined();
}

test.describe("Phase 2.5 Stage C — HTTP Security Headers, Cache Protection & Health Minimization", () => {
  test.describe.configure({ mode: "serial" });

  let adminUser: ProvisionedE2EUser;
  let adminEmpId: string;
  let createdReportId: string | null = null;
  let createdPeriodId: string | null = null;

  test.beforeAll(async () => {
    adminUser = await createE2ETestUser("stagec-e2e-admin", "ADMIN_CEO");
    adminEmpId = await getEmployeeIdForUser(adminUser.userId);

    // Seed a minimal persisted MonthlyReport so we can verify live HTTP CSV download headers too
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const periodRes = await client.query<{ id: string }>(
        `INSERT INTO reporting_periods (id, period_name, period_type, start_date, end_date, status)
         VALUES (gen_random_uuid(), $1, 'MONTHLY', '2022-05-01', '2022-05-31', 'OPEN')
         RETURNING id`,
        [`=CMD|calc ${Date.now()}`],
      );
      createdPeriodId = periodRes.rows[0]!.id;

      const reportRes = await client.query<{ id: string }>(
        `INSERT INTO monthly_reports (
           id, period_id, report_type, report_status, version_number, is_latest,
           generated_by, generated_at, notes, snapshot_payload
         ) VALUES (
           gen_random_uuid(), $1::uuid, 'MONTHLY_EXECUTIVE', 'DRAFT', 1, true,
           $2::uuid, NOW(), '=2+2', $3::jsonb
         )
         RETURNING id`,
        [
          createdPeriodId,
          adminEmpId,
          JSON.stringify({
            reportType: "MONTHLY_EXECUTIVE",
            window: {
              monthKey: "2022-05",
              label: "May 2022",
              startDate: "2022-05-01",
              endDate: "2022-05-31",
              nextPeriodStartDate: "2022-06-01",
              startIso: "2022-04-30T18:00:00.000Z",
              nextPeriodStartIso: "2022-05-31T18:00:00.000Z",
              previousMonthKey: "2022-04",
              previousStartDate: "2022-04-01",
              previousEndDate: "2022-04-30",
              reportingTimezone: "Asia/Dhaka",
              currency: "USD",
            },
            capabilities: {
              canPublishReports: true,
              canViewDeveloperKpis: true,
              canViewFinancialRefunds: true,
              canViewSalesAnalytics: true,
              canViewProjectAnalytics: true,
            },
            operational: {
              totalQueriesReceived: 1,
              assignedQueries: 1,
              qualifiedQueries: 1,
              confirmedDeals: 1,
              lostDeals: 0,
              confirmedDealValue: 1000,
              projectsLaunched: 1,
              projectsDelivered: 0,
              activeProjects: 1,
              projectsCancelled: 0,
              approvedRefundAmount: 0,
              processedRefundAmount: 0,
              avgDeliveryDurationDays: null,
              overdueTasksCount: 0,
              samePeriodDealConversionPercent: 100,
              samePeriodQueryToLaunchRatioPercent: 100,
            },
            previousMonthComparison: {
              queriesReceived: { current: 1, previous: 0, delta: 1, deltaPercent: null },
              qualifiedQueries: { current: 1, previous: 0, delta: 1, deltaPercent: null },
              confirmedDeals: { current: 1, previous: 0, delta: 1, deltaPercent: null },
              projectsLaunched: { current: 1, previous: 0, delta: 1, deltaPercent: null },
              projectsDelivered: { current: 0, previous: 0, delta: 0, deltaPercent: null },
              projectsCancelled: { current: 0, previous: 0, delta: 0, deltaPercent: null },
            },
            cohortConversion: {
              cohortMonthLabel: "May 2022",
              queriesInCohort: 1,
              qualifiedFromCohort: 1,
              wonFromCohort: 1,
              launchedFromCohort: 1,
              deliveredFromCohort: 0,
              cohortQualificationRatePercent: 100,
              cohortDealConversionPercent: 100,
              cohortLaunchRatePercent: 100,
              cohortDeliveryRatePercent: 0,
            },
            kpiOverview: {
              redacted: false,
              publishedSnapshotsCount: 0,
              draftSnapshotsCount: 0,
              insufficientDataCount: 0,
              averagePublishedScore: null,
              formulaGovernance: [],
              publishedDevelopers: [],
            },
            servicePerformance: [],
            leadSourcePerformance: [],
            cancellationReasons: [],
          }),
        ],
      );
      createdReportId = reportRes.rows[0]!.id;
    } finally {
      await client.end();
    }
  });

  test.afterAll(async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL session_replication_role = 'replica'");
      if (createdReportId) {
        await client.query("DELETE FROM monthly_reports WHERE id = $1::uuid", [createdReportId]);
      }
      if (createdPeriodId) {
        await client.query("DELETE FROM reporting_periods WHERE id = $1::uuid", [createdPeriodId]);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      await client.end();
    }
    if (adminUser) await cleanupE2ETestUser(adminUser.userId);
  });

  test("enforces minimal /api/health payload, global CSP/security headers, private cache control, and sanitized CSV download", async ({
    page,
    request,
  }) => {
    // 1. Public health check emits minimal payload & non-cacheable headers
    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    assertProductionSecurityHeaders(healthRes.headers());
    expect(healthRes.headers()["cache-control"]).toBe("private, no-store");
    expect(healthRes.headers()["pragma"]).toBe("no-cache");

    const healthBody = (await healthRes.json()) as Record<string, unknown>;
    expect(healthBody.status).toBe("ok");
    expect(healthBody.service).toBe("doptortech-pms");
    expect(typeof healthBody.timestamp).toBe("string");
    expect(healthBody.environment).toBeUndefined();
    expect(healthBody.database).toBeUndefined();
    expect(healthBody.latencyMs).toBeUndefined();
    expect(Object.keys(healthBody).sort()).toEqual(["service", "status", "timestamp"]);

    // 2. Login page renders cleanly without CSP violations & keeps static asset caching intact
    const cspViolations: string[] = [];
    page.on("pageerror", (err) => cspViolations.push(err.message));

    let staticAssetCacheControl: string | undefined;
    page.on("response", (res) => {
      if (!staticAssetCacheControl && res.url().includes("/_next/static/")) {
        staticAssetCacheControl = res.headers()["cache-control"];
      }
    });

    const loginPageRes = await page.goto("/login");
    expect(loginPageRes).not.toBeNull();
    assertProductionSecurityHeaders(loginPageRes!.headers());
    expect(loginPageRes!.headers()["cache-control"]).toContain("private");
    expect(loginPageRes!.headers()["cache-control"]).toContain("no-store");

    // Verify _next/static assets are NOT downgraded to no-store
    if (staticAssetCacheControl) {
      expect(staticAssetCacheControl).not.toContain("no-store");
      expect(staticAssetCacheControl).toContain("immutable");
    }

    // 3. Sign in and verify authenticated pages + APIs emit private, no-store
    await signInViaUi(page, adminUser);

    const dashboardRes = await page.goto("/dashboard");
    expect(dashboardRes).not.toBeNull();
    assertProductionSecurityHeaders(dashboardRes!.headers());
    expect(dashboardRes!.headers()["cache-control"]).toContain("private");
    expect(dashboardRes!.headers()["cache-control"]).toContain("no-store");

    const profileRes = await page.goto(`/members/${adminEmpId}`);
    expect(profileRes).not.toBeNull();
    assertProductionSecurityHeaders(profileRes!.headers());
    expect(profileRes!.headers()["cache-control"]).toContain("no-store");

    const sessionApiRes = await page.request.get("/api/auth/session");
    expect(sessionApiRes.status()).toBe(200);
    assertProductionSecurityHeaders(sessionApiRes.headers());
    expect(sessionApiRes.headers()["cache-control"]).toContain("private");
    expect(sessionApiRes.headers()["cache-control"]).toContain("no-store");

    // 4. Verify live CSV export download headers & formula-safe content
    if (createdReportId) {
      const csvRes = await page.request.get(`/api/reports/${createdReportId}/export`);
      expect(csvRes.status()).toBe(200);
      assertProductionSecurityHeaders(csvRes.headers());
      expect(csvRes.headers()["cache-control"]).toBe("private, no-store");
      expect(csvRes.headers()["content-type"]).toBe("text/csv; charset=utf-8");
      const csvBody = await csvRes.text();
      expect(csvBody).toContain("'=2+2");
      expect(csvBody).toContain("'=CMD|calc");
    }

    expect(cspViolations).toEqual([]);
  });
});
