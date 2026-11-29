import { defineConfig, devices } from "@playwright/test";

import { E2E_API_ENV, resetE2ERuntime } from "./tests/e2e/e2e-env";

// Each run gets a clean database so the real API creates the current schema.
resetE2ERuntime();

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm --prefix frontend run dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NEXT_TELEMETRY_DISABLED: "1",
        // Match the web origin's hostname so the SameSite=Lax session cookie
        // is sent on cross-origin (same-site) API calls from the browser.
        NEXT_PUBLIC_API_URL: "http://localhost:8010",
      },
    },
    {
      command: "cd backend && uv run uvicorn app.main:app --host 127.0.0.1 --port 8010",
      url: "http://127.0.0.1:8010/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: E2E_API_ENV,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
