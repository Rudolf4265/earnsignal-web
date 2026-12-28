import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import dataSources from "./fixtures/upload_wizard/data_sources.json";
import dataSourcesWithDeals from "./fixtures/upload_wizard/data_sources_with_deals.json";
import dealsUpload from "./fixtures/upload_wizard/deals_upload.json";
import sourceManifest from "./fixtures/upload_wizard/source_manifest.json";
import { stubAuthenticatedSession, stubEntitlements } from "./test-helpers";

/**
 * The upload wizard: platforms, additional income, review and run.
 *
 * Every API body here is the backend's own response (creator_optimizer, one
 * Patreon export uploaded, then the deals file from
 * tests/fixtures/release_personas/06_lena_church_sponsorship). The deals file
 * dropped in the browser is the template this site serves.
 *
 * Before 2026-12-28 the additional income step could not be completed: the
 * page did not recognise the template ("Format not recognized"), Continue
 * stayed disabled after an upload, and no report read the file.
 */
const DEALS_TEMPLATE = readFileSync(path.resolve(__dirname, "../../public/templates/earnsigma-sponsorship-template.csv"));
const PATREON_TEMPLATE = readFileSync(path.resolve(__dirname, "../../public/templates/earnsigma-patreon-template.csv"));

type Workspace = { hasDeals: boolean; removed: string[]; presignedPlatforms: string[] };

