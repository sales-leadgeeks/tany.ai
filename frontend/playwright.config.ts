import { randomBytes } from "node:crypto";

import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
/** The same build again, for an installation with several sites. */
const SITES_PORT = PORT + 1;
const API_PORT = Number(process.env.MOCK_API_PORT ?? 4000);

// Shared by the app, the mock backend and the specs. Playwright re-evaluates
// this file in every worker, so generated values must be written back to
// process.env (workers inherit it) to stay identical across processes.
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");
process.env.E2E_ADMIN_EMAIL ??= "admin@example.com";
process.env.E2E_ADMIN_PASSWORD ??= randomBytes(12).toString("hex");

const sharedEnv = {
  ...(process.env as Record<string, string>),
  MOCK_API_PORT: String(API_PORT),
};

const appEnv = {
  ...sharedEnv,
  NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
  NODE_ENV: "production",
  ALLOW_INSECURE_AUTH_COOKIE: "true",
  // Tests reset the mock API directly, which cannot expire the web server's copy.
  KNOWLEDGE_CACHE_SECONDS: "0",
} as const;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  // The mock backend keeps one in-memory state, reset before every test.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Differs from both the server and the site's time zone, so dates that depend
    // on the visitor's clock show up as hydration errors.
    timezoneId: "America/New_York",
    locale: "id-ID",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "npm run build && npm run start",
      port: PORT,
      timeout: 240_000,
      reuseExistingServer: false,
      env: { ...appEnv, PORT: String(PORT) },
    },
    {
      // Playwright starts one server after the other, so the build is there.
      command: "npm run start",
      port: SITES_PORT,
      reuseExistingServer: false,
      // Keeps copies like in production, to show that a deleted site is gone.
      env: { ...appEnv, PORT: String(SITES_PORT), MULTI_TENANT: "true", KNOWLEDGE_CACHE_SECONDS: "1" },
    },
    {
      command: "node ./tests/e2e/mock-backend.mjs",
      port: API_PORT,
      reuseExistingServer: false,
      env: sharedEnv,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
