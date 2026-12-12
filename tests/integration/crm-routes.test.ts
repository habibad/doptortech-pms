import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { hashPassword } from "@/server/auth/password";
import { createRateLimitBucketKey } from "@/server/auth/tokens";
import { createPrismaClient } from "@/server/database/prisma-client";

let activeCookieJar: Record<string, string> = {};

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = activeCookieJar[name];
      return value ? { name, value } : undefined;
    },
  })),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as clientsGet, POST as clientsPost } from "@/app/api/clients/route";
import { GET as dealsGet, POST as dealsPost } from "@/app/api/deals/route";
import { GET as proposalsGet, POST as proposalsPost } from "@/app/api/proposals/route";
import { POST as assignQueryPost } from "@/app/api/queries/[id]/assign/route";
import { POST as queryNegotiationsPost } from "@/app/api/queries/[id]/negotiations/route";
import { PATCH as queryStatusPatch } from "@/app/api/queries/[id]/status/route";
import { GET as queriesMetadataGet } from "@/app/api/queries/metadata/route";
import { GET as queriesGet, POST as queriesPost } from "@/app/api/queries/route";

const TEST_DOMAIN = "stage24a-crm-routes.doptortech.local";
const ORIGIN = "http://localhost:3000";

function applySetCookie(response: Response) {
  const rawSetCookie = response.headers.get("set-cookie");
  if (!rawSetCookie) return;
  const firstPair = rawSetCookie.split(";")[0];
  if (!firstPair) return;
  const eqIdx = firstPair.indexOf("=");
  if (eqIdx === -1) return;
  const name = firstPair.slice(0, eqIdx).trim();
  const value = firstPair.slice(eqIdx + 1).trim();
  if (!value || rawSetCookie.toLowerCase().includes("max-age=0")) {
    delete activeCookieJar[name];
  } else {
    activeCookieJar[name] = value;
  }
}

