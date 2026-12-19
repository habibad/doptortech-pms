import "dotenv/config";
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

  it("returns 200 with minimal status payload when database is reachable", async () => {
    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("doptortech-pms");
    expect(typeof body.timestamp).toBe("string");
    expect(body).not.toHaveProperty("environment");
    expect(body).not.toHaveProperty("database");
    expect(body).not.toHaveProperty("latencyMs");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("returns 503 without leaking environment, errors, or DB configuration when DATABASE_URL is missing", async () => {
    delete process.env.DATABASE_URL;

    const response = await GET();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body.status).toBe("unavailable");
    expect(body.service).toBe("doptortech-pms");
    expect(typeof body.timestamp).toBe("string");
    expect(body).not.toHaveProperty("environment");
    expect(body).not.toHaveProperty("database");
    expect(body).not.toHaveProperty("message");
    expect(body).not.toHaveProperty("error");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
