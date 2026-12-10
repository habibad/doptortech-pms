import "dotenv/config";
import { argon2 as cryptoArgon2, randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import type { Page } from "@playwright/test";

export interface ProvisionedE2EUser {
  userId: string;
  email: string;
  password: string;
  name: string;
}

function hashArgon2idForTest(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = randomBytes(16);
    cryptoArgon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        memory: 65536,
        passes: 3,
        parallelism: 1,
        tagLength: 32,
      },
      (error, derived) => {
        if (error) {
          reject(error);
          return;
        }
        const saltB64 = salt.toString("base64").replace(/=+$/g, "");
        const hashB64 = derived.toString("base64").replace(/=+$/g, "");
        resolve(`$argon2id$v=19$m=65536,t=3,p=1$${saltB64}$${hashB64}`);
      },
    );
  });
}

export async function createE2ETestUser(label: string): Promise<ProvisionedE2EUser> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to run Playwright E2E authentication tests.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    const suffix = randomUUID().slice(0, 8);
    const userId = randomUUID();
    const employeeId = randomUUID();
    const userRoleId = randomUUID();
    const email = `e2e-${label}-${suffix}@e2e.doptortech.local`;
    const password = `E2EPass!${suffix}9`;
    const name = `E2E Reviewer ${suffix}`;
    const passwordHash = await hashArgon2idForTest(password);

    const roleRes = await client.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'PROJECT_MANAGER' LIMIT 1",
    );
    const deptRes = await client.query<{ id: string }>(
      "SELECT id FROM departments WHERE is_active = true LIMIT 1",
    );

    if (!roleRes.rows[0] || !deptRes.rows[0]) {
      throw new Error("Seeded roles/departments are required before E2E tests.");
    }

    await client.query(
      `INSERT INTO users (id, name, email, password_hash, is_active, created_at, updated_at)
       VALUES ($1::uuid, $2, $3, $4, true, NOW(), NOW())`,
      [userId, name, email, passwordHash],
    );

    await client.query(
      `INSERT INTO user_roles (id, user_id, role_id, assigned_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, NOW())`,
      [userRoleId, userId, roleRes.rows[0].id],
    );

    await client.query(
      `INSERT INTO employees (id, user_id, department_id, designation, employment_type, joined_at, is_active, created_at, updated_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'E2E QA Engineer', 'FULL_TIME', CURRENT_DATE, true, NOW(), NOW())`,
      [employeeId, userId, deptRes.rows[0].id],
    );

    return { userId, email, password, name };
  } finally {
    await client.end();
  }
}

export async function cleanupE2ETestUser(userId: string): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !userId) return;

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("DELETE FROM audit_logs WHERE actor_id = $1::uuid OR entity_id = $1::uuid", [
      userId,
    ]);
    await client.query("DELETE FROM employees WHERE user_id = $1::uuid", [userId]);
    await client.query("DELETE FROM users WHERE id = $1::uuid", [userId]);
  } finally {
    await client.end();
  }
}

export async function signInViaUi(page: Page, user: ProvisionedE2EUser): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/\/dashboard/);
}
