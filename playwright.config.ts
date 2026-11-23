import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
const isCI = Boolean(process.env.CI);

/**
 * End-to-end tests run against a production build with a throwaway embedded
 * database, so they never touch .data/ used by `pnpm dev`.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // Locally use the installed Google Chrome; CI installs Playwright's Chromium.
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, channel: isCI ? undefined : "chrome" },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      PGLITE_DATA_DIR: path.join(os.tmpdir(), `retrofit-irr-e2e-${process.pid}`),
      DATABASE_URL: "",
      API_TOKEN: "",
      N8N_WEBHOOK_URL: "",
    },
  },
});
