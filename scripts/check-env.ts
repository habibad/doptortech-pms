import "dotenv/config";
import { runEnvPreflight } from "../src/lib/env.server";

function main(): void {
  const report = runEnvPreflight();

  console.log(`[env:check] Preflight check (NODE_ENV=${report.nodeEnv})`);
  for (const check of report.checks) {
    const tag = check.status.toUpperCase();
    const reqLabel = check.required ? "required" : "optional";
    console.log(`- [${tag}] (${reqLabel}) ${check.name}: ${check.summary}`);
    if (check.status === "fail") {
      console.log(`  Variables: ${check.variables.join(", ")}`);
    }
  }

  if (!report.ok) {
    console.error("[env:check] Environment preflight FAILED.");
    process.exitCode = 1;
    return;
  }

  console.log("[env:check] Environment preflight PASSED.");
}

main();