async function stubWorkspace(page: Page): Promise<Workspace> {
  const workspace: Workspace = { hasDeals: false, removed: [], presignedPlatforms: [] };
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

  await stubAuthenticatedSession(page);
  await stubEntitlements(page, "entitled");
  await page.route("https://storage.test/**", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/v1/**", async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes("/v1/entitlements")) return route.fallback();
    if (url.includes("/v1/workspace/data-sources")) {
      return route.fulfill(json(workspace.hasDeals ? dataSourcesWithDeals : dataSources));
    }
    if (url.includes("/v1/workspace/sources/") && request.method() === "DELETE") {
      const platform = url.split("/v1/workspace/sources/")[1];
      workspace.removed.push(platform);
      if (platform === "other") workspace.hasDeals = false;
      return route.fulfill(json(dataSources));
    }
    if (url.includes("/v1/source-manifest")) return route.fulfill(json(sourceManifest));
    if (url.includes("/v1/uploads/presign")) {
      workspace.presignedPlatforms.push((request.postDataJSON() as { platform: string }).platform);
      return route.fulfill(
        json({ upload_id: "upl_deals_1", presigned_url: "https://storage.test/uploads/upl_deals_1.csv", callback_url: "/v1/uploads/callback", callback_proof: "proof" }),
      );
    }
    if (url.includes("/v1/uploads/callback")) {
      workspace.hasDeals = true;
      return route.fulfill(json(dealsUpload.callback));
    }
    if (url.includes("/v1/uploads/upl_deals_1/status")) return route.fulfill(json(dealsUpload.status));
    return route.fulfill(json({ status: "error", code: "NOT_FOUND", message: "not found" }, 404));
  });
  return workspace;
}

test.describe("Upload wizard", () => {
  test("three steps; TikTok is Beta; typed platform payouts are not offered", async ({ page }) => {
    await stubWorkspace(page);
    await page.goto("/app/data");

    await expect(page.getByRole("heading", { name: "Your Report Workspace" })).toBeVisible();
    await expect(page.getByText("Upload your platform data, add any additional income, then run your report.")).toBeVisible();
    const steps = page.getByRole("navigation", { name: "Upload steps" });
    await expect(steps.getByRole("button")).toHaveCount(3);
    // TikTok, and only TikTok, is marked Beta among the supported platforms.
    await expect(page.getByText("Beta", { exact: true })).toHaveCount(1);

    await expect(page.getByText("1 platform source ready")).toBeVisible();
    await page.getByRole("button", { name: "Done with platforms →" }).click();

    await expect(steps.getByRole("button", { name: /Additional income/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByText("Your report shows this income beside your subscription income and never adds the two together.")).toBeVisible();
    await expect(page.getByText(/blended/i)).toHaveCount(0);
    await expect(page.getByText("Platform payouts")).toHaveCount(0);

    // Nothing answered, nothing uploaded: Continue waits. "No" is a complete answer.
    const next = page.getByRole("button", { name: "Continue →" });
    await expect(next).toBeDisabled();
    await page.getByRole("button", { name: "No, skip this step" }).click();
    await next.click();
    await expect(steps.getByRole("button", { name: /Review & run/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("workspace-source-row-patreon")).toBeVisible();
    await expect(page.getByTestId("workspace-deals-file-row")).toHaveCount(0);
  });

  test("the deals template uploads, lets the creator continue, shows in review, and can be removed", async ({ page }) => {
    const workspace = await stubWorkspace(page);
    await page.goto("/app/data");
    await page.getByRole("button", { name: "Done with platforms →" }).click();
    await page.getByRole("button", { name: "Yes — upload my deals file" }).click();

    await expect(page.getByRole("heading", { name: "Upload your additional income" })).toBeVisible();
    await expect(page.getByTestId("deals-template-download")).toHaveAttribute("href", "/templates/earnsigma-sponsorship-template.csv");
    const next = page.getByRole("button", { name: "Continue →" });
    await expect(next).toBeDisabled();

    // A platform export dropped here is turned away: it would replace that platform's source.
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({ name: "Patreon.csv", mimeType: "text/csv", buffer: PATREON_TEMPLATE });
    await expect(page.getByTestId("upload-detection-unknown")).toContainText("This is not the brand deals template");
    await expect(page.getByRole("button", { name: "Upload & Validate" })).toBeDisabled();

    // The template this site serves is recognised. It used to be "Format not recognized".
    await page.getByRole("button", { name: "Choose a different file" }).first().click();
    await input.setInputFiles({ name: "my-deals.csv", mimeType: "text/csv", buffer: DEALS_TEMPLATE });
    await expect(page.getByTestId("upload-detection-result")).toContainText("Brand deals and other income detected");
    await expect(page.getByTestId("upload-detection-result")).toContainText("Matches the template");
    await page.getByRole("button", { name: "Upload & Validate" }).click();

    await expect(page.getByTestId("upload-terminal-success")).toContainText("Brand deals file added successfully", { timeout: 20_000 });
    await expect(page.getByTestId("upload-terminal-success")).toContainText("Your next report shows this income beside your subscription income.");
    expect(workspace.presignedPlatforms).toEqual(["other"]);

    // The page now knows the file is there. Continue used to stay disabled here.
    const row = page.getByTestId("workspace-deals-file-row");
    await expect(row).toContainText("Sponsorship.csv");
    await expect(row).toContainText("Ready");
    await expect(next).toBeEnabled();
    await next.click();

    await expect(page.getByRole("heading", { name: "Review & run" })).toBeVisible();
    await expect(row).toContainText("shown beside your subscription income in the next report");
    // It is not a sixth platform: the count on the run banner is the platform sources.
    await expect(page.getByTestId("workspace-run-report-section")).toContainText("1 source ready for this report");

    await row.getByRole("button", { name: "Remove brand deals file" }).click();
    await expect(row).toHaveCount(0);
    expect(workspace.removed).toEqual(["other"]);
    await expect(page.getByTestId("workspace-source-row-patreon")).toBeVisible();
  });

  test("a deals file from an earlier visit is shown and does not have to be uploaded again", async ({ page }) => {
    const workspace = await stubWorkspace(page);
    workspace.hasDeals = true;
    await page.goto("/app/data");
    await page.getByRole("button", { name: "Done with platforms →" }).click();

    await expect(page.getByTestId("workspace-deals-file-row")).toContainText("Sponsorship.csv");
    await expect(page.getByRole("button", { name: "Yes — replace my deals file" })).toBeVisible();
    await expect(page.getByRole("button", { name: "No, keep what I have" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue →" })).toBeEnabled();
  });
});
