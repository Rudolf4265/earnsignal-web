import { expect, test } from "@playwright/test";
import dataSources from "./fixtures/upload_wizard/data_sources.json";
import sourceManifest from "./fixtures/upload_wizard/source_manifest.json";
import { stubAuthenticatedSession, stubEntitlements } from "./test-helpers";

/**
 * The upload wizard as launched: platforms, then review and run.
 *
 * The "Additional income" step is off (a file uploaded there never reached a
 * report), and TikTok is labelled Beta. The two API bodies are the backend's
 * own responses for a workspace with one Patreon export uploaded.
 */
test.describe("Upload wizard, launch scope", () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubEntitlements(page, "entitled");
    await page.route("**/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/v1/entitlements")) return route.fallback();
      if (url.includes("/v1/workspace/data-sources")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dataSources) });
      }
      if (url.includes("/v1/source-manifest")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sourceManifest) });
      }
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ status: "error", code: "NOT_FOUND", message: "not found" }) });
    });
  });

  test("goes from platforms straight to review and run, with no additional income step", async ({ page }) => {
    await page.goto("/app/data");

    await expect(page.getByRole("heading", { name: "Your Report Workspace" })).toBeVisible();
    await expect(page.getByText("Upload your platform data, then run your report.")).toBeVisible();

    const steps = page.getByRole("navigation", { name: "Upload steps" });
    await expect(steps.getByRole("button")).toHaveCount(2);
    await expect(steps).not.toContainText("Additional income");

    // TikTok, and only TikTok, is marked Beta among the supported platforms.
    await expect(page.getByText("Beta", { exact: true })).toHaveCount(1);

    await expect(page.getByText("1 platform source ready")).toBeVisible();
    await page.getByRole("button", { name: "Done with platforms →" }).click();

    await expect(steps.getByRole("button", { name: /Review & run/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("workspace-source-row-patreon")).toBeVisible();
    await expect(page.getByText(/additional income/i)).toHaveCount(0);
    await expect(page.getByText(/sponsorship/i)).toHaveCount(0);

    await page.getByRole("button", { name: "← Back to your platforms" }).click();
    await expect(steps.getByRole("button", { name: /Your platforms/ })).toHaveAttribute("aria-current", "step");
  });
});
