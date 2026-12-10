import "dotenv/config";
import { stdin as input, stdout as output } from "node:process";
import readline from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { requireDatabaseUrl } from "../src/lib/env";
import { emailSchema, parseOrThrow } from "../src/lib/validations/common";
import { strongPasswordSchema } from "../src/modules/auth/validators/auth.validators";
import { provisionInitialAdmin } from "../src/server/auth/provision-admin";
import { createPrismaClient } from "../src/server/database/prisma-client";

const adminProvisionInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(150),
  email: emailSchema,
  designation: z.string().trim().min(2).max(150).default("Chief Executive Officer"),
  password: strongPasswordSchema,
});

async function readAllStdinLines(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    input.setEncoding("utf8");
    input.on("data", (chunk: string) => {
      buffer += chunk;
    });
    input.on("end", () => {
      resolve(buffer.split(/\r?\n/));
    });
    input.on("error", reject);
  });
}

async function promptLine(rl: readline.Interface, label: string): Promise<string> {
  return (await rl.question(label)).trim();
}

async function promptSecret(label: string): Promise<string> {
  if (!input.isTTY) {
    const rl = readline.createInterface({ input, output });
    try {
      return await rl.question(label);
    } finally {
      rl.close();
    }
  }

  let muted = false;
  const mutedOutput = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        output.write(chunk, encoding);
      }
      callback();
    },
  });

  const rl = readline.createInterface({
    input,
    output: mutedOutput,
    terminal: true,
  });

  try {
    output.write(label);
    muted = true;
    const secret = await rl.question("");
    output.write("\n");
    return secret;
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const databaseUrl = requireDatabaseUrl();
  const prisma = createPrismaClient(databaseUrl);

  try {
    // Fail fast before prompting if an active ADMIN_CEO already exists.
    const existingAdminCount = await prisma.userRole.count({
      where: {
        role: { code: "ADMIN_CEO" },
        user: { isActive: true },
      },
    });

    if (existingAdminCount > 0) {
      console.error(
        "[auth:provision-admin] Aborted: an active ADMIN_CEO account already exists.",
      );
      process.exitCode = 1;
      return;
    }

    let name = "";
    let email = "";
    let designation = "Chief Executive Officer";
    let password = "";
    let confirmPassword = "";

    if (!input.isTTY) {
      const lines = await readAllStdinLines();
      name = (lines[0] ?? "").trim();
      email = (lines[1] ?? "").trim();
      const enteredDesignation = (lines[2] ?? "").trim();
      if (enteredDesignation) {
        designation = enteredDesignation;
      }
      password = lines[3] ?? "";
      confirmPassword = lines[4] ?? "";
    } else {
      const rl = readline.createInterface({ input, output });
      try {
        name = await promptLine(rl, "Initial Admin Full Name: ");
        email = await promptLine(rl, "Initial Admin Email: ");
        const enteredDesignation = await promptLine(
          rl,
          "Designation [Chief Executive Officer]: ",
        );
        if (enteredDesignation) {
          designation = enteredDesignation;
        }
      } finally {
        rl.close();
      }

      password = await promptSecret(
        "Initial Admin Password (min 8 chars, upper/lower/digit): ",
      );
      confirmPassword = await promptSecret("Confirm Password: ");
    }

    if (password !== confirmPassword) {
      console.error("[auth:provision-admin] Passwords do not match.");
      process.exitCode = 1;
      return;
    }

    const validated = parseOrThrow(adminProvisionInputSchema, {
      name,
      email,
      designation,
      password,
    });

    const created = await provisionInitialAdmin(prisma, validated);

    console.info(
      `[auth:provision-admin] Provisioned initial ADMIN_CEO (${created.email}, userId=${created.userId}, employeeId=${created.employeeId}).`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to provision initial admin.";
    console.error(`[auth:provision-admin] Error: ${message}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