describe("Stage 2.4A CRM & Sales API Route Handlers", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQueryIds: string[] = [];
  const createdBucketKeys: string[] = [];

  async function seedUser(roleCode: RoleCode, password = "RouteCrmPass1!") {
    const suffix = randomUUID().slice(0, 8);
    const email = `rcrm-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword(password);
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `CRM Route ${roleCode} ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Tester`,
            employmentType: "FULL_TIME",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    createdBucketKeys.push(
      createRateLimitBucketKey("email", email),
      createRateLimitBucketKey("email_ip", `${email}|untrusted-proxy-peer`),
      createRateLimitBucketKey("ip", "untrusted-proxy-peer"),
    );

    return {
      userId: created.id,
      employeeId: created.employee!.id,
      email,
      password,
    };
  }

  async function signInAs(email: string, password: string) {
    activeCookieJar = {};
    const res = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    const dealRows = createdQueryIds.length
      ? await prisma.deal.findMany({
          where: { queryId: { in: createdQueryIds } },
          select: { id: true },
        })
      : [];
    const dealIds = dealRows.map((d) => d.id);

    if (createdBucketKeys.length > 0) {
      await prisma.authRateLimit.deleteMany({
        where: { bucketKey: { in: createdBucketKeys } },
      });
    }
    if (createdUserIds.length > 0 || createdClientIds.length > 0 || createdQueryIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { entityId: { in: [...createdClientIds, ...createdQueryIds, ...dealIds] } },
          ],
        },
      });
    }
    if (dealIds.length > 0) {
      await prisma.dealService.deleteMany({ where: { dealId: { in: dealIds } } });
      await prisma.deal.deleteMany({ where: { id: { in: dealIds } } });
    }
    if (createdQueryIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { queryId: { in: createdQueryIds } } });
      await prisma.proposal.deleteMany({ where: { queryId: { in: createdQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: createdQueryIds } } });
    }
    if (createdClientIds.length > 0) {
      await prisma.clientContact.deleteMany({ where: { clientId: { in: createdClientIds } } });
      await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("enforces unauthenticated (401), role boundaries (DEVELOPER 403, PROJECT_ASSIGNER read-only), and CSRF origin checks", async () => {
    const dev = await seedUser("DEVELOPER");
    const assigner = await seedUser("PROJECT_ASSIGNER");

    // 401 checks
    expect((await clientsGet(new Request(`${ORIGIN}/api/clients`))).status).toBe(401);
    expect((await queriesGet(new Request(`${ORIGIN}/api/queries`))).status).toBe(401);
    expect((await dealsGet(new Request(`${ORIGIN}/api/deals`))).status).toBe(401);

    // DEVELOPER gets 403 even with spoofed headers
    await signInAs(dev.email, dev.password);
    expect(
      (
        await clientsGet(
          new Request(`${ORIGIN}/api/clients`, { headers: { "x-preview-role": "ADMIN_CEO" } }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await queriesGet(
          new Request(`${ORIGIN}/api/queries`, { headers: { "x-preview-role": "SALES_MANAGER" } }),
        )
      ).status,
    ).toBe(403);

    // PROJECT_ASSIGNER can read CRM pipeline (`queries:read`, `projects:read_all`) but CANNOT mutate CRM
    await signInAs(assigner.email, assigner.password);
    expect((await clientsGet(new Request(`${ORIGIN}/api/clients`))).status).toBe(200);
    expect((await queriesGet(new Request(`${ORIGIN}/api/queries`))).status).toBe(200);
    expect((await proposalsGet(new Request(`${ORIGIN}/api/proposals`))).status).toBe(200);
    expect((await dealsGet(new Request(`${ORIGIN}/api/deals`))).status).toBe(200);

    const assignerCreateClient = await clientsPost(
      new Request(`${ORIGIN}/api/clients`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ companyName: "Blocked Co", country: "USA" }),
      }),
    );
    expect(assignerCreateClient.status).toBe(403);

    // Cross-site origin rejected on POST
    const badOrigin = await queriesPost(
      new Request(`${ORIGIN}/api/queries`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          host: "localhost:3000",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(badOrigin.status).toBe(403);
  });

  it("supports end-to-end CRM workflow via HTTP route handlers across SALES_MANAGER and SALES_MEMBER", async () => {
    const salesManager = await seedUser("SALES_MANAGER");
    const salesMember = await seedUser("SALES_MEMBER");

    // Sign in as SALES_MANAGER
    await signInAs(salesManager.email, salesManager.password);

    const metaRes = await queriesMetadataGet(new Request(`${ORIGIN}/api/queries/metadata`));
    expect(metaRes.status).toBe(200);
    const metaJson = (await metaRes.json()) as {
      data: {
        leadSources: Array<{ id: string }>;
        services: Array<{ id: string }>;
      };
    };

    const clientRes = await clientsPost(
      new Request(`${ORIGIN}/api/clients`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          companyName: `Route Pipeline Client ${randomUUID().slice(0, 6)}`,
          country: "Canada",
          clientType: "STARTUP",
          status: "PROSPECT",
        }),
      }),
    );
    expect(clientRes.status).toBe(201);
    const clientJson = (await clientRes.json()) as { data: { id: string } };
    createdClientIds.push(clientJson.data.id);

    const queryRes = await queriesPost(
      new Request(`${ORIGIN}/api/queries`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          clientId: clientJson.data.id,
          leadSourceId: metaJson.data.leadSources[0]!.id,
          subject: "Route API SaaS Opportunity",
          requirements: "Next.js 16 platform with PostgreSQL analytics.",
          estimatedBudget: 24000,
          currency: "USD",
          serviceIds: [metaJson.data.services[0]!.id],
        }),
      }),
    );
    expect(queryRes.status).toBe(201);
    const queryJson = (await queryRes.json()) as { data: { id: string } };
    createdQueryIds.push(queryJson.data.id);

    // Assign to SALES_MEMBER via Sales Manager
    const assignRes = await assignQueryPost(
      new Request(`${ORIGIN}/api/queries/${queryJson.data.id}/assign`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ employeeId: salesMember.employeeId }),
      }),
      { params: Promise.resolve({ id: queryJson.data.id }) },
    );
    expect(assignRes.status).toBe(200);

    // Sign in as assigned SALES_MEMBER: cannot re-assign (403), CAN advance status, propose, negotiate, and close deal
    await signInAs(salesMember.email, salesMember.password);

    const memberAssignBlocked = await assignQueryPost(
      new Request(`${ORIGIN}/api/queries/${queryJson.data.id}/assign`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ employeeId: salesManager.employeeId }),
      }),
      { params: Promise.resolve({ id: queryJson.data.id }) },
    );
    expect(memberAssignBlocked.status).toBe(403);

    expect(
      (
        await queryStatusPatch(
          new Request(`${ORIGIN}/api/queries/${queryJson.data.id}/status`, {
            method: "PATCH",
            headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ status: "QUALIFIED" }),
          }),
          { params: Promise.resolve({ id: queryJson.data.id }) },
        )
      ).status,
    ).toBe(200);

    const prpRes = await proposalsPost(
      new Request(`${ORIGIN}/api/proposals`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          queryId: queryJson.data.id,
          currency: "USD",
          sendImmediately: true,
          items: [
            {
              serviceId: metaJson.data.services[0]!.id,
              scopeDescription: "SaaS MVP Architecture",
              amount: 24000,
            },
          ],
        }),
      }),
    );
    expect(prpRes.status).toBe(201);
    const prpJson = (await prpRes.json()) as { data: { id: string } };

    const negRes = await queryNegotiationsPost(
      new Request(`${ORIGIN}/api/queries/${queryJson.data.id}/negotiations`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          proposalId: prpJson.data.id,
          revisedAmount: 22500,
          currency: "USD",
          discussionSummary: "Agreed $22.5k launch discount.",
        }),
      }),
      { params: Promise.resolve({ id: queryJson.data.id }) },
    );
    expect(negRes.status).toBe(201);

    const dealRes = await dealsPost(
      new Request(`${ORIGIN}/api/deals`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          queryId: queryJson.data.id,
          outcome: "CONFIRMED",
          acceptedProposalId: prpJson.data.id,
          confirmedBudget: 22500,
        }),
      }),
    );
    expect(dealRes.status).toBe(201);

    // Duplicate conversion rejected with 409
    const dupDealRes = await dealsPost(
      new Request(`${ORIGIN}/api/deals`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          queryId: queryJson.data.id,
          outcome: "CONFIRMED",
          acceptedProposalId: prpJson.data.id,
          confirmedBudget: 22500,
        }),
      }),
    );
    expect(dupDealRes.status).toBe(409);
  });
});
