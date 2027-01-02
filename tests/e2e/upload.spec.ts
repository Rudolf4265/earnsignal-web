import { expect, test } from "@playwright/test";
import { createUploadResumeRecord, getUploadResumeStorageKey } from "@/src/lib/upload/resume";
import dataSources from "./fixtures/upload_wizard/data_sources.json";
import {
  chooseUploadFile,
  stubAuthenticatedSession,
  stubEntitlements,
  stubSourceManifest,
  toApiBody,
  uploadFixtures,
} from "./test-helpers";

const uploadId = "upl_123";

async function enterUploadFlow(page: import("@playwright/test").Page) {
  await page.goto("/app/data");
  await chooseUploadFile(page);
  await page.getByRole("button", { name: "Upload & Validate" }).click();
}

test.describe("Upload deep flows", () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthenticatedSession(page);
    await stubEntitlements(page, "entitled");
    await stubSourceManifest(page);
  });

  test("without a plan a file can still be validated, and a report needs an upgrade", async ({ page }) => {
    await page.unroute("**/v1/entitlements");
    await stubEntitlements(page, "unentitled");

    await page.goto("/app/data");
    await chooseUploadFile(page);

    await expect(page.getByTestId("upload-entitlement-required")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload & Validate" })).toBeEnabled();
    await expect(page.getByRole("link", { name: "Go to Billing" })).toBeVisible();
  });

  test("upload waits for the plan check, then allows validation only", async ({ page }) => {
    await page.unroute("**/v1/entitlements");
    await page.route("**/v1/entitlements", async (route) => {
      await page.waitForTimeout(1_200);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          effective_plan_tier: "none",
          entitlement_source: "none",
          access_granted: false,
          access_reason_code: "ENTITLEMENT_REQUIRED",
          billing_required: true,
          plan_tier: "none",
          status: "inactive",
          is_active: false,
          can_upload: true,
          can_generate_report: false,
          can_view_reports: true,
          can_download_pdf: false,
          can_access_dashboard: true,
        }),
      });
    });

    await page.goto("/app/data");
    await chooseUploadFile(page);

    await expect(page.getByTestId("upload-entitlement-loading")).toBeVisible();
    await expect(page.getByRole("button", { name: "Checking access..." })).toBeDisabled();
    await expect(page.getByTestId("upload-entitlement-required")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole("button", { name: "Upload & Validate" })).toBeEnabled();
  });

  test("happy path: processing to added to the workspace", async ({ page }) => {
    let pollCount = 0;

    await page.route("**/v1/uploads/presign", async (route) => {
      const body = route.request().postDataJSON() as { checksum?: string };
      expect(body.checksum).toMatch(/^[a-f0-9]{64}$/);

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          upload_id: uploadId,
          object_key: "uploads/upl_123.csv",
          presigned_url: "https://storage.test/uploads/upl_123.csv",
          callback_url: "/v1/uploads/callback",
          callback_proof: "proof_upl_123",
        }),
      });
    });

    await page.route("https://storage.test/**", async (route) => {
      await route.fulfill({ status: 200, body: "" });
    });

    await page.route("**/v1/uploads/callback", async (route) => {
      const body = route.request().postDataJSON() as {
        upload_id: string;
        size_bytes: number;
        success: boolean;
        callback_proof: string;
      };
      expect(body.upload_id).toBe(uploadId);
      expect(body.size_bytes).toBeGreaterThan(0);
      expect(body.success).toBe(true);
      expect(body.callback_proof).toBe("proof_upl_123");

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ upload_id: uploadId, status: "processing" }),
      });
    });

    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      pollCount += 1;
      const payload = pollCount === 1 ? toApiBody(uploadFixtures.processing) : toApiBody(uploadFixtures.reportReady);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await enterUploadFlow(page);

    await expect(page.getByTestId("upload-terminal-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("upload-terminal-success")).toContainText("Patreon added successfully");
  });

  test("run report: the API's questions are asked, the answers are sent, and the report opens", async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    await page.route("**/v1/workspace/data-sources", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dataSources) });
    });
    // The refusals are the API's: first the period, then the currency the file does not name.
    await page.route("**/v1/reports/run", async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      sent.push(body);
      const refuse = (status: number, code: string, details: Record<string, unknown>) =>
        route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify({ error: { code, message: code, details, request_id: "req_run" } }),
        });
      if (!body.analysis_months) return refuse(403, "REPORT_SELECTION_REQUIRED", {});
      if (!body.confirmed_currency) {
        return refuse(409, "CURRENCY_CONFIRMATION_REQUIRED", { sources: ["patreon"] });
      }
      return route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({ report_id: "rep_123", status: "queued" }),
      });
    });

    await page.goto("/app/data");
    await page.getByRole("button", { name: "Done with platforms →" }).click();
    await page.getByRole("button", { name: "No, skip this step" }).click();
    await page.getByRole("button", { name: "Continue →" }).click();
    await page.getByTestId("staged-run-report").click();
    await page.getByTestId("analysis-window-latest").click();

    await expect(page.getByTestId("currency-confirm-dialog")).toContainText("Are these amounts in US dollars?");
    await expect(page.getByTestId("currency-confirm-dialog")).toContainText("Patreon");
    if (process.env.E2E_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/currency.png` });
    await page.getByTestId("currency-confirm-usd").click();

    await expect(page).toHaveURL("/app/report/rep_123");
    expect(sent.map((body) => [body.analysis_months ?? null, body.confirmed_currency ?? null])).toEqual([
      [null, null],
      [3, null],
      [3, "USD"],
    ]);
  });

  test("clear all data says what is deleted, asks first, and only then clears", async ({ page }) => {
    let clears = 0;
    await page.route("**/v1/workspace/data-sources", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dataSources) });
    });
    await page.route("**/v1/workspace/clear-data", async (route) => {
      clears += 1;
      await route.fulfill(
        clears === 1
          ? {
              status: 503,
              contentType: "application/json",
              body: JSON.stringify({ error: { code: "STORAGE_UNAVAILABLE", message: "Please try again.", request_id: "req_clear" } }),
            }
          : {
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({ cleared: true, sources_cleared: 1, message: "Deleted 1 saved source(s) and their data." }),
            },
      );
    });

    await page.goto("/app/data");
    await expect(
      page.getByText("including member names and emails. Encrypted backups keep a copy for up to 30 days. Your finished reports stay."),
    ).toBeVisible();
    await page.getByTestId("clear-data-request").click();
    await expect(page.getByText("A report that is still being built will stop, without using a credit.")).toBeVisible();
    expect(clears).toBe(0);
    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.getByTestId("clear-data-confirm").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/clear-data.png` });
    }

    await page.getByTestId("clear-data-confirm").click();
    await expect(page.getByText("Failed to clear data. Please try again.")).toBeVisible();
    await page.getByTestId("clear-data-confirm").click();
    await expect(page.getByTestId("clear-data-request")).toBeVisible();
    expect(clears).toBe(2);
  });

  test("validation failure shows terminal error + retry", async ({ page }) => {
    await page.route("**/v1/uploads/presign", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ upload_id: uploadId, presigned_url: "https://storage.test/upload.csv", callback_proof: "proof_upl_123" }),
      });
    });
    await page.route("https://storage.test/**", async (route) => route.fulfill({ status: 200, body: "" }));
    await page.route("**/v1/uploads/callback", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ upload_id: uploadId, status: "processing" }) });
    });
    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(toApiBody(uploadFixtures.validationFailed)),
      });
    });

    await enterUploadFlow(page);

    await expect(page.getByTestId("upload-terminal-error")).toBeVisible();
    await expect(page.getByTestId("upload-retry")).toBeVisible();
  });

  test("session expired mid-poll says so and asks for a new login", async ({ page }) => {
    let pollCount = 0;

    await page.route("**/v1/uploads/presign", async (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ upload_id: uploadId, presigned_url: "https://storage.test/upload.csv", callback_proof: "proof_upl_123" }) }));
    await page.route("https://storage.test/**", async (route) => route.fulfill({ status: 200, body: "" }));
    await page.route("**/v1/uploads/callback", async (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ upload_id: uploadId, status: "processing" }) }));
    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      pollCount += 1;
      if (pollCount === 1) {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(toApiBody(uploadFixtures.processing)) });
        return;
      }
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          status: "error",
          code: "SESSION_EXPIRED",
          message: "Session expired",
          details: { reason_code: "SESSION_EXPIRED" },
          request_id: "req_upload_expired_001",
        }),
      });
    });

    await enterUploadFlow(page);

    await expect(page.getByText("Your session ended before we could finish the upload. Log in again and retry.")).toBeVisible();
  });

  test("resume flow picks up in-progress upload", async ({ page }) => {
    const resumeRecord = createUploadResumeRecord(uploadId);
    await page.addInitScript(([storageKey, record]) => {
      window.localStorage.setItem(storageKey, JSON.stringify(record));
    }, [getUploadResumeStorageKey(), resumeRecord]);

    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(toApiBody(uploadFixtures.processing)) });
    });

    await page.goto("/app/data");

    await expect(page.getByText("Processing upload")).toBeVisible();
  });

  test("stale resume marker falls back to idle and does not render processing UI when backend has no active upload", async ({ page }) => {
    const resumeRecord = createUploadResumeRecord(uploadId);
    await page.addInitScript(([storageKey, record]) => {
      window.localStorage.setItem(storageKey, JSON.stringify(record));
    }, [getUploadResumeStorageKey(), resumeRecord]);

    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          status: "error",
          code: "UPLOAD_NOT_FOUND",
          message: "Upload not found",
          details: { reason_code: "upload_not_found" },
          request_id: "req_upload_404_001",
        }),
      });
    });
    await page.route("**/v1/uploads/latest/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          upload_id: "upl_ready_previous",
          status: "ready",
          report_id: "rep_ready_previous",
        }),
      });
    });

    await page.goto("/app/data");

    await expect(page.getByTestId("upload-drop-zone")).toBeVisible();
    await expect(page.getByText("Processing upload")).toHaveCount(0);
    await expect(page.getByText("Checking previous upload")).toHaveCount(0);
    await expect
      .poll(async () => page.evaluate((storageKey) => window.localStorage.getItem(storageKey), getUploadResumeStorageKey()))
      .toBeNull();
  });

  test("processing that timed out shows retry controls", async ({ page }) => {
    await page.route("**/v1/uploads/presign", async (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ upload_id: uploadId, presigned_url: "https://storage.test/upload.csv", callback_proof: "proof_upl_123" }) }));
    await page.route("https://storage.test/**", async (route) => route.fulfill({ status: 200, body: "" }));
    await page.route("**/v1/uploads/callback", async (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ upload_id: uploadId, status: "processing" }) }));
    await page.route(`**/v1/uploads/${uploadId}/status`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          upload_id: uploadId,
          status: "failed",
          reason_code: "timeout",
          message: "Processing timed out",
          request_id: "req_timeout_001",
        }),
      });
    });

    await enterUploadFlow(page);

    await expect(page.getByTestId("upload-terminal-error")).toBeVisible();
    await expect(page.getByTestId("upload-retry")).toBeVisible();
  });
});
