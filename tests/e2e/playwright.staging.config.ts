import { defineConfig } from "@playwright/test";

// Started by scripts/staging.sh in the backend repository, which builds the servers this talks to.
export default defineConfig({
  testDir: ".",
  testMatch: ["staging-journey.spec.ts"],
  fullyParallel: false,
  workers: 1,
  // No retries: a purchase or a report that only works the second time is a finding.
  retries: 0,
  timeout: 25 * 60 * 1000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "test-results/staging",
  use: {
    baseURL: process.env.E2E_BASE_URL,
    // Production does not exist for this browser, so a wrong address fails instead of reaching it.
    launchOptions: { args: ["--host-resolver-rules=MAP earnsigma.com ~NOTFOUND, MAP *.earnsigma.com ~NOTFOUND"] },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 60_000,
    actionTimeout: 30_000,
  },
});
