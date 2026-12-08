import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("returns 503 with safe unconfigured status when DATABASE_URL is missing", async () => {
    delete process.env.DATABASE_URL;

    const response = await GET();
    const body = (await response.json()) as {
      status: string;
      database: { status: string; message?: string };
      environment: string;
      timestamp: string;
    };

    expect(response.status).toBe(503);
    expect(body.status).toBe("unavailable");
    expect(body.database.status).toBe("unconfigured");
    expect(body.environment).toBeTruthy();
    expect(body.timestamp).toBeTruthy();
  });
});
