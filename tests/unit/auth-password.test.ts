import { describe, expect, it } from "vitest";
import { hashPassword, parsePasswordHash, verifyPassword } from "@/server/auth/password";

describe("Argon2id password hashing and verification", () => {
  it("hashes and verifies a valid password using PHC Argon2id parameters", async () => {
    const hash = await hashPassword("DoptorPass123");

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(hash).not.toContain("DoptorPass123");

    const parsed = parsePasswordHash(hash);
    expect(parsed).not.toBeNull();
    expect(parsed?.memory).toBe(65536);
    expect(parsed?.passes).toBe(3);
    expect(parsed?.parallelism).toBe(1);
    expect(parsed?.salt.length).toBeGreaterThanOrEqual(16);
    expect(parsed?.digest.length).toBe(32);

    await expect(verifyPassword("DoptorPass123", hash)).resolves.toBe(true);
    await expect(verifyPassword("WrongPass123", hash)).resolves.toBe(false);
  });

  it("generates unique salts for identical passwords", async () => {
    const hashA = await hashPassword("SamePassword99");
    const hashB = await hashPassword("SamePassword99");

    expect(hashA).not.toBe(hashB);
    await expect(verifyPassword("SamePassword99", hashA)).resolves.toBe(true);
    await expect(verifyPassword("SamePassword99", hashB)).resolves.toBe(true);
  });

  it("rejects malformed, unprovisioned, and unsupported hashes safely", async () => {
    const malformedHashes = [
      "",
      "LOCKED_NO_LOGIN_SET",
      "plaintext-password",
      "$2b$10$abcdef",
      "$argon2i$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "$argon2id$v=18$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "$argon2id$v=19$m=99999999,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "$argon2id$v=19$m=65536,t=3,p=1$c2hvcnQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "$argon2id$v=19$m=65536,t=3,p=1$not-valid-base64!$***",
    ];

    for (const badHash of malformedHashes) {
      expect(parsePasswordHash(badHash)).toBeNull();
      await expect(verifyPassword("DoptorPass123", badHash)).resolves.toBe(false);
    }

    await expect(verifyPassword("", "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).resolves.toBe(false);
  });

  it("rejects out-of-bounds hashing parameters", async () => {
    await expect(hashPassword("DoptorPass123", { memoryKiB: 1024 })).rejects.toThrow(/bounds/);
    await expect(hashPassword("DoptorPass123", { passes: 99 })).rejects.toThrow(/bounds/);
  });

  it("enforces MAX_PASSWORD_BYTES cap in both hashing and verification to prevent CPU DoS", async () => {
    const validHash = await hashPassword("DoptorPass123");
    const overLimitPassword = "A".repeat(1025);

    await expect(hashPassword(overLimitPassword)).rejects.toThrow(/1024 bytes/);
    await expect(verifyPassword(overLimitPassword, validHash)).resolves.toBe(false);

    const exactLimitPassword = "B".repeat(1024);
    const exactHash = await hashPassword(exactLimitPassword);
    await expect(verifyPassword(exactLimitPassword, exactHash)).resolves.toBe(true);
  });
});
