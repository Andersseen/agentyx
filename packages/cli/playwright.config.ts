import { defineConfig, devices } from "@playwright/test";

/**
 * Browser checks for the standalone HTML report.
 *
 * The report is opened from `file://` with the network switched off, exactly as a user opens it,
 * so there is no web server here. Run `pnpm build` first: the fixture report is written by the
 * built CLI.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "line",
  globalSetup: "./e2e/global-setup.ts",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
