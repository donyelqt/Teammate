import { defineConfig } from "@playwright/test";

// CI runs the dev server as a background job step and points the suite at it,
// so Playwright never manages (or races on) the port.
export default defineConfig({
  testDir: "./e2e",
  retries: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "on-first-retry",
  },
});
