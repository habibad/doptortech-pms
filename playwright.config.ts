import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3105);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT} -H 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      APP_ORIGIN: BASE_URL,
      AUTH_COOKIE_SECURE: "false",
      AUTH_COOKIE_NAME: "doptortech_session",
      AUTH_RATE_LIMIT_SECRET: "playwright-local-http-test-hmac-secret-32chars",
      AUTH_TRUST_PROXY: "false",
      SMTP_HOST: "",
      SMTP_FROM: "",
    },
  },
});
