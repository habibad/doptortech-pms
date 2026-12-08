import { afterEach, describe, expect, it } from "vitest";
import {
  getDatabaseUrl,
  getPublicEnv,
  isDatabaseConfigured,
  requireDatabaseUrl,
} from "@/lib/env";

describe("environment validation", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("validates NEXT_PUBLIC_APP_NAME", () => {
    process.env.NEXT_PUBLIC_APP_NAME = "DoptorTech PMS";
    expect(getPublicEnv()).toEqual({ NEXT_PUBLIC_APP_NAME: "DoptorTech PMS" });

    process.env.NEXT_PUBLIC_APP_NAME = "";
    expect(() => getPublicEnv()).toThrow(/NEXT_PUBLIC_APP_NAME/);
  });

  it("handles missing and valid DATABASE_URL safely", () => {
    delete process.env.DATABASE_URL;
    expect(isDatabaseConfigured()).toBe(false);
    expect(getDatabaseUrl()).toBeNull();
    expect(() => requireDatabaseUrl()).toThrow(/Database configuration missing/);

    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/test_db";
    expect(isDatabaseConfigured()).toBe(true);
    expect(getDatabaseUrl()).toBe("postgresql://user:pass@localhost:5432/test_db");
  });

  it("rejects non-PostgreSQL connection URLs", () => {
    process.env.DATABASE_URL = "mysql://user:pass@localhost:3306/db";
    expect(isDatabaseConfigured()).toBe(false);
    expect(() => getDatabaseUrl()).toThrow(/PostgreSQL/);
  });
});
