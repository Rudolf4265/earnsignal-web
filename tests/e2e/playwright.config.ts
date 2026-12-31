import { defineConfig } from "@playwright/test";
import { baseURL } from "./server-config";

export default defineConfig({
  testDir: ".",
  testIgnore: ["truth-gate.spec.ts", "entitlement-lifecycle.spec.ts", "staging-journey.spec.ts"],
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // The first page of a run waits for a cold browser and server, and upload status is polled every few seconds.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: "./global-setup.ts",
  use: {
    // The full browser, headless. The default headless shell ignores the secure-origin flag below.
    channel: "chromium",
    baseURL,
    trace: "on-first-retry",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      args: [
        "--host-resolver-rules=MAP app.earnsigma.com 127.0.0.1,MAP www.earnsigma.com 127.0.0.1,MAP earnsigma.com 127.0.0.1",
        // Production is https. Without this the test origin is not a secure context, the browser has no
        // crypto.subtle, and every upload fails at its checksum before a request is made.
        `--unsafely-treat-insecure-origin-as-secure=${baseURL}`,
      ],
    },
  },
});
